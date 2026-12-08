import { revalidateTag } from "next/cache";
import { NextResponse } from "next/server";

import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/user";
import { cleanText } from "@/lib/sanitize";
import { limitRequest } from "@/lib/rate-limit";
import { orderNumber } from "@/lib/format";
import { restockOrder } from "@/lib/order-status";
import { releaseCoupon } from "@/lib/coupon";
import { notifyOrderStatus } from "@/lib/order-update";

// POST /api/orders/{id}/cancel — a customer cancels their own order.
// Only possible while the order is still pending and has not been marked
// paid; after that the store has started working on it and must be contacted.
export async function POST(request, { params }) {
  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const limited = limitRequest(request, "cancel-order", {
      key: user.id,
      limit: 10,
      windowMs: 60 * 60 * 1000,
    });
    if (limited) return limited;

    const { id } = await params;
    const body = await request.json().catch(() => ({}));
    const reason = cleanText(body?.reason, 250);

    const order = await prisma.order.findFirst({
      where: { id, userId: user.id },
      include: { items: true },
    });
    if (!order) return NextResponse.json({ error: "Order not found" }, { status: 404 });

    if (order.status !== "PENDING" || order.isPaid) {
      return NextResponse.json(
        {
          error:
            order.status === "CANCELLED"
              ? "This order is already cancelled."
              : "This order is already being processed. Please contact us to cancel it.",
        },
        { status: 409 }
      );
    }

    const cancelled = await prisma.$transaction(async (tx) => {
      // Conditional update: if staff confirmed the order a moment ago, the
      // cancel does not go through and stock is not returned twice.
      const claimed = await tx.order.updateMany({
        where: { id, userId: user.id, status: "PENDING", isPaid: false },
        data: {
          status: "CANCELLED",
          cancelledAt: new Date(),
          cancelReason: reason ? `Customer: ${reason}` : "Cancelled by the customer",
        },
      });
      if (claimed.count === 0) return null;

      await restockOrder(tx, order.items, `Order ${orderNumber(id)} cancelled by customer`);
      // The goods go back on the shelf, so the coupon goes back to the
      // customer too: a cancelled order must not use up a one-per-person code.
      await releaseCoupon(tx, id);
      return tx.order.findUnique({
        where: { id },
        include: { user: { select: { id: true, email: true, name: true } }, shippingAddress: true },
      });
    });

    if (!cancelled) {
      return NextResponse.json(
        { error: "This order is already being processed. Please contact us to cancel it." },
        { status: 409 }
      );
    }

    revalidateTag("products");
    notifyOrderStatus(cancelled);

    return NextResponse.json({ order: { id: cancelled.id, status: cancelled.status } }, { status: 200 });
  } catch (error) {
    console.error("Failed to cancel order:", error);
    return NextResponse.json({ error: "Failed to cancel order" }, { status: 500 });
  }
}
