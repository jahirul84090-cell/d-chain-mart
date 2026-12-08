import { NextResponse } from "next/server";

import { requireAuthenticatedUser } from "@/lib/authCheck";
import { prisma } from "@/lib/prisma";
import { cleanText } from "@/lib/sanitize";
import { normalizeCode, MAX_CODE_LENGTH } from "@/lib/coupon";

const select = {
  id: true,
  code: true,
  type: true,
  value: true,
  maxDiscount: true,
  minOrderTotal: true,
  usageLimit: true,
  perUserLimit: true,
  usedCount: true,
  startsAt: true,
  endsAt: true,
  isActive: true,
  createdAt: true,
  updatedAt: true,
};

const MAX_FIXED_VALUE = 1000000;
const CODE_PATTERN = /^[A-Z0-9][A-Z0-9_-]{2,31}$/;

export async function GET(request) {
  try {
    const authCheck = await requireAuthenticatedUser(request);
    if (authCheck) return authCheck;

    const coupons = await prisma.coupon.findMany({
      select,
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json({ coupons }, { status: 200 });
  } catch (error) {
    console.error("Error fetching coupons:", error);
    return NextResponse.json({ error: "Failed to fetch coupons" }, { status: 500 });
  }
}

// Parses and checks one coupon's fields. Returns { data } or { error }.
function readInput(body) {
  const code = normalizeCode(body?.code);
  if (!code) return { error: "Code is required" };
  if (!CODE_PATTERN.test(code)) {
    return {
      error: `Code must be ${3}–${MAX_CODE_LENGTH} characters: letters, numbers, dashes or underscores.`,
    };
  }

  const type = body?.type === "FIXED" ? "FIXED" : "PERCENT";

  const value = Number.parseFloat(body?.value);
  if (!Number.isFinite(value) || value <= 0) {
    return { error: "Value must be greater than 0" };
  }
  if (type === "PERCENT" && value > 100) {
    return { error: "A percentage coupon cannot be more than 100%" };
  }
  if (type === "FIXED" && value > MAX_FIXED_VALUE) {
    return { error: "That fixed amount is too large" };
  }

  // Only meaningful for percentage coupons.
  let maxDiscount = null;
  if (type === "PERCENT" && body?.maxDiscount !== "" && body?.maxDiscount != null) {
    const parsed = Number.parseFloat(body.maxDiscount);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      return { error: "Maximum discount must be greater than 0, or left empty" };
    }
    maxDiscount = Math.round(parsed * 100) / 100;
  }

  const minOrderTotal =
    body?.minOrderTotal === "" || body?.minOrderTotal == null
      ? 0
      : Number.parseFloat(body.minOrderTotal);
  if (!Number.isFinite(minOrderTotal) || minOrderTotal < 0) {
    return { error: "Minimum order must be 0 or more" };
  }

  let usageLimit = null;
  if (body?.usageLimit !== "" && body?.usageLimit != null) {
    const parsed = Number.parseInt(body.usageLimit, 10);
    if (!Number.isFinite(parsed) || parsed < 1) {
      return { error: "Total usage limit must be 1 or more, or left empty for unlimited" };
    }
    usageLimit = parsed;
  }

  const perUserLimit =
    body?.perUserLimit === "" || body?.perUserLimit == null
      ? 1
      : Number.parseInt(body.perUserLimit, 10);
  if (!Number.isFinite(perUserLimit) || perUserLimit < 1) {
    return { error: "Per-customer limit must be 1 or more" };
  }

  const startsAt = body?.startsAt ? new Date(body.startsAt) : null;
  const endsAt = body?.endsAt ? new Date(body.endsAt) : null;
  if (startsAt && Number.isNaN(startsAt.getTime())) {
    return { error: "Start date is not valid" };
  }
  if (endsAt && Number.isNaN(endsAt.getTime())) {
    return { error: "End date is not valid" };
  }
  if (startsAt && endsAt && endsAt <= startsAt) {
    return { error: "The end date must be after the start date" };
  }

  return {
    data: {
      code,
      type,
      value: Math.round(value * 100) / 100,
      maxDiscount,
      minOrderTotal: Math.round(minOrderTotal * 100) / 100,
      usageLimit,
      perUserLimit,
      startsAt,
      endsAt,
      isActive: body?.isActive !== false,
    },
  };
}

const duplicate = () =>
  NextResponse.json({ error: "A coupon with that code already exists." }, { status: 409 });

export async function POST(request) {
  try {
    const authCheck = await requireAuthenticatedUser(request);
    if (authCheck) return authCheck;

    const { data, error } = readInput(await request.json().catch(() => ({})));
    if (error) return NextResponse.json({ error }, { status: 400 });

    const coupon = await prisma.coupon.create({ data, select });
    return NextResponse.json({ coupon }, { status: 201 });
  } catch (error) {
    if (error?.code === "P2002") return duplicate();
    console.error("Error creating coupon:", error);
    return NextResponse.json({ error: "Failed to create coupon" }, { status: 500 });
  }
}

export async function PATCH(request) {
  try {
    const authCheck = await requireAuthenticatedUser(request);
    if (authCheck) return authCheck;

    const body = await request.json().catch(() => ({}));
    if (!body?.id) return NextResponse.json({ error: "Missing id" }, { status: 400 });

    // Toggling active from the list sends only { id, isActive }.
    if (Object.keys(body).length === 2 && typeof body.isActive === "boolean") {
      const coupon = await prisma.coupon.update({
        where: { id: body.id },
        data: { isActive: body.isActive },
        select,
      });
      return NextResponse.json({ coupon }, { status: 200 });
    }

    const { data, error } = readInput(body);
    if (error) return NextResponse.json({ error }, { status: 400 });

    // usedCount is never editable: it is the redemption history.
    const coupon = await prisma.coupon.update({ where: { id: body.id }, data, select });
    return NextResponse.json({ coupon }, { status: 200 });
  } catch (error) {
    if (error?.code === "P2002") return duplicate();
    if (error?.code === "P2025") {
      return NextResponse.json({ error: "Coupon not found" }, { status: 404 });
    }
    console.error("Error updating coupon:", error);
    return NextResponse.json({ error: "Failed to update coupon" }, { status: 500 });
  }
}

export async function DELETE(request) {
  try {
    const authCheck = await requireAuthenticatedUser(request);
    if (authCheck) return authCheck;

    const { id } = await request.json().catch(() => ({}));
    if (!id) return NextResponse.json({ error: "Missing id" }, { status: 400 });

    // A coupon that has been used is part of the order history, so it is
    // deactivated rather than deleted and its redemptions are kept.
    const used = await prisma.couponRedemption.count({ where: { couponId: id } });
    if (used > 0) {
      const coupon = await prisma.coupon.update({
        where: { id },
        data: { isActive: false },
        select,
      });
      return NextResponse.json(
        {
          coupon,
          message: `This coupon has been used on ${used} ${used === 1 ? "order" : "orders"}, so it was deactivated instead of deleted.`,
          deactivated: true,
        },
        { status: 200 }
      );
    }

    await prisma.coupon.delete({ where: { id } });
    return NextResponse.json({ message: "Coupon deleted" }, { status: 200 });
  } catch (error) {
    if (error?.code === "P2025") {
      return NextResponse.json({ error: "Coupon not found" }, { status: 404 });
    }
    console.error("Error deleting coupon:", error);
    return NextResponse.json({ error: "Failed to delete coupon" }, { status: 500 });
  }
}
