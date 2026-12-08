// Coupon rules, shared by the preview endpoint the checkout page calls and by
// the order transaction that actually redeems the code. Both go through
// `evaluateCoupon` so a coupon can never be shown as valid at checkout and
// then rejected (or priced differently) when the order is placed.
//
// Coupons apply to regular checkout orders only. EMI/loan applications have
// their own pricing flow and never carry one.

import { money } from "./order-status";

export const MAX_CODE_LENGTH = 32;

// Returned to the customer, so each message says what to do next.
export const COUPON_ERROR = {
  NOT_FOUND: "That coupon code is not valid.",
  INACTIVE: "That coupon is no longer active.",
  NOT_STARTED: "That coupon is not active yet.",
  EXPIRED: "That coupon has expired.",
  USED_UP: "That coupon has reached its usage limit.",
  USER_LIMIT: "You have already used that coupon.",
  MIN_ORDER: (min) => `Spend ${min} or more to use that coupon.`,
  EMPTY_CART: "Add something to your cart before applying a coupon.",
  NO_DISCOUNT: "That coupon takes nothing off this order.",
};

// Upper-cased and trimmed; returns "" when there is nothing usable.
export function normalizeCode(input) {
  return String(input ?? "")
    .trim()
    .toUpperCase()
    .slice(0, MAX_CODE_LENGTH);
}

/**
 * Taka taken off `subtotal` by `coupon`, rounded to 2dp.
 *
 * Never exceeds the subtotal — a coupon worth more than the cart brings the
 * goods to zero, it does not eat into the delivery fee or pay the customer.
 */
export function discountFor(coupon, subtotal) {
  if (!coupon || !Number.isFinite(subtotal) || subtotal <= 0) return 0;

  let off =
    coupon.type === "FIXED"
      ? Number(coupon.value)
      : (subtotal * Number(coupon.value)) / 100;

  if (!Number.isFinite(off) || off <= 0) return 0;

  // maxDiscount caps a percentage coupon ("20% off, up to ৳500").
  if (coupon.type === "PERCENT" && Number.isFinite(Number(coupon.maxDiscount))) {
    const cap = Number(coupon.maxDiscount);
    if (cap > 0) off = Math.min(off, cap);
  }

  return money(Math.min(off, subtotal));
}

/**
 * Check a coupon against a customer and a cart subtotal.
 *
 * `usedByUser` is the caller's count of this customer's past redemptions, so
 * this stays a pure function and the caller can read it inside or outside a
 * transaction as needed.
 *
 * Returns { ok: true, coupon, discount } or { ok: false, error }.
 */
export function evaluateCoupon({ coupon, subtotal, usedByUser = 0, now = new Date() }) {
  if (!coupon) return { ok: false, error: COUPON_ERROR.NOT_FOUND };
  if (!coupon.isActive) return { ok: false, error: COUPON_ERROR.INACTIVE };

  if (!Number.isFinite(subtotal) || subtotal <= 0) {
    return { ok: false, error: COUPON_ERROR.EMPTY_CART };
  }

  if (coupon.startsAt && now < new Date(coupon.startsAt)) {
    return { ok: false, error: COUPON_ERROR.NOT_STARTED };
  }
  if (coupon.endsAt && now > new Date(coupon.endsAt)) {
    return { ok: false, error: COUPON_ERROR.EXPIRED };
  }

  if (
    Number.isFinite(Number(coupon.usageLimit)) &&
    coupon.usageLimit !== null &&
    coupon.usedCount >= coupon.usageLimit
  ) {
    return { ok: false, error: COUPON_ERROR.USED_UP };
  }

  if (coupon.perUserLimit > 0 && usedByUser >= coupon.perUserLimit) {
    return { ok: false, error: COUPON_ERROR.USER_LIMIT };
  }

  // Checked against the goods only, before delivery is added.
  if (subtotal < Number(coupon.minOrderTotal || 0)) {
    return { ok: false, error: "MIN_ORDER", minOrderTotal: Number(coupon.minOrderTotal) };
  }

  const discount = discountFor(coupon, subtotal);
  // A real code that happens to be worth nothing on this cart (a rounding
  // case): say so rather than sending the customer back to check for a typo.
  if (discount <= 0) return { ok: false, error: COUPON_ERROR.NO_DISCOUNT };

  return { ok: true, coupon, discount };
}

/**
 * Why a coupon that passed the preview failed to be claimed, read from the
 * live row inside the transaction so the customer gets the real reason
 * instead of a catch-all "used up".
 */
export function claimFailureReason(fresh, now = new Date()) {
  if (!fresh) return COUPON_ERROR.NOT_FOUND;
  if (!fresh.isActive) return COUPON_ERROR.INACTIVE;
  if (fresh.startsAt && now < new Date(fresh.startsAt)) return COUPON_ERROR.NOT_STARTED;
  if (fresh.endsAt && now > new Date(fresh.endsAt)) return COUPON_ERROR.EXPIRED;
  return COUPON_ERROR.USED_UP;
}

/* ─── Redemption bookkeeping ──────────────────────────────────────────
   Stock taken at checkout is returned when an order is cancelled and taken
   again if it is reopened. A coupon is treated the same way, so cancelling
   does not quietly burn a customer's one-per-person code or a campaign's
   remaining uses. Both helpers run inside the caller's transaction.        */

/**
 * Hand a cancelled (or deleted) order's coupon back: drop the redemption row
 * and give the campaign its use back. Returns true when there was one.
 */
export async function releaseCoupon(tx, orderId) {
  if (!orderId) return false;

  const redemption = await tx.couponRedemption.findUnique({ where: { orderId } });
  if (!redemption) return false;

  await tx.couponRedemption.delete({ where: { orderId } });
  // Guarded so a count that is already 0 (hand-edited, or an older order
  // released twice) can never go negative.
  await tx.coupon.updateMany({
    where: { id: redemption.couponId, usedCount: { gt: 0 } },
    data: { usedCount: { decrement: 1 } },
  });
  return true;
}

/**
 * Take the coupon again when a cancelled order is reopened, for the amount
 * the order was placed with. The limits are not re-checked: the order already
 * exists and keeps its discount, so refusing here would only leave the books
 * disagreeing with the order. A coupon deleted in the meantime is skipped.
 */
export async function reclaimCoupon(tx, order) {
  if (!order?.id || !order.couponCode) return false;

  const existing = await tx.couponRedemption.findUnique({ where: { orderId: order.id } });
  if (existing) return false;

  const coupon = await tx.coupon.findUnique({ where: { code: normalizeCode(order.couponCode) } });
  if (!coupon) return false;

  await tx.couponRedemption.create({
    data: {
      couponId: coupon.id,
      userId: order.userId,
      orderId: order.id,
      amount: order.discountAmount || 0,
    },
  });
  await tx.coupon.update({
    where: { id: coupon.id },
    data: { usedCount: { increment: 1 } },
  });
  return true;
}

/**
 * The coupon side of a status change, mirroring `applyStatusStockChange`.
 * Call inside the transaction, before the order row is updated.
 */
export async function applyStatusCouponChange(tx, order, nextStatus) {
  if (!nextStatus || nextStatus === order.status) return;
  const wasCancelled = order.status === "CANCELLED";
  const willBeCancelled = nextStatus === "CANCELLED";

  if (!wasCancelled && willBeCancelled) await releaseCoupon(tx, order.id);
  if (wasCancelled && !willBeCancelled) await reclaimCoupon(tx, order);
}

// Fields safe to send to the browser — never the usage counts of other customers.
export function publicCoupon(coupon, discount) {
  return {
    code: coupon.code,
    type: coupon.type,
    value: coupon.value,
    discount,
  };
}
