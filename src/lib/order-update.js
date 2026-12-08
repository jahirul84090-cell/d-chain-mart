import { NextResponse, after } from "next/server";

import { prisma } from "./prisma";
import { orderNumber } from "./format";
import { cleanText } from "./sanitize";
import { isEmiOrder } from "./emi-order";
import { applyStatusCouponChange } from "./coupon";
import { sendOrderEmail } from "./sendOrderEmail";
import {
  NOTIFY_STATUSES,
  createOrderStatusEmail,
} from "./template/createOrderStatusEmail";
import {
  ORDER_STATUSES,
  StockConflictError,
  applyStatusStockChange,
  transitionError,
} from "./order-status";

const orderInclude = {
  user: { select: { id: true, email: true, name: true } },
  shippingAddress: true,
  paymentMethod: true,
  items: {
    include: { product: { select: { id: true, name: true, mainImage: true, slug: true } } },
  },
  invoice: true,
};

// Tells the customer about a status change, after the response is sent.
export function notifyOrderStatus(order) {
  if (!NOTIFY_STATUSES.includes(order.status) || !order.user?.email) return;
  after(async () => {
    const mail = createOrderStatusEmail(order, order.user);
    if (mail) await sendOrderEmail({ email: order.user.email, ...mail });
  });
}

/**
 * Staff update of an order. Shared by PATCH /api/admin/orders and
 * PATCH /api/admin/orders/{id}.
 *
 * input: { status?, isPaid?, generateInvoice?, trackingNumber?, courierName?, cancelReason? }
 * Returns a NextResponse. `wrap` controls the body shape: { order } or the order itself.
 */
export async function updateOrderAsAdmin(orderId, input = {}, { wrap = false } = {}) {
  try {
    const { status, isPaid, generateInvoice } = input;
    const hasTracking = input.trackingNumber !== undefined || input.courierName !== undefined;

    if (!orderId || (!status && isPaid === undefined && !generateInvoice && !hasTracking)) {
      return NextResponse.json({ error: "Nothing to update." }, { status: 400 });
    }
    if (status && !ORDER_STATUSES.includes(status)) {
      return NextResponse.json({ error: "Invalid status" }, { status: 400 });
    }
    if (isPaid !== undefined && typeof isPaid !== "boolean") {
      return NextResponse.json({ error: "isPaid must be true or false" }, { status: 400 });
    }

    const order = await prisma.order.findUnique({
      where: { id: orderId },
      include: { invoice: true, items: true },
    });
    if (!order) {
      return NextResponse.json({ error: "Order not found" }, { status: 404 });
    }

    // An EMI order is paid through its loan. Its payment flag follows the
    // loan, and it cannot be cancelled here because the loan holds the stock
    // and the customer's payments.
    if (isEmiOrder(order)) {
      if (isPaid !== undefined && isPaid !== order.isPaid) {
        return NextResponse.json(
          { error: "This is an EMI order. It is marked paid automatically when the loan is completed." },
          { status: 409 }
        );
      }
      if (status === "CANCELLED") {
        return NextResponse.json(
          { error: "This is an EMI order. Manage it from the loan instead of cancelling the order." },
          { status: 409 }
        );
      }
    }

    const createInvoice = !!generateInvoice && !order.invoice;
    if (createInvoice && (status || order.status) === "CANCELLED") {
      return NextResponse.json(
        { error: "Cannot create an invoice for a cancelled order." },
        { status: 400 }
      );
    }

    // Creating an invoice confirms a pending order.
    let nextStatus = status;
    if (createInvoice && !status && order.status === "PENDING") nextStatus = "PROCESSING";

    const blocked = transitionError(order.status, nextStatus);
    if (blocked) {
      return NextResponse.json({ error: blocked }, { status: 409 });
    }

    const statusChanged = !!nextStatus && nextStatus !== order.status;
    const data = {
      ...(statusChanged ? { status: nextStatus } : {}),
      ...(isPaid !== undefined ? { isPaid } : {}),
      ...(createInvoice ? { isInvoiceGenerated: true } : {}),
      ...(input.trackingNumber !== undefined
        ? { trackingNumber: cleanText(input.trackingNumber, 80) || null }
        : {}),
      ...(input.courierName !== undefined
        ? { courierName: cleanText(input.courierName, 80) || null }
        : {}),
    };
    if (statusChanged && nextStatus === "CANCELLED") {
      data.cancelledAt = new Date();
      data.cancelReason = cleanText(input.cancelReason, 300) || "Cancelled by the store";
    }
    if (statusChanged && order.status === "CANCELLED") {
      data.cancelledAt = null;
      data.cancelReason = null;
    }

    const updatedOrder = await prisma.$transaction(
      async (tx) => {
        // Claim the change first: if another request already moved this order
        // to a different status, stop instead of moving stock twice.
        if (statusChanged) {
          const claimed = await tx.order.updateMany({
            where: { id: orderId, status: order.status },
            data: { status: nextStatus },
          });
          if (claimed.count === 0) {
            throw new StockConflictError(
              "This order was just changed by someone else. Refresh and try again."
            );
          }
          // Stock was taken at checkout; only cancelling/reopening changes it.
          await applyStatusStockChange(tx, order, nextStatus);
          // The coupon follows the same rule: released on cancel, taken
          // again if the order is reopened.
          await applyStatusCouponChange(tx, order, nextStatus);
        }

        if (createInvoice) {
          const invoice = await tx.invoice.create({
            data: {
              orderId: order.id,
              invoiceNumber: `INV-${orderNumber(order.id).replace("DCM-", "")}-${Date.now().toString().slice(-6)}`,
              invoiceUrl: "",
            },
          });
          await tx.invoice.update({
            where: { id: invoice.id },
            data: { invoiceUrl: `/api/admin/invoices/${invoice.id}/pdf` },
          });
        }

        return tx.order.update({
          where: { id: orderId },
          data,
          include: orderInclude,
        });
      },
      { timeout: 15000 }
    );

    if (statusChanged) notifyOrderStatus(updatedOrder);

    return NextResponse.json(wrap ? { order: updatedOrder } : updatedOrder, { status: 200 });
  } catch (error) {
    if (error instanceof StockConflictError) {
      return NextResponse.json({ error: error.message }, { status: 409 });
    }
    if (error?.code === "P2002") {
      return NextResponse.json(
        { error: "An invoice already exists for this order." },
        { status: 409 }
      );
    }
    console.error("Error updating order:", error);
    return NextResponse.json({ error: "Failed to update order." }, { status: 500 });
  }
}
