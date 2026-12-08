import { randomUUID } from "crypto";
import { NextResponse } from "next/server";

import { requireAuthenticatedUser } from "@/lib/authCheck";
import { prisma } from "@/lib/prisma";
import { getInvoiceWithOrderDetails } from "@/lib/ordershelper/orderhelper";
import { generatePdfBuffer } from "@/lib/pdfgeneratehelper";
import { sendInvoiceEmail } from "@/lib/otpinvoice";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Thrown from inside the transaction so the catch below can answer 409.
class InsufficientStockError extends Error {
  constructor(productName) {
    super(`Insufficient stock for ${productName}`);
    this.name = "InsufficientStockError";
  }
}

/**
 * Validates the request body and returns normalized values.
 * Returns { error } with a message when the payload is unusable.
 */
function parseManualOrder(body) {
  const { customerEmail, customerName, shippingAddress, lineItems } = body;

  if (!customerEmail || !EMAIL_PATTERN.test(String(customerEmail))) {
    return { error: "A valid customer email is required." };
  }

  if (!body.paymentMethod) {
    return { error: "A payment method is required." };
  }

  if (
    !shippingAddress?.street ||
    !shippingAddress?.city ||
    !shippingAddress?.country
  ) {
    return {
      error: "Shipping address needs at least a street, city and country.",
    };
  }

  if (!Array.isArray(lineItems) || lineItems.length === 0) {
    return { error: "At least one line item is required." };
  }

  const deliveryFee = Number(body.deliveryFee ?? 0);
  if (!Number.isFinite(deliveryFee) || deliveryFee < 0) {
    return { error: "Delivery fee must be zero or a positive number." };
  }

  const normalizedItems = [];
  // OrderItem carries @@unique([orderId, productId]), so the same product twice
  // in one order is a constraint violation, not a valid basket. The checkout
  // route merges duplicates because its prices all come from the catalogue and
  // are therefore identical; here each line has its own admin-set price, so
  // merging would have to silently discard one of them. Rejecting names the
  // offending line instead — previously this reached the database and came back
  // as an opaque 500.
  const seenProductIds = new Map();

  for (const [index, item] of lineItems.entries()) {
    const quantity = Number(item?.quantity);
    const price = Number(item?.price);

    if (!item?.productId) {
      return { error: `Line ${index + 1}: productId is required.` };
    }
    // Negative quantities and prices used to sail straight through and produce
    // an order with a negative total.
    if (!Number.isInteger(quantity) || quantity <= 0) {
      return {
        error: `Line ${index + 1}: quantity must be a positive whole number.`,
      };
    }
    if (!Number.isFinite(price) || price < 0) {
      return {
        error: `Line ${index + 1}: price must be zero or a positive number.`,
      };
    }

    if (seenProductIds.has(item.productId)) {
      return {
        error: `Line ${index + 1} repeats the product already on line ${
          seenProductIds.get(item.productId) + 1
        }. Combine them into a single line.`,
      };
    }
    seenProductIds.set(item.productId, index);

    normalizedItems.push({ productId: item.productId, quantity, price });
  }

  return {
    customerEmail: String(customerEmail).trim(),
    customerName: customerName ? String(customerName).trim() : null,
    paymentMethod: body.paymentMethod,
    deliveryFee,
    lineItems: normalizedItems,
    // Copied field by field rather than spread, so the request cannot set
    // columns the form was never meant to touch.
    shippingAddress: {
      street: shippingAddress.street,
      city: shippingAddress.city,
      state: shippingAddress.state ?? null,
      zipCode: shippingAddress.zipCode ?? null,
      country: shippingAddress.country,
      phoneNumber: shippingAddress.phoneNumber ?? null,
    },
  };
}

export async function POST(req) {
  try {
    const authCheck = await requireAuthenticatedUser(req);
    if (authCheck) return authCheck;

    const parsed = parseManualOrder(await req.json());
    if (parsed.error) {
      return NextResponse.json({ error: parsed.error }, { status: 400 });
    }

    const {
      customerEmail,
      customerName,
      shippingAddress,
      lineItems,
      deliveryFee,
      paymentMethod,
    } = parsed;

    let user = await prisma.user.findUnique({
      where: { email: customerEmail },
    });

    if (!user) {
      try {
        user = await prisma.user.create({
          data: { email: customerEmail, name: customerName },
        });
      } catch (error) {
        if (error.code === "P2002") {
          user = await prisma.user.findUnique({
            where: { email: customerEmail },
          });
        } else {
          throw error;
        }
      }
    }

    // Buying prices come from the catalogue, never the request, so the profit
    // figures recorded on the order cannot be dictated by the form.
    const products = await prisma.product.findMany({
      where: { id: { in: lineItems.map((item) => item.productId) } },
      select: { id: true, name: true, buyingPrice: true },
    });

    const missing = lineItems.find(
      (item) => !products.some((product) => product.id === item.productId)
    );
    if (missing) {
      return NextResponse.json(
        { error: `Unknown product: ${missing.productId}` },
        { status: 400 }
      );
    }

    const lineItemsTotal = lineItems.reduce(
      (sum, item) => sum + item.quantity * item.price,
      0
    );
    const orderTotal = lineItemsTotal + deliveryFee;
    const transactionNumber = `T-${randomUUID().split("-")[0].toUpperCase()}`;

    // Chosen up front so the invoice can record the URL it is actually served
    // from. The old value, `/invoices/<txn>.pdf`, resolved to nothing.
    const invoiceId = randomUUID();

    const newOrder = await prisma.$transaction(
      async (tx) => {
        // A manual order is still a sale, so it draws stock down exactly like a
        // customer checkout does. Guarded on the write so it cannot oversell.
        const stockResults = await Promise.all(
          lineItems.map((item) =>
            tx.product.updateMany({
              where: {
                id: item.productId,
                stockAmount: { gte: item.quantity },
              },
              data: {
                stockAmount: { decrement: item.quantity },
                totalSales: { increment: item.quantity },
              },
            })
          )
        );

        const shortIndex = stockResults.findIndex(
          (result) => result.count === 0
        );
        if (shortIndex !== -1) {
          const shortItem = lineItems[shortIndex];
          throw new InsufficientStockError(
            products.find((product) => product.id === shortItem.productId)
              ?.name || "Unknown"
          );
        }

        return tx.order.create({
          data: {
            user: { connect: { id: user.id } },
            status: "DELIVERED",
            isPaid: true,
            paymentMethod: { connect: { name: paymentMethod } },
            transactionNumber,
            orderTotal,
            deliveryFee,
            isInvoiceGenerated: true,
            shippingAddress: {
              create: {
                user: { connect: { id: user.id } },
                ...shippingAddress,
              },
            },
            items: {
              createMany: {
                data: lineItems.map((item) => {
                  const product = products.find((p) => p.id === item.productId);
                  const buyingPrice = product?.buyingPrice ?? 0;

                  return {
                    productId: item.productId,
                    productSnapshot: {
                      name: product?.name ?? null,
                      price: item.price,
                    },
                    quantity: item.quantity,
                    pricePaid: item.price,
                    buyingPrice,
                    sellingPrice: item.price,
                    totalCost: buyingPrice * item.quantity,
                    totalRevenue: item.price * item.quantity,
                    totalProfit: (item.price - buyingPrice) * item.quantity,
                  };
                }),
              },
            },
            invoice: {
              create: {
                id: invoiceId,
                invoiceNumber: `INV-${transactionNumber}`,
                invoiceUrl: `/api/admin/invoices/${invoiceId}/pdf`,
              },
            },
          },
          include: { items: true, invoice: true, shippingAddress: true },
        });
      },
      { timeout: 15000 }
    );

    // Rendered and sent in-process. This used to fetch its own PDF endpoint
    // over HTTP without forwarding cookies, which only worked for as long as
    // that endpoint had no authentication on it.
    try {
      const invoice = await getInvoiceWithOrderDetails(newOrder.invoice.id);
      const pdfBuffer = await generatePdfBuffer(invoice);

      const emailResult = await sendInvoiceEmail({
        recipientEmail: user.email,
        recipientName: user.name,
        invoiceNumber: invoice.invoiceNumber,
        orderId: newOrder.id,
        orderTotal: newOrder.orderTotal,
        pdfBuffer,
      });

      if (!emailResult.success) {
        throw new Error(emailResult.error || "Unknown mail error");
      }
    } catch (emailError) {
      // The order itself is committed and correct; only the copy failed to
      // send, so report that rather than failing the whole request.
      console.error("Manual order: invoice email failed:", emailError);
      return NextResponse.json(
        {
          message: "Order created, but the invoice email could not be sent.",
          emailError: emailError.message,
          newOrder,
        },
        { status: 201 }
      );
    }

    return NextResponse.json(
      { message: "Invoice created successfully!", newOrder },
      { status: 201 }
    );
  } catch (error) {
    if (error instanceof InsufficientStockError) {
      return NextResponse.json({ error: error.message }, { status: 409 });
    }

    console.error("Error creating manual invoice:", error);

    if (error.code === "P2003") {
      return NextResponse.json(
        {
          error: `Foreign key constraint failed. Ensure all product IDs and payment method names exist: ${
            error.meta?.field_name || ""
          }.`,
        },
        { status: 400 }
      );
    }
    if (error.code === "P2025") {
      return NextResponse.json(
        {
          error: `Invalid data provided. Please ensure the payment method exists.`,
        },
        { status: 400 }
      );
    }
    if (error.code === "P2002") {
      return NextResponse.json(
        { error: "That transaction number already exists. Please retry." },
        { status: 409 }
      );
    }

    return NextResponse.json(
      { error: "Internal Server Error: " + error.message },
      { status: 500 }
    );
  }
}
