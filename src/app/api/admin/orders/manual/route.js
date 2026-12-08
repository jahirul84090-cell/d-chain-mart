import { revalidateTag } from "next/cache";
import { randomBytes } from "crypto";
import { NextResponse } from "next/server";

import { requireAuthenticatedUser } from "@/lib/authCheck";
import { prisma } from "@/lib/prisma";
import { getInvoiceWithOrderDetails } from "@/lib/ordershelper/orderhelper";
import { generatePdfBuffer } from "@/lib/pdfgeneratehelper";
import { sendInvoiceEmail } from "@/lib/otpinvoice";
import { EMAIL_RE, normalizeEmail } from "@/lib/otp";
import { cleanText } from "@/lib/sanitize";
import { normalizeBdPhone } from "@/lib/address";
import { orderNumber } from "@/lib/format";
import { buildOrderItem, money, quantitiesByProduct } from "@/lib/order-status";

export const runtime = "nodejs";

const MAX_LINES = 50;
const MAX_QUANTITY = 999;

class ManualOrderError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

// Validates the form and returns clean values, or throws ManualOrderError.
function readInput(body) {
  const customerEmail = normalizeEmail(body?.customerEmail);
  const customerName = cleanText(body?.customerName, 100);
  if (!EMAIL_RE.test(customerEmail)) throw new ManualOrderError("Enter a valid customer email.");
  if (!customerName) throw new ManualOrderError("Customer name is required.");

  const a = body?.shippingAddress || {};
  const address = {
    recipientName: customerName,
    street: cleanText(a.street, 200),
    city: cleanText(a.city, 60),
    state: cleanText(a.state, 60) || null,
    zipCode: cleanText(a.zipCode, 10) || null,
    country: cleanText(a.country, 60) || "Bangladesh",
    phoneNumber: normalizeBdPhone(a.phoneNumber).slice(0, 20) || null,
  };
  if (!address.street || !address.city) {
    throw new ManualOrderError("Street and city are required for the delivery address.");
  }

  const lines = Array.isArray(body?.lineItems) ? body.lineItems : [];
  if (lines.length === 0) throw new ManualOrderError("Add at least one product.");
  if (lines.length > MAX_LINES) throw new ManualOrderError(`An order can have up to ${MAX_LINES} lines.`);

  const lineItems = lines.map((line) => {
    const quantity = Number(line?.quantity);
    const price = Number(line?.price);
    if (!line?.productId || typeof line.productId !== "string") {
      throw new ManualOrderError("Every line needs a product.");
    }
    if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_QUANTITY) {
      throw new ManualOrderError("Quantity must be a whole number of 1 or more.");
    }
    if (!Number.isFinite(price) || price <= 0) {
      throw new ManualOrderError("Price must be greater than 0.");
    }
    return { productId: line.productId, quantity, price: money(price) };
  });

  const deliveryFee = body?.deliveryFee === "" || body?.deliveryFee == null ? 0 : Number(body.deliveryFee);
  if (!Number.isFinite(deliveryFee) || deliveryFee < 0) {
    throw new ManualOrderError("Delivery fee must be 0 or more.");
  }

  const paymentMethod = cleanText(body?.paymentMethod, 60);
  if (!paymentMethod) throw new ManualOrderError("Choose a payment method.");

  return { customerEmail, customerName, address, lineItems, deliveryFee: money(deliveryFee), paymentMethod };
}

// POST /api/admin/orders/manual — staff record a sale made outside the
// website (shop counter, phone). Creates a paid, delivered order with an
// invoice, takes the stock and emails the invoice.
async function handlePOST(req) {
  try {
    const authCheck = await requireAuthenticatedUser(req);
    if (authCheck) return authCheck;

    const input = readInput(await req.json().catch(() => ({})));

    const [paymentMethod, products] = await Promise.all([
      prisma.paymentMethod.findUnique({ where: { name: input.paymentMethod } }),
      prisma.product.findMany({
        where: { id: { in: input.lineItems.map((l) => l.productId) } },
        omit: { buyingPrice: false },
      }),
    ]);
    if (!paymentMethod) throw new ManualOrderError("The selected payment method no longer exists.");

    const productById = new Map(products.map((p) => [p.id, p]));
    for (const line of input.lineItems) {
      if (!productById.has(line.productId)) {
        throw new ManualOrderError("One of the selected products no longer exists.");
      }
    }

    const stockNeeds = quantitiesByProduct(input.lineItems);
    for (const [productId, quantity] of stockNeeds) {
      const product = productById.get(productId);
      if (product.stockAmount < quantity) {
        throw new ManualOrderError(
          `Only ${product.stockAmount} of "${product.name}" in stock. Update the stock first or lower the quantity.`,
          409
        );
      }
    }

    const subtotal = money(input.lineItems.reduce((sum, l) => sum + l.quantity * l.price, 0));
    const orderTotal = money(subtotal + input.deliveryFee);
    const reference = randomBytes(5).toString("hex").toUpperCase();

    const newOrder = await prisma.$transaction(
      async (tx) => {
        // The customer may not have an account yet. One is created without a
        // password; they can claim it later through the normal sign-up.
        const user = await tx.user.upsert({
          where: { email: input.customerEmail },
          update: {},
          create: { email: input.customerEmail, name: input.customerName },
        });

        for (const [productId, quantity] of stockNeeds) {
          const { count } = await tx.product.updateMany({
            where: { id: productId, stockAmount: { gte: quantity } },
            data: { stockAmount: { decrement: quantity }, totalSales: { increment: quantity } },
          });
          if (count === 0) {
            throw new ManualOrderError(
              `Not enough stock for "${productById.get(productId).name}".`,
              409
            );
          }
        }

        const address = await tx.address.create({
          data: { ...input.address, userId: user.id },
        });

        const order = await tx.order.create({
          data: {
            userId: user.id,
            status: "DELIVERED",
            isPaid: true,
            paymentMethodId: paymentMethod.id,
            paymentMethodName: paymentMethod.name,
            transactionNumber: `MANUAL_${reference}`,
            orderTotal,
            deliveryFee: input.deliveryFee,
            isInvoiceGenerated: true,
            shippingAddressId: address.id,
            shippingSnapshot: {
              name: input.customerName,
              phone: address.phoneNumber,
              street: address.street,
              city: address.city,
              state: address.state,
              zipCode: address.zipCode,
              country: address.country,
            },
            items: {
              create: input.lineItems.map((line) =>
                buildOrderItem({
                  product: productById.get(line.productId),
                  quantity: line.quantity,
                  price: line.price,
                })
              ),
            },
          },
        });

        const invoice = await tx.invoice.create({
          data: { orderId: order.id, invoiceNumber: `INV-${reference}`, invoiceUrl: "" },
        });
        await tx.invoice.update({
          where: { id: invoice.id },
          data: { invoiceUrl: `/api/admin/invoices/${invoice.id}/pdf` },
        });

        await tx.stockLedger.createMany({
          data: Array.from(stockNeeds, ([productId, quantity]) => ({
            productId,
            type: "SALE",
            quantity: -quantity,
            note: `Manual order ${orderNumber(order.id)}`,
          })),
        });

        return { ...order, invoice };
      },
      { timeout: 15000 }
    );

    // Generate and email the invoice directly (an internal HTTP call would
    // not carry the admin's session and would be rejected).
    let emailFailed = false;
    try {
      const invoice = await getInvoiceWithOrderDetails(newOrder.invoice.id);
      const pdfBuffer = await generatePdfBuffer(invoice);
      const emailResult = await sendInvoiceEmail({
        recipientEmail: invoice.order.user.email,
        recipientName: invoice.order.user.name,
        invoiceNumber: invoice.invoiceNumber,
        orderId: invoice.order.id,
        orderTotal: invoice.order.orderTotal,
        pdfBuffer,
      });
      emailFailed = !emailResult?.success;
    } catch (error) {
      console.error("Manual order: invoice email failed", error);
      emailFailed = true;
    }

    return NextResponse.json(
      {
        message: emailFailed
          ? "Order and invoice created, but the invoice email could not be sent."
          : "Invoice created successfully!",
        emailSent: !emailFailed,
        newOrder,
      },
      { status: 201 }
    );
  } catch (error) {
    if (error instanceof ManualOrderError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("Error creating manual invoice:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}

// Refresh cached storefront data after a successful change.
export async function POST(...args) {
  const response = await handlePOST(...args);
  if (response?.ok) {
    revalidateTag("products");
  }
  return response;
}
