import { NextResponse } from "next/server";

import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/user";
import { limitRequest } from "@/lib/rate-limit";
import { money } from "@/lib/order-status";
import { formatBDT } from "@/lib/format";
import {
  COUPON_ERROR,
  evaluateCoupon,
  normalizeCode,
  publicCoupon,
} from "@/lib/coupon";

/**
 * POST /api/coupons/validate — preview a coupon for the signed-in customer.
 *
 * Body: { code, cartId, itemIds? }
 *
 * The subtotal is recomputed from the customer's own cart rows rather than
 * taken from the request, so the preview cannot be inflated by editing the
 * body. This only previews: the coupon is redeemed when the order is placed.
 */
export async function POST(request) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Stops the endpoint being used to guess codes.
    const limited = limitRequest(request, "validate-coupon", {
      key: user.id,
      limit: 20,
      windowMs: 10 * 60 * 1000,
      message: "Too many coupon attempts. Please try again in a few minutes.",
    });
    if (limited) return limited;

    const body = await request.json().catch(() => ({}));
    const code = normalizeCode(body.code);
    const cartId = body.cartId;
    const itemIds = Array.isArray(body.itemIds)
      ? body.itemIds.filter((id) => typeof id === "string").slice(0, 200)
      : null;

    if (!code) {
      return NextResponse.json({ error: "Enter a coupon code." }, { status: 400 });
    }
    if (!cartId) {
      return NextResponse.json({ error: "Missing cart" }, { status: 400 });
    }

    const cart = await prisma.cart.findFirst({
      where: { id: cartId, userId: user.id },
      include: { items: { include: { product: true } } },
    });
    if (!cart) {
      return NextResponse.json({ error: "Invalid cart" }, { status: 400 });
    }

    // Match the lines checkout is actually ordering ("Buy now" sends itemIds).
    const items = itemIds?.length
      ? cart.items.filter((item) => itemIds.includes(item.id))
      : cart.items;

    const subtotal = money(
      items.reduce((sum, item) => sum + item.product.price * item.quantity, 0)
    );

    const coupon = await prisma.coupon.findUnique({ where: { code } });

    const usedByUser = coupon
      ? await prisma.couponRedemption.count({
          where: { couponId: coupon.id, userId: user.id },
        })
      : 0;

    const result = evaluateCoupon({ coupon, subtotal, usedByUser });

    if (!result.ok) {
      const error =
        result.error === "MIN_ORDER"
          ? COUPON_ERROR.MIN_ORDER(formatBDT(result.minOrderTotal))
          : result.error;
      return NextResponse.json({ error }, { status: 422 });
    }

    return NextResponse.json(
      { coupon: publicCoupon(result.coupon, result.discount), subtotal },
      { status: 200 }
    );
  } catch (error) {
    console.error("Failed to validate coupon:", error);
    return NextResponse.json({ error: "Could not check that coupon" }, { status: 500 });
  }
}
