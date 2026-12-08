import test from "node:test";
import assert from "node:assert/strict";

import {
  COUPON_ERROR,
  claimFailureReason,
  discountFor,
  evaluateCoupon,
  normalizeCode,
  releaseCoupon,
  reclaimCoupon,
  applyStatusCouponChange,
} from "@/lib/coupon";

// A plain 10% coupon with no limits, copied and changed per case.
const coupon = (over = {}) => ({
  id: "c1",
  code: "SAVE10",
  type: "PERCENT",
  value: 10,
  maxDiscount: null,
  minOrderTotal: 0,
  usageLimit: null,
  perUserLimit: 1,
  usedCount: 0,
  startsAt: null,
  endsAt: null,
  isActive: true,
  ...over,
});

const DAY = 24 * 60 * 60 * 1000;

test("codes are matched upper-case and trimmed", () => {
  assert.equal(normalizeCode("  save10 "), "SAVE10");
  assert.equal(normalizeCode(null), "");
  assert.equal(normalizeCode("x".repeat(40)).length, 32);
});

test("percentage coupons take their share and respect the cap", () => {
  assert.equal(discountFor(coupon(), 1000), 100);
  assert.equal(discountFor(coupon({ maxDiscount: 50 }), 1000), 50);
  // Cap above the discount leaves it alone.
  assert.equal(discountFor(coupon({ maxDiscount: 500 }), 1000), 100);
  // Rounded to 2dp, never a long float.
  assert.equal(discountFor(coupon({ value: 33.333 }), 1000), 333.33);
});

test("fixed coupons take their amount and ignore maxDiscount", () => {
  assert.equal(discountFor(coupon({ type: "FIXED", value: 200 }), 1000), 200);
  assert.equal(
    discountFor(coupon({ type: "FIXED", value: 200, maxDiscount: 50 }), 1000),
    200
  );
});

test("a coupon never takes more than the goods", () => {
  // It must not eat into the delivery fee or pay the customer.
  assert.equal(discountFor(coupon({ type: "FIXED", value: 5000 }), 1000), 1000);
  assert.equal(discountFor(coupon({ value: 100 }), 999.99), 999.99);
});

test("no cart, no coupon", () => {
  assert.equal(discountFor(coupon(), 0), 0);
  assert.equal(discountFor(coupon(), -10), 0);
  assert.equal(discountFor(null, 1000), 0);

  const result = evaluateCoupon({ coupon: coupon(), subtotal: 0 });
  assert.equal(result.ok, false);
  assert.equal(result.error, COUPON_ERROR.EMPTY_CART);
});

test("an unknown or switched-off coupon is refused", () => {
  assert.equal(
    evaluateCoupon({ coupon: null, subtotal: 1000 }).error,
    COUPON_ERROR.NOT_FOUND
  );
  assert.equal(
    evaluateCoupon({ coupon: coupon({ isActive: false }), subtotal: 1000 }).error,
    COUPON_ERROR.INACTIVE
  );
});

test("the date window is enforced at both ends", () => {
  const now = new Date("2026-06-15T12:00:00Z");
  assert.equal(
    evaluateCoupon({
      coupon: coupon({ startsAt: new Date(now.getTime() + DAY) }),
      subtotal: 1000,
      now,
    }).error,
    COUPON_ERROR.NOT_STARTED
  );
  assert.equal(
    evaluateCoupon({
      coupon: coupon({ endsAt: new Date(now.getTime() - DAY) }),
      subtotal: 1000,
      now,
    }).error,
    COUPON_ERROR.EXPIRED
  );
  // Inside the window it goes through.
  assert.equal(
    evaluateCoupon({
      coupon: coupon({
        startsAt: new Date(now.getTime() - DAY),
        endsAt: new Date(now.getTime() + DAY),
      }),
      subtotal: 1000,
      now,
    }).ok,
    true
  );
});

test("usage limits are counted in total and per customer", () => {
  assert.equal(
    evaluateCoupon({ coupon: coupon({ usageLimit: 5, usedCount: 5 }), subtotal: 1000 }).error,
    COUPON_ERROR.USED_UP
  );
  assert.equal(
    evaluateCoupon({ coupon: coupon({ usageLimit: 5, usedCount: 4 }), subtotal: 1000 }).ok,
    true
  );
  assert.equal(
    evaluateCoupon({ coupon: coupon(), subtotal: 1000, usedByUser: 1 }).error,
    COUPON_ERROR.USER_LIMIT
  );
  // A null limit means unlimited, and must not be read as a limit of 0.
  assert.equal(
    evaluateCoupon({ coupon: coupon({ usageLimit: null, usedCount: 999 }), subtotal: 1000 }).ok,
    true
  );
});

test("the minimum order is checked on the goods, before delivery", () => {
  const result = evaluateCoupon({
    coupon: coupon({ minOrderTotal: 2000 }),
    subtotal: 1999,
  });
  assert.equal(result.ok, false);
  assert.equal(result.error, "MIN_ORDER");
  assert.equal(result.minOrderTotal, 2000);

  assert.equal(
    evaluateCoupon({ coupon: coupon({ minOrderTotal: 2000 }), subtotal: 2000 }).ok,
    true
  );
});

test("a coupon worth nothing says so instead of claiming a bad code", () => {
  const result = evaluateCoupon({ coupon: coupon({ value: 0.001 }), subtotal: 100 });
  assert.equal(result.ok, false);
  assert.equal(result.error, COUPON_ERROR.NO_DISCOUNT);
});

test("a failed claim names the rule that stopped it", () => {
  const now = new Date("2026-06-15T12:00:00Z");
  assert.equal(claimFailureReason(null, now), COUPON_ERROR.NOT_FOUND);
  assert.equal(claimFailureReason(coupon({ isActive: false }), now), COUPON_ERROR.INACTIVE);
  assert.equal(
    claimFailureReason(coupon({ endsAt: new Date(now.getTime() - DAY) }), now),
    COUPON_ERROR.EXPIRED
  );
  assert.equal(
    claimFailureReason(coupon({ startsAt: new Date(now.getTime() + DAY) }), now),
    COUPON_ERROR.NOT_STARTED
  );
  // Nothing else to blame: the usage limit.
  assert.equal(claimFailureReason(coupon(), now), COUPON_ERROR.USED_UP);
});

/* ─── Redemption bookkeeping ─────────────────────────────────────────── */

// Smallest stand-in for the Prisma transaction client these helpers use.
function fakeTx({ redemptions = [], coupons = [] } = {}) {
  const state = { redemptions: [...redemptions], coupons: [...coupons] };
  const matches = (row, where) =>
    Object.entries(where).every(([field, want]) =>
      want && typeof want === "object" && "gt" in want ? row[field] > want.gt : row[field] === want
    );
  return {
    state,
    couponRedemption: {
      findUnique: async ({ where }) =>
        state.redemptions.find((r) => r.orderId === where.orderId) || null,
      delete: async ({ where }) => {
        state.redemptions = state.redemptions.filter((r) => r.orderId !== where.orderId);
      },
      create: async ({ data }) => {
        state.redemptions.push({ ...data });
        return data;
      },
    },
    coupon: {
      findUnique: async ({ where }) =>
        state.coupons.find((c) => (where.id ? c.id === where.id : c.code === where.code)) || null,
      update: async ({ where, data }) => {
        const row = state.coupons.find((c) => c.id === where.id);
        if (data.usedCount?.increment) row.usedCount += data.usedCount.increment;
        return row;
      },
      updateMany: async ({ where, data }) => {
        const hit = state.coupons.filter((c) => matches(c, where));
        for (const row of hit) {
          if (data.usedCount?.decrement) row.usedCount -= data.usedCount.decrement;
        }
        return { count: hit.length };
      },
    },
  };
}

test("cancelling gives the coupon back to the customer and the campaign", async () => {
  const tx = fakeTx({
    coupons: [coupon({ usedCount: 3 })],
    redemptions: [{ couponId: "c1", userId: "u1", orderId: "o1", amount: 100 }],
  });

  assert.equal(await releaseCoupon(tx, "o1"), true);
  assert.equal(tx.state.redemptions.length, 0);
  assert.equal(tx.state.coupons[0].usedCount, 2);
});

test("releasing an order that used no coupon changes nothing", async () => {
  const tx = fakeTx({ coupons: [coupon({ usedCount: 3 })] });
  assert.equal(await releaseCoupon(tx, "o1"), false);
  assert.equal(tx.state.coupons[0].usedCount, 3);
});

test("a count already at zero never goes negative", async () => {
  const tx = fakeTx({
    coupons: [coupon({ usedCount: 0 })],
    redemptions: [{ couponId: "c1", userId: "u1", orderId: "o1", amount: 100 }],
  });
  await releaseCoupon(tx, "o1");
  assert.equal(tx.state.coupons[0].usedCount, 0);
});

test("reopening a cancelled order takes the coupon again", async () => {
  const tx = fakeTx({ coupons: [coupon({ usedCount: 2 })] });
  const order = { id: "o1", userId: "u1", couponCode: "SAVE10", discountAmount: 100 };

  assert.equal(await reclaimCoupon(tx, order), true);
  assert.equal(tx.state.coupons[0].usedCount, 3);
  assert.equal(tx.state.redemptions[0].amount, 100);
  // Twice over must not double-count.
  assert.equal(await reclaimCoupon(tx, order), false);
  assert.equal(tx.state.coupons[0].usedCount, 3);
});

test("reopening an order whose coupon was deleted is skipped", async () => {
  const tx = fakeTx({ coupons: [] });
  const order = { id: "o1", userId: "u1", couponCode: "GONE", discountAmount: 100 };
  assert.equal(await reclaimCoupon(tx, order), false);
  assert.equal(tx.state.redemptions.length, 0);
});

test("the status change releases on cancel and reclaims on reopen", async () => {
  const tx = fakeTx({
    coupons: [coupon({ usedCount: 1 })],
    redemptions: [{ couponId: "c1", userId: "u1", orderId: "o1", amount: 100 }],
  });
  const order = {
    id: "o1",
    userId: "u1",
    status: "PENDING",
    couponCode: "SAVE10",
    discountAmount: 100,
  };

  await applyStatusCouponChange(tx, order, "CANCELLED");
  assert.equal(tx.state.coupons[0].usedCount, 0);
  assert.equal(tx.state.redemptions.length, 0);

  await applyStatusCouponChange(tx, { ...order, status: "CANCELLED" }, "PENDING");
  assert.equal(tx.state.coupons[0].usedCount, 1);
  assert.equal(tx.state.redemptions.length, 1);

  // Moves that are not into or out of cancelled leave it alone.
  await applyStatusCouponChange(tx, { ...order, status: "PENDING" }, "SHIPPED");
  assert.equal(tx.state.coupons[0].usedCount, 1);
});
