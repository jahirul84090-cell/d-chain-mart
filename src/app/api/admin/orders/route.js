import { randomUUID } from "crypto";

import { prisma } from "@/lib/prisma";
import { NextResponse } from "next/server";

import { getCurrentUser } from "@/lib/user";
import { sendOrderEmail } from "@/lib/sendOrderEmail";
import { createCustomerOrderEmail } from "@/lib/template/createCustomerOrderEmail";
import { createAdminOrderEmail } from "@/lib/template/createAdminOrderEmail";
import { requireAuthenticatedUser } from "@/lib/authCheck";
import {
  ORDER_STATUSES,
  orderHoldsStock,
  rejectInvalidStatusTransition,
  restoreStockForOrder,
} from "@/lib/ordershelper/orderhelper";

// Charged when no DeliveryFee row matches the shipping address at all.
const DEFAULT_DELIVERY_FEE = 150;

// Shortest useful payment reference. bKash and Nagad TrxIDs are 10
// alphanumeric characters; this leaves room for other providers without
// accepting a single keystroke as proof of payment.
const MIN_PAYMENT_REFERENCE = 6;

// Money is stored as Float, so intermediate sums need pinning to two decimals
// before they are compared or persisted.
const round2 = (n) => Number(Number(n || 0).toFixed(2));
const PAYMENT_REFERENCE_PATTERN = /^[A-Za-z0-9._-]{6,64}$/;

// This listing carries customer emails and addresses, so the page size is
// capped — `limit` was previously unbounded.
const MAX_PAGE_SIZE = 100;

// `orderBy` used the raw query value, so any unknown field came back as a 500.
const SORTABLE_FIELDS = [
  "createdAt",
  "updatedAt",
  "orderTotal",
  "status",
  "isPaid",
];

// Checkout failures are typed rather than stringly-typed: the client needs to
// tell "adjust your basket" apart from "your total changed" apart from "that
// order already went through", and a bare message cannot carry that.
class CheckoutError extends Error {
  constructor(code, message, status = 409, details = undefined) {
    super(message);
    this.name = "CheckoutError";
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

class InsufficientStockError extends CheckoutError {
  constructor(productName) {
    super(
      "INSUFFICIENT_STOCK",
      `Insufficient stock for ${productName}`,
      409,
      { productName }
    );
  }
}

export async function GET(request) {
  const authCheck = await requireAuthenticatedUser(request);

  if (authCheck) return authCheck;

  const { searchParams } = new URL(request.url);
  const status = searchParams.get("status") || undefined;

  const isPaid =
    searchParams.get("isPaid") === "true"
      ? true
      : searchParams.get("isPaid") === "false"
      ? false
      : undefined;
  const search = searchParams.get("search") || undefined;
  const fromDate = searchParams.get("fromDate") || undefined;
  const toDate = searchParams.get("toDate") || undefined;
  const paymentMethodId = searchParams.get("paymentMethodId") || undefined;
  const requestedSortBy = searchParams.get("sortBy");
  const sortBy = SORTABLE_FIELDS.includes(requestedSortBy)
    ? requestedSortBy
    : "createdAt";
  const sortOrder = searchParams.get("sortOrder") === "asc" ? "asc" : "desc";

  const page = Math.max(parseInt(searchParams.get("page")) || 1, 1);
  const limit = Math.min(
    Math.max(parseInt(searchParams.get("limit")) || 10, 1),
    MAX_PAGE_SIZE
  );

  try {
    const where = {
      AND: [
        status ? { status } : {},
        isPaid !== undefined ? { isPaid } : {},
        paymentMethodId ? { paymentMethodId } : {},
        search
          ? {
              OR: [
                { id: { contains: search } },
                { user: { email: { contains: search } } },
                { transactionNumber: { contains: search } },
              ],
            }
          : {},
        fromDate || toDate
          ? {
              createdAt: {
                ...(fromDate && { gte: new Date(fromDate) }),
                ...(toDate && {
                  lte: new Date(new Date(toDate).setHours(23, 59, 59, 999)),
                }),
              },
            }
          : {},
      ].filter(Boolean),
    };

    const [orders, total] = await Promise.all([
      prisma.order.findMany({
        where,
        include: {
          user: { select: { email: true } },
          shippingAddress: {
            select: { street: true, city: true, state: true, zipCode: true },
          },
          paymentMethod: { select: { name: true } },
          invoice: { select: { id: true } },
          items: {
            select: {
              id: true,
              quantity: true,
              pricePaid: true,
              productSnapshot: true,
            },
          },
        },
        orderBy: { [sortBy]: sortOrder },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.order.count({ where }),
    ]);

    return NextResponse.json(
      {
        orders,
        total,
        totalPages: Math.ceil(total / limit),
        currentPage: page,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("Error fetching orders:", error);
    return NextResponse.json(
      { error: "Failed to fetch orders: " + error.message },
      { status: 500 }
    );
  }
}

export async function PATCH(request) {
  try {
    const authCheck = await requireAuthenticatedUser(request);

    if (authCheck) return authCheck;
    const data = await request.json();

    const { id, status, isPaid } = data;

    if (!id || !status || isPaid === undefined) {
      return NextResponse.json(
        { error: "Missing required fields" },
        { status: 400 }
      );
    }

    if (!ORDER_STATUSES.includes(status)) {
      return NextResponse.json(
        { error: "Invalid status value" },
        { status: 400 }
      );
    }

    const existingOrder = await prisma.order.findUnique({
      where: { id },
      select: {
        status: true,
        items: { select: { productId: true, quantity: true } },
      },
    });

    if (!existingOrder) {
      return NextResponse.json({ error: "Order not found" }, { status: 404 });
    }

    const transitionError = rejectInvalidStatusTransition(
      existingOrder.status,
      status
    );
    if (transitionError) {
      return NextResponse.json({ error: transitionError }, { status: 409 });
    }

    const order = await prisma.$transaction(async (tx) => {
      // Cancelling returns the items to stock, but only while they are still
      // on the shelf — see orderHoldsStock. This also makes a repeated cancel
      // a no-op rather than a second restock.
      if (status === "CANCELLED" && orderHoldsStock(existingOrder.status)) {
        await restoreStockForOrder(tx, existingOrder.items);
      }

      return tx.order.update({
        where: { id },
        data: {
          status,
          isPaid,
          updatedAt: new Date(),
        },
        include: {
          user: { select: { email: true } },
          shippingAddress: {
            // Address has no `zip` column — selecting it threw on every call.
            select: { street: true, city: true, state: true, zipCode: true },
          },
          paymentMethod: { select: { name: true } },
          items: {
            select: {
              id: true,
              quantity: true,
              pricePaid: true,
              productSnapshot: true,
            },
          },
        },
      });
    });

    return NextResponse.json(order, { status: 200 });
  } catch (error) {
    console.error("Error updating order:", error);
    return NextResponse.json(
      { error: "Failed to update order: " + error.message },
      { status: 500 }
    );
  }
}

export async function DELETE(request) {
  try {
    const authCheck = await requireAuthenticatedUser(request);

    if (authCheck) return authCheck;
    const { id } = await request.json();
    if (!id) {
      return NextResponse.json({ error: "Missing order ID" }, { status: 400 });
    }

    const existingOrder = await prisma.order.findUnique({
      where: { id },
      select: {
        status: true,
        items: { select: { productId: true, quantity: true } },
      },
    });

    if (!existingOrder) {
      return NextResponse.json({ error: "Order not found" }, { status: 404 });
    }

    await prisma.$transaction(async (tx) => {
      // Give the stock back only if the order never shipped. Deleting a
      // SHIPPED or DELIVERED order must not conjure inventory that has
      // already physically left, and a CANCELLED one was restocked already.
      if (orderHoldsStock(existingOrder.status)) {
        await restoreStockForOrder(tx, existingOrder.items);
      }

      // Invoice and LoanApplication both reference Order with the default
      // Restrict rule, so they have to be cleared first — previously any
      // invoiced order failed to delete with a foreign-key error.
      await tx.loanApplication.updateMany({
        where: { orderId: id },
        data: { orderId: null },
      });
      await tx.invoice.deleteMany({ where: { orderId: id } });
      await tx.orderItem.deleteMany({ where: { orderId: id } });
      await tx.order.delete({ where: { id } });
    });

    return NextResponse.json({ message: "Order deleted" }, { status: 200 });
  } catch (error) {
    console.error("Error deleting order:", error);
    return NextResponse.json(
      { error: "Failed to delete order: " + error.message },
      { status: 500 }
    );
  }
}

export async function POST(request) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const {
      cartId,
      shippingAddressId,
      paymentMethodId,
      transactionNumber: incomingTransactionNumber,
      expectedTotal,
    } = await request.json();

    if (!cartId || !shippingAddressId || !paymentMethodId) {
      return NextResponse.json(
        { error: "Missing required fields" },
        { status: 400 }
      );
    }

    const address = await prisma.address.findUnique({
      where: { id: shippingAddressId, userId: user.id },
    });
    if (!address) {
      return NextResponse.json(
        { error: "That shipping address is not available.", code: "INVALID_ADDRESS" },
        { status: 400 }
      );
    }

    const [cart, paymentMethod, deliveryFeeCandidates] = await Promise.all([
      prisma.cart.findUnique({
        where: { id: cartId, userId: user.id },
        include: { items: { include: { product: true } } },
      }),
      prisma.paymentMethod.findUnique({ where: { id: paymentMethodId } }), //
      prisma.deliveryFee.findMany({
        where: {
          country: address.country,
          OR: [{ city: address.city }, { city: null }],
        },
      }),
    ]);

    if (!cart || cart.items.length === 0) {
      return NextResponse.json(
        { error: "Your cart is empty.", code: "EMPTY_CART" },
        { status: 400 }
      );
    }
    if (!paymentMethod) {
      return NextResponse.json(
        {
          error: "That payment method is not available.",
          code: "INVALID_PAYMENT_METHOD",
        },
        { status: 400 }
      );
    }

    // Whether a payment reference is required is derived from
    // `isCashOnDelivery`, which is a real column on PaymentMethod.
    //
    // This previously keyed off `paymentMethod.requiresTransactionNumber` — a
    // field that exists on no model and in no migration. It read `undefined`
    // every time, so the required-check never fired and, worse, the
    // `!undefined` branch below always ran: every customer's bKash/Nagad
    // reference was silently replaced with a generated COD number, leaving no
    // way to reconcile a manual payment against its receipt.
    let transactionNumber;

    if (paymentMethod.isCashOnDelivery) {
      transactionNumber = `COD_${Date.now()}_${randomUUID()
        .slice(0, 6)
        .toUpperCase()}`;
    } else {
      const reference = String(incomingTransactionNumber || "").trim();

      if (reference.length < MIN_PAYMENT_REFERENCE) {
        return NextResponse.json(
          {
            error: `A payment reference of at least ${MIN_PAYMENT_REFERENCE} characters is required for ${paymentMethod.name}.`,
            code: "INVALID_REFERENCE",
          },
          { status: 400 }
        );
      }

      if (!PAYMENT_REFERENCE_PATTERN.test(reference)) {
        return NextResponse.json(
          {
            error:
              "That payment reference contains characters we do not recognise. Please copy it exactly from your payment confirmation.",
            code: "INVALID_REFERENCE",
          },
          { status: 400 }
        );
      }

      transactionNumber = reference;
    }

    const subtotal = cart.items.reduce(
      (sum, item) => sum + item.product.price * item.quantity,
      0
    );
    // A city-specific rate always beats the country-wide fallback. findFirst
    // returned whichever row the database happened to hand back first, so the
    // fee a customer was charged could differ from the one shown at checkout.
    const deliveryFeeRecord =
      deliveryFeeCandidates.find((fee) => fee.city !== null) ??
      deliveryFeeCandidates[0] ??
      null;

    // `??`, not `||` — a configured free-delivery rate of 0 is a real rate
    // and must not fall through to the default.
    const deliveryFee = deliveryFeeRecord?.amount ?? DEFAULT_DELIVERY_FEE;
    const orderTotal = round2(subtotal + deliveryFee);

    // The customer agreed to a specific figure. If a product price or delivery
    // rate moved between rendering the summary and pressing the button, the
    // order must not go through silently at the new price — the client is told
    // what changed and asks the customer to confirm again.
    if (expectedTotal !== undefined && expectedTotal !== null) {
      const shown = Number(expectedTotal);

      if (!Number.isFinite(shown) || Math.abs(shown - orderTotal) > 0.01) {
        return NextResponse.json(
          {
            error:
              "The total changed while you were checking out. Please review the new amount and confirm again.",
            code: "TOTAL_MISMATCH",
            expectedTotal: Number.isFinite(shown) ? round2(shown) : null,
            actualTotal: orderTotal,
          },
          { status: 409 }
        );
      }
    }

    const groupedItems = new Map();
    for (const item of cart.items) {
      const key = item.productId;
      groupedItems.set(key, {
        ...item,
        quantity: (groupedItems.get(key)?.quantity || 0) + item.quantity,
      });
    }
    const uniqueCartItems = Array.from(groupedItems.values());

    const productsInCart = await prisma.product.findMany({
      where: { id: { in: uniqueCartItems.map((item) => item.productId) } },
      select: { id: true, stockAmount: true, name: true },
    });

    for (const item of uniqueCartItems) {
      const product = productsInCart.find((p) => p.id === item.productId);
      if (!product || product.stockAmount < item.quantity) {
        return NextResponse.json(
          {
            error: `Insufficient stock for ${product?.name || "Unknown"}`,
            code: "INSUFFICIENT_STOCK",
            productName: product?.name || "Unknown",
          },
          { status: 409 }
        );
      }
    }

    const order = await prisma.$transaction(
      async (tx) => {
        // Consuming the cart is what makes checkout idempotent, and it runs
        // first so a duplicate aborts before touching stock.
        //
        // Two concurrent submits — a double-click, a retried request, a second
        // tab — both read the same cart before either commits. This DELETE
        // blocks on the winner's row locks, then matches zero rows once the
        // winner commits, so the loser rolls back instead of producing a
        // second order for the same basket.
        const consumed = await tx.cartItem.deleteMany({ where: { cartId } });

        if (consumed.count === 0) {
          throw new CheckoutError(
            "DUPLICATE_SUBMISSION",
            "This basket has already been ordered. Check your orders before trying again.",
            409
          );
        }

        // Execute all product stock updates in parallel to prevent transaction timeouts.
        //
        // The stock check above runs before the transaction opens, so two
        // concurrent checkouts could both pass it and oversell. Repeating the
        // check as a condition on the write closes that window: updateMany
        // reports 0 matched rows if someone took the last unit in between.
        const stockResults = await Promise.all(
          uniqueCartItems.map((item) =>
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

        const shortIndex = stockResults.findIndex((result) => result.count === 0);
        if (shortIndex !== -1) {
          const shortItem = uniqueCartItems[shortIndex];
          throw new InsufficientStockError(
            productsInCart.find((product) => product.id === shortItem.productId)
              ?.name || "Unknown"
          );
        }

        // Create order
        const newOrder = await tx.order.create({
          data: {
            userId: user.id,
            shippingAddressId,
            paymentMethodId: paymentMethod.id,
            transactionNumber,
            orderTotal,
            deliveryFee,
            status: "PENDING",
            isPaid: false,
          },
        });

        // Create order items.
        //
        // The cost/revenue/profit columns exist on OrderItem but nothing ever
        // wrote them, so every margin report read zero. They are snapshotted
        // here because `Product.buyingPrice` changes over time and a past
        // order's margin must not move with it.
        await tx.orderItem.createMany({
          data: uniqueCartItems.map((item) => {
            const sellingPrice = item.product.price;
            const buyingPrice = item.product.buyingPrice ?? 0;

            return {
              orderId: newOrder.id,
              productId: item.productId,
              quantity: item.quantity,
              pricePaid: sellingPrice,
              buyingPrice,
              sellingPrice,
              totalCost: buyingPrice * item.quantity,
              totalRevenue: sellingPrice * item.quantity,
              totalProfit: (sellingPrice - buyingPrice) * item.quantity,
              productSnapshot: {
                name: item.product.name,
                price: sellingPrice,
                selectedSize: item.selectedSize || null,
                selectedColor: item.selectedColor || null,
              },
            };
          }),
        });

        return newOrder;
      },
      {
        timeout: 10000,
      }
    );

    const updatedOrder = await prisma.order.findUnique({
      where: { id: order.id },
      include: {
        paymentMethod: true,
        items: {
          select: {
            id: true,
            quantity: true,
            pricePaid: true,
            productSnapshot: true,
          },
        },
      },
    });

    // Sent in parallel: the order is committed, so a mail outage must not fail
    // the request. sendOrderEmail resolves with a result instead of throwing,
    // and logs the detail itself.
    const [customerMail, adminMail] = await Promise.all([
      sendOrderEmail({
        email: user.email,
        subject: "Your Order Confirmation",
        html: createCustomerOrderEmail(updatedOrder, user),
      }),
      sendOrderEmail({
        email: process.env.ADMIN_EMAIL,
        subject: `New Order #${updatedOrder.id} Placed`,
        html: createAdminOrderEmail(updatedOrder, user),
      }),
    ]);

    if (!customerMail.success || !adminMail.success) {
      console.error("Order placed but notification email(s) failed", {
        orderId: updatedOrder.id,
        customerMail: customerMail.error,
        adminMail: adminMail.error,
      });
    }

    return NextResponse.json({ order }, { status: 200 });
  } catch (error) {
    if (error instanceof CheckoutError) {
      return NextResponse.json(
        { error: error.message, code: error.code, ...(error.details || {}) },
        { status: error.status }
      );
    }

    // Order.transactionNumber is unique, so a reference already used on
    // another order lands here.
    if (error.code === "P2002") {
      return NextResponse.json(
        {
          error:
            "That payment reference has already been used on another order. Please check the reference and try again.",
          code: "DUPLICATE_REFERENCE",
        },
        { status: 409 }
      );
    }

    console.error("Error creating order:", error);
    return NextResponse.json(
      { error: `Failed to create order: ${error.message}` },
      { status: 500 }
    );
  }
}
