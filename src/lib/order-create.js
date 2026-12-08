import { revalidateTag } from "next/cache";
import { NextResponse, after } from "next/server";
import { randomBytes } from "crypto";

import { prisma } from "./prisma";
import { getCurrentUser } from "./user";
import { sendOrderEmail } from "./sendOrderEmail";
import {
  createCustomerOrderEmail,
  customerOrderSubject,
} from "./template/createCustomerOrderEmail";
import { adminOrderSubject, createAdminOrderEmail } from "./template/createAdminOrderEmail";
import { resolveDeliveryFee } from "./delivery-fee";
import { isValidBdPhone } from "./address";
import { cleanText } from "./sanitize";
import { limitRequest } from "./rate-limit";
import { formatBDT, orderNumber } from "./format";
import { buildOrderItem, buildShippingSnapshot, money, quantitiesByProduct } from "./order-status";
import { COUPON_ERROR, claimFailureReason, evaluateCoupon, normalizeCode } from "./coupon";

// A customer may only have this many orders waiting for confirmation at
// once. Each pending order holds stock, so this stops one account from
// locking up the catalogue with orders it never pays for.
const MAX_OPEN_PENDING_ORDERS = 5;
const MAX_NOTE_LENGTH = 500;

class InsufficientStockError extends Error {}

// Raised when a coupon stops being usable between the checkout preview and
// the order transaction (someone else used the last one, it expired, ...).
class CouponError extends Error {}

const orderInclude = {
  paymentMethod: true,
  items: {
    select: { id: true, quantity: true, pricePaid: true, productSnapshot: true },
  },
};

/**
 * POST handler for a customer placing an order from their cart.
 *
 * Body: {
 *   cartId, shippingAddressId, paymentMethodId,
 *   transactionNumber?  required for every method except cash on delivery
 *   itemIds?            cart line ids to order (default: the whole cart)
 *   customerNote?       delivery note, up to 500 characters
 *   expectedTotal?      total the customer saw; a mismatch returns 409
 *   idempotencyKey?     repeat submits with the same key return the same order
 * }
 */
export async function placeCustomerOrder(request) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json().catch(() => ({}));
    const { cartId, shippingAddressId, paymentMethodId } = body;
    const customerNote = cleanText(body.customerNote, MAX_NOTE_LENGTH) || null;
    const idempotencyKey = /^[A-Za-z0-9_-]{16,64}$/.test(String(body.idempotencyKey || ""))
      ? String(body.idempotencyKey)
      : null;
    const itemIds = Array.isArray(body.itemIds)
      ? body.itemIds.filter((id) => typeof id === "string").slice(0, 200)
      : null;

    if (!cartId || !shippingAddressId || !paymentMethodId) {
      return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
    }

    // A double click or a retry after a network error returns the order that
    // was already created instead of making a second one.
    if (idempotencyKey) {
      const already = await prisma.order.findUnique({
        where: { idempotencyKey },
        select: { id: true, userId: true },
      });
      if (already) {
        if (already.userId !== user.id) {
          return NextResponse.json({ error: "Invalid request" }, { status: 400 });
        }
        return NextResponse.json({ order: { id: already.id }, duplicate: true }, { status: 200 });
      }
    }

    const limited = limitRequest(request, "place-order", {
      key: user.id,
      limit: 10,
      windowMs: 60 * 60 * 1000,
      message: "You have placed several orders in a short time. Please try again later.",
    });
    if (limited) return limited;

    const address = await prisma.address.findFirst({
      where: { id: shippingAddressId, userId: user.id },
    });
    if (!address) {
      return NextResponse.json({ error: "Invalid address" }, { status: 400 });
    }
    if (!isValidBdPhone(address.phoneNumber)) {
      return NextResponse.json(
        { error: "Please add a valid mobile number to your delivery address so the courier can reach you." },
        { status: 400 }
      );
    }

    const [cart, paymentMethod, deliveryFees, openOrders] = await Promise.all([
      prisma.cart.findFirst({
        where: { id: cartId, userId: user.id },
        include: {
          // Cost price is needed for the profit figures saved on each line.
          items: { include: { product: { omit: { buyingPrice: false } } }, orderBy: { id: "asc" } },
        },
      }),
      prisma.paymentMethod.findUnique({ where: { id: paymentMethodId } }),
      prisma.deliveryFee.findMany(),
      prisma.order.count({ where: { userId: user.id, status: "PENDING", isPaid: false } }),
    ]);

    if (!cart || cart.items.length === 0) {
      return NextResponse.json({ error: "Invalid or empty cart" }, { status: 400 });
    }
    if (!paymentMethod || !paymentMethod.isActive) {
      return NextResponse.json({ error: "Invalid payment method" }, { status: 400 });
    }
    if (openOrders >= MAX_OPEN_PENDING_ORDERS) {
      return NextResponse.json(
        {
          error: `You already have ${openOrders} orders waiting for confirmation. Please wait for them to be confirmed, or cancel one from your orders page.`,
        },
        { status: 429 }
      );
    }

    // "Buy Now" orders a single cart line; everything else stays in the cart.
    const items = itemIds?.length
      ? cart.items.filter((item) => itemIds.includes(item.id))
      : cart.items;
    if (items.length === 0) {
      return NextResponse.json(
        { error: "These items are no longer in your cart." },
        { status: 400 }
      );
    }

    // Every non-COD method (bKash, Nagad, bank...) needs the customer's
    // transaction ID so the payment can be verified.
    let transactionNumber = cleanText(body.transactionNumber, 120);
    if (!paymentMethod.isCashOnDelivery) {
      if (!transactionNumber) {
        return NextResponse.json({ error: "Transaction number is required" }, { status: 400 });
      }
      if (!/^[A-Za-z0-9][A-Za-z0-9 ._/-]{3,99}$/.test(transactionNumber)) {
        return NextResponse.json(
          { error: "Please enter the transaction ID exactly as shown in your payment message." },
          { status: 400 }
        );
      }
      transactionNumber = transactionNumber.toUpperCase();
    } else {
      transactionNumber = `COD_${Date.now()}_${randomBytes(4).toString("hex").toUpperCase()}`;
    }

    const unavailable = items.find((item) => !item.product?.isActive);
    if (unavailable) {
      return NextResponse.json(
        {
          error: `${unavailable.product?.name || "A product"} is no longer available. Please remove it from your cart.`,
        },
        { status: 409 }
      );
    }

    const subtotal = money(items.reduce((sum, item) => sum + item.product.price * item.quantity, 0));
    const deliveryFee = money(resolveDeliveryFee(deliveryFees, address));

    // Coupons apply to regular checkout only; EMI/loan orders never reach here.
    // Checked once now for a clear error message, then re-checked inside the
    // transaction where the usage limits are actually enforced.
    const couponCode = normalizeCode(body.couponCode);
    let coupon = null;
    let discountAmount = 0;
    if (couponCode) {
      coupon = await prisma.coupon.findUnique({ where: { code: couponCode } });
      const usedByUser = coupon
        ? await prisma.couponRedemption.count({
            where: { couponId: coupon.id, userId: user.id },
          })
        : 0;
      const check = evaluateCoupon({ coupon, subtotal, usedByUser });
      if (!check.ok) {
        return NextResponse.json(
          {
            error:
              check.error === "MIN_ORDER"
                ? COUPON_ERROR.MIN_ORDER(formatBDT(check.minOrderTotal))
                : check.error,
            code: "COUPON_INVALID",
          },
          { status: 422 }
        );
      }
      discountAmount = check.discount;
    }

    const orderTotal = money(subtotal - discountAmount + deliveryFee);

    // The customer agreed to the total shown on the checkout page. If a price
    // or delivery fee changed since then, show the new total before charging.
    const expectedTotal = Number(body.expectedTotal);
    if (Number.isFinite(expectedTotal) && Math.abs(expectedTotal - orderTotal) >= 0.01) {
      return NextResponse.json(
        {
          error: "Prices have changed since you opened this page. Please review the updated total and confirm again.",
          code: "PRICE_CHANGED",
          orderTotal,
        },
        { status: 409 }
      );
    }

    // Stock is tracked per product, so add up every size/colour line of the
    // same product before checking and decrementing it.
    const productById = new Map(items.map((item) => [item.productId, item.product]));
    const stockNeeds = Array.from(quantitiesByProduct(items), ([productId, quantity]) => ({
      productId,
      quantity,
      name: productById.get(productId)?.name,
    }));

    for (const need of stockNeeds) {
      const product = productById.get(need.productId);
      if (!product || product.stockAmount < need.quantity) {
        return NextResponse.json(
          {
            error:
              product && product.stockAmount > 0
                ? `Only ${product.stockAmount} of ${need.name || "an item"} left in stock. Please update your cart.`
                : `${need.name || "An item"} is out of stock. Please remove it from your cart.`,
          },
          { status: 409 }
        );
      }
    }

    const order = await prisma.$transaction(
      async (tx) => {
        // Decrement stock only when enough is left, so concurrent orders
        // can never oversell. Any shortfall rolls the whole order back.
        for (const need of stockNeeds) {
          const { count } = await tx.product.updateMany({
            where: { id: need.productId, isActive: true, stockAmount: { gte: need.quantity } },
            data: {
              stockAmount: { decrement: need.quantity },
              totalSales: { increment: need.quantity },
            },
          });
          if (count === 0) {
            throw new InsufficientStockError(`Insufficient stock for ${need.name || "an item"}`);
          }
        }

        // Claim the coupon before creating the order. The conditional update
        // is what stops two simultaneous checkouts from both taking the last
        // redemption: whichever UPDATE lands second matches no row.
        if (coupon) {
          const now = new Date();
          const { count } = await tx.coupon.updateMany({
            where: {
              id: coupon.id,
              isActive: true,
              // The window is re-checked here, not just at the preview, so a
              // coupon that expired while the customer was on the page is not
              // redeemed anyway.
              AND: [
                { OR: [{ startsAt: null }, { startsAt: { lte: now } }] },
                { OR: [{ endsAt: null }, { endsAt: { gte: now } }] },
              ],
              ...(coupon.usageLimit !== null && coupon.usageLimit !== undefined
                ? { usedCount: { lt: coupon.usageLimit } }
                : {}),
            },
            data: { usedCount: { increment: 1 } },
          });
          if (count === 0) {
            // Read the live row to say which rule stopped it, rather than
            // blaming the usage limit for an expired or switched-off coupon.
            const fresh = await tx.coupon.findUnique({ where: { id: coupon.id } });
            throw new CouponError(claimFailureReason(fresh, now));
          }

          // Per-user limit. A locking read ("FOR UPDATE") is used rather than
          // a plain count: under MySQL's default REPEATABLE READ a plain
          // SELECT reads from the transaction snapshot and would miss a
          // redemption another checkout committed a moment ago, letting the
          // same customer past the limit twice.
          if (coupon.perUserLimit > 0) {
            const rows = await tx.$queryRaw`
              SELECT COUNT(*) AS c
              FROM \`CouponRedemption\`
              WHERE \`couponId\` = ${coupon.id} AND \`userId\` = ${user.id}
              FOR UPDATE
            `;
            const mine = Number(rows?.[0]?.c ?? 0);
            if (mine >= coupon.perUserLimit) {
              throw new CouponError(COUPON_ERROR.USER_LIMIT);
            }
          }
        }

        const newOrder = await tx.order.create({
          data: {
            userId: user.id,
            shippingAddressId,
            shippingSnapshot: buildShippingSnapshot(address, user),
            paymentMethodId: paymentMethod.id,
            paymentMethodName: paymentMethod.name,
            transactionNumber,
            orderTotal,
            deliveryFee,
            discountAmount,
            couponCode: coupon ? coupon.code : null,
            customerNote,
            idempotencyKey,
            status: "PENDING",
            isPaid: false,
          },
        });

        if (coupon) {
          await tx.couponRedemption.create({
            data: {
              couponId: coupon.id,
              userId: user.id,
              orderId: newOrder.id,
              amount: discountAmount,
            },
          });
        }

        // One order line per cart line, keeping each size/colour.
        await tx.orderItem.createMany({
          data: items.map((item) =>
            buildOrderItem({
              orderId: newOrder.id,
              product: item.product,
              quantity: item.quantity,
              price: item.product.price,
              selectedSize: item.selectedSize,
              selectedColor: item.selectedColor,
            })
          ),
        });

        await tx.stockLedger.createMany({
          data: stockNeeds.map((need) => ({
            productId: need.productId,
            type: "SALE",
            quantity: -need.quantity,
            note: `Order ${orderNumber(newOrder.id)} placed`,
          })),
        });

        // Remove only the lines that were ordered.
        await tx.cartItem.deleteMany({ where: { id: { in: items.map((i) => i.id) }, cartId } });

        return newOrder;
      },
      { timeout: 15000 }
    );

    revalidateTag("products");

    // Send emails after the response so checkout is not slowed down by SMTP.
    after(async () => {
      try {
        const full = await prisma.order.findUnique({
          where: { id: order.id },
          include: orderInclude,
        });
        if (!full) return;
        await Promise.all([
          sendOrderEmail({
            email: user.email,
            subject: customerOrderSubject(full),
            html: createCustomerOrderEmail(full, user),
          }),
          process.env.ADMIN_EMAIL
            ? sendOrderEmail({
                email: process.env.ADMIN_EMAIL,
                subject: adminOrderSubject(full),
                html: createAdminOrderEmail(full, user),
              })
            : null,
        ]);
      } catch (emailError) {
        console.error("Failed to send order emails:", emailError);
      }
    });

    return NextResponse.json({ order: { id: order.id, orderTotal: order.orderTotal } }, { status: 201 });
  } catch (error) {
    if (error instanceof InsufficientStockError) {
      return NextResponse.json({ error: error.message }, { status: 409 });
    }
    // The coupon was still valid at the preview but was claimed or expired
    // before this order committed. Nothing was charged; the cart is intact.
    if (error instanceof CouponError) {
      return NextResponse.json(
        { error: error.message, code: "COUPON_INVALID" },
        { status: 422 }
      );
    }
    if (error?.code === "P2002") {
      const target = String(error.meta?.target || "");
      if (target.includes("idempotencyKey")) {
        // Two identical submits raced; the first one created the order.
        return NextResponse.json(
          { error: "Your order is already being placed. Please check your orders page." },
          { status: 409 }
        );
      }
      return NextResponse.json(
        { error: "This transaction number has already been used." },
        { status: 409 }
      );
    }
    console.error("Failed to create order:", error);
    return NextResponse.json({ error: "Failed to create order" }, { status: 500 });
  }
}
