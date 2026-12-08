import { NextResponse } from "next/server";

import { requireAuthenticatedUser } from "@/lib/authCheck";
import { prisma } from "@/lib/prisma";
import { buildExport } from "@/lib/export/report";
import { normalizeCode } from "@/lib/coupon";
import { ORDER_STATUSES } from "@/lib/order-status";
import { readRange } from "@/lib/export/range-params";
import { formatDate, orderNumber, ORDER_STATUS_LABEL } from "@/lib/format";

const COLUMNS = [
  { key: "order", header: "Order", type: "text", width: 15 },
  { key: "placed", header: "Placed", type: "date", width: 21 },
  { key: "customer", header: "Customer", type: "text", width: 22 },
  { key: "phone", header: "Phone", type: "text", width: 15 },
  { key: "city", header: "City", type: "text", width: 14 },
  { key: "items", header: "Items", type: "int", width: 8 },
  { key: "subtotal", header: "Subtotal", type: "money", width: 14 },
  { key: "discount", header: "Discount", type: "money", width: 13 },
  { key: "coupon", header: "Coupon", type: "text", width: 12 },
  { key: "delivery", header: "Delivery", type: "money", width: 12 },
  { key: "total", header: "Total", type: "money", width: 14 },
  { key: "payment", header: "Payment", type: "text", width: 18 },
  { key: "paid", header: "Paid", type: "text", width: 9 },
  { key: "status", header: "Status", type: "text", width: 12 },
];

// GET /api/admin/orders/export?format=xlsx|pdf&status=&isPaid=&search=&fromDate=&toDate=&paymentMethodId=
// Takes the same filters as the orders list, so what you see is what you get.
export async function GET(request) {
  const authCheck = await requireAuthenticatedUser(request);
  if (authCheck) return authCheck;

  try {
    const { searchParams } = new URL(request.url);
    const format = searchParams.get("format") === "pdf" ? "pdf" : "xlsx";

    const status = ORDER_STATUSES.includes(searchParams.get("status"))
      ? searchParams.get("status")
      : undefined;
    const isPaid =
      searchParams.get("isPaid") === "true"
        ? true
        : searchParams.get("isPaid") === "false"
        ? false
        : undefined;
    const search = (searchParams.get("search") || "").trim().slice(0, 100) || undefined;
    // Dhaka civil days, shared with the picker in the export menu.
    const range = readRange(searchParams, "createdAt");
    const paymentMethodId = searchParams.get("paymentMethodId") || undefined;
    const idSearch = search?.replace(/^DCM-/i, "").toLowerCase();

    const where = {
      AND: [
        status ? { status } : {},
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
                { couponCode: { contains: normalizeCode(search) } },
              ],
            }
          : {},
        range.where,
      ],
    };

    const orders = await prisma.order.findMany({
      where,
      include: {
        user: { select: { name: true, email: true } },
        shippingAddress: { select: { city: true, phoneNumber: true } },
        paymentMethod: { select: { name: true } },
        items: { select: { quantity: true } },
      },
      orderBy: { createdAt: "desc" },
      // A guard rail: a shop with years of orders should narrow the dates
      // rather than wait on a single enormous file.
      take: 5000,
    });

    const rows = orders.map((order) => {
      const discount = order.discountAmount || 0;
      return {
        order: orderNumber(order.id),
        placed: formatDate(order.createdAt, { withTime: true }),
        customer: order.user?.name || order.user?.email || "—",
        phone: order.shippingAddress?.phoneNumber || "",
        city: order.shippingAddress?.city || "",
        items: order.items.reduce((sum, item) => sum + item.quantity, 0),
        // orderTotal = subtotal - discount + delivery, so the goods come to
        // the total with the delivery taken off and the discount added back.
        subtotal: order.orderTotal - (order.deliveryFee || 0) + discount,
        discount,
        coupon: order.couponCode || "",
        delivery: order.deliveryFee || 0,
        total: order.orderTotal,
        payment: order.paymentMethodName || order.paymentMethod?.name || "—",
        paid: order.isPaid ? "Yes" : "No",
        status: ORDER_STATUS_LABEL[order.status] || order.status,
      };
    });

    // Cancelled orders are listed but never counted into the money, so the
    // totals match what the shop actually took.
    const counted = rows.filter((row) => row.status !== "Cancelled");
    const totals = {
      label: `Total (${counted.length} not cancelled)`,
      values: {
        items: counted.reduce((sum, r) => sum + r.items, 0),
        subtotal: counted.reduce((sum, r) => sum + r.subtotal, 0),
        discount: counted.reduce((sum, r) => sum + r.discount, 0),
        delivery: counted.reduce((sum, r) => sum + r.delivery, 0),
        total: counted.reduce((sum, r) => sum + r.total, 0),
      },
    };

    const { body, headers } = await buildExport(
      {
        title: "Orders",
        subtitle: [
          `${rows.length} ${rows.length === 1 ? "order" : "orders"}`,
          status ? ORDER_STATUS_LABEL[status] || status : null,
          isPaid === true ? "paid" : isPaid === false ? "unpaid" : null,
          search ? `matching "${search}"` : null,
          range.label,
          formatDate(new Date()),
        ]
          .filter(Boolean)
          .join(" · "),
        columns: COLUMNS,
        rows,
        totals,
      },
      format,
      "orders",
      range.fileSuffix
    );

    return new NextResponse(body, { headers });
  } catch (error) {
    console.error("[GET /api/admin/orders/export]", error);
    return NextResponse.json(
      { error: error.message || "Could not build the export" },
      { status: 500 }
    );
  }
}
