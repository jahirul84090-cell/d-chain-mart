import { revalidateTag } from "next/cache";
import { prisma } from "@/lib/prisma";
import { NextResponse } from "next/server";

import { requireAuthenticatedUser } from "@/lib/authCheck";
import { placeCustomerOrder } from "@/lib/order-create";
import { updateOrderAsAdmin } from "@/lib/order-update";
import { ORDER_STATUSES } from "@/lib/order-status";
import { normalizeCode, releaseCoupon } from "@/lib/coupon";

export async function GET(request) {
  const authCheck = await requireAuthenticatedUser(request);

  if (authCheck) return authCheck;

  const { searchParams } = new URL(request.url);
  const status = ORDER_STATUSES.includes(searchParams.get("status")) ? searchParams.get("status") : undefined;

  const isPaid =
    searchParams.get("isPaid") === "true"
      ? true
      : searchParams.get("isPaid") === "false"
      ? false
      : undefined;
  const search = (searchParams.get("search") || "").trim().slice(0, 100) || undefined;
  // Ignore dates that do not parse instead of failing the whole request.
  const validDate = (value) => (value && !Number.isNaN(new Date(value).getTime()) ? value : undefined);
  const fromDate = validDate(searchParams.get("fromDate"));
  const toDate = validDate(searchParams.get("toDate"));
  const paymentMethodId = searchParams.get("paymentMethodId") || undefined;
  // Only sort on known columns; anything else would make Prisma throw.
  const SORTABLE = ["createdAt", "orderTotal", "deliveryFee", "status"];
  const sortBy = SORTABLE.includes(searchParams.get("sortBy")) ? searchParams.get("sortBy") : "createdAt";
  const sortOrder = searchParams.get("sortOrder") === "asc" ? "asc" : "desc";
  const page = Math.max(1, parseInt(searchParams.get("page")) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(searchParams.get("limit")) || 10));

  // Order numbers are shown as DCM-XXXXXXXX (the first 8 characters of
  // the id, uppercased), so accept that form in the search box too.
  const idSearch = search?.replace(/^DCM-/i, "").toLowerCase();

  try {
    // Every filter except status, so the status tabs can show counts.
    const baseFilters = [
        isPaid !== undefined ? { isPaid } : {},
        paymentMethodId ? { paymentMethodId } : {},
        search
          ? {
              OR: [
                { id: { startsWith: idSearch } },
                { user: { email: { contains: search } } },
                { user: { name: { contains: search } } },
                { shippingAddress: { phoneNumber: { contains: search } } },
                { transactionNumber: { contains: search } },
                { trackingNumber: { contains: search } },
                // Codes are stored upper-case, so "save10" finds SAVE10 too.
                // This is what makes "show me every order on this campaign"
                // one search instead of reading down the list.
                { couponCode: { contains: normalizeCode(search) } },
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
    ];
    const where = { AND: [status ? { status } : {}, ...baseFilters] };

    const [orders, total] = await Promise.all([
      prisma.order.findMany({
        where,
        include: {
          user: { select: { email: true, name: true } },
          shippingAddress: {
            select: { recipientName: true, street: true, city: true, state: true, zipCode: true, country: true, phoneNumber: true },
          },
          paymentMethod: { select: { name: true, isCashOnDelivery: true } },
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

    const grouped = await prisma.order.groupBy({
      by: ["status"],
      where: { AND: baseFilters },
      _count: { _all: true },
    });
    const statusCounts = Object.fromEntries(grouped.map((g) => [g.status, g._count._all]));

    return NextResponse.json(
      {
        orders,
        total,
        statusCounts,
        totalPages: Math.ceil(total / limit),
        currentPage: page,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("Error fetching orders:", error);
    return NextResponse.json(
      { error: "Failed to fetch orders" },
      { status: 500 }
    );
  }
}

async function handlePATCH(request) {
  const authCheck = await requireAuthenticatedUser(request);
  if (authCheck) return authCheck;

  const body = await request.json().catch(() => ({}));
  return updateOrderAsAdmin(body?.id, body);
}

async function handleDELETE(request) {
  const authCheck = await requireAuthenticatedUser(request);
  if (authCheck) return authCheck;

  try {
    const { id } = await request.json().catch(() => ({}));
    if (!id) {
      return NextResponse.json({ error: "Missing order ID" }, { status: 400 });
    }

    const existing = await prisma.order.findUnique({
      where: { id },
      include: { items: true },
    });
    if (!existing) {
      return NextResponse.json({ error: "Order not found" }, { status: 404 });
    }

    // Keep the sales record for live orders: they must be cancelled (which
    // returns their stock) before they can be deleted.
    if (existing.status !== "CANCELLED") {
      return NextResponse.json(
        { error: "Only cancelled orders can be deleted. Cancel the order first." },
        { status: 409 }
      );
    }

    await prisma.$transaction(async (tx) => {
      await tx.invoice.deleteMany({ where: { orderId: id } });
      await tx.loanApplication.updateMany({ where: { orderId: id }, data: { orderId: null } });
      // A redemption row points at this order and blocks the delete. Cancelling
      // already released it; this covers orders cancelled before that was so.
      await releaseCoupon(tx, id);
      await tx.orderItem.deleteMany({ where: { orderId: id } });
      await tx.order.delete({ where: { id } });
    });

    return NextResponse.json({ message: "Order deleted" }, { status: 200 });
  } catch (error) {
    console.error("Error deleting order:", error);
    return NextResponse.json({ error: "Failed to delete order" }, { status: 500 });
  }
}

// Customers place orders at POST /api/orders. This alias keeps older clients
// (and cached pages) working.
export async function POST(request) {
  return placeCustomerOrder(request);
}

// Refresh cached storefront data after a successful change.
export async function PATCH(...args) {
  const response = await handlePATCH(...args);
  if (response?.ok) {
    revalidateTag("products");
  }
  return response;
}

export async function DELETE(...args) {
  const response = await handleDELETE(...args);
  if (response?.ok) {
    revalidateTag("products");
  }
  return response;
}
