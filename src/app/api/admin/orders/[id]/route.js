import { randomUUID } from "crypto";

import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAuthenticatedUser } from "@/lib/authCheck";
import { getCurrentUser } from "@/lib/user";
import {
  ORDER_STATUSES,
  orderHoldsStock,
  rejectInvalidStatusTransition,
  restoreStockForOrder,
} from "@/lib/ordershelper/orderhelper";

const ADMIN_ROLES = ["ADMIN", "SUPER_ADMIN"];

export async function GET(request, { params }) {
  try {
    const { id } = await params;
    if (!id) {
      return NextResponse.json({ error: "Missing orderId" }, { status: 400 });
    }

    const currentUser = await getCurrentUser();
    if (!currentUser) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const order = await prisma.order.findUnique({
      where: { id: id },
      include: {
        user: { select: { id: true, email: true, name: true } },
        shippingAddress: true,
        paymentMethod: {
          select: {
            id: true,
            name: true,
            accountNumber: true,
            instructions: true,
          },
        },
        items: {
          include: {
            product: {
              select: {
                id: true,
                name: true,
                price: true,
              },
            },
          },
        },
        // `invoiceNumber` is projected because the details page displays it.
        // Only `id` was selected here while the PATCH below returns the whole
        // invoice row, so the number appeared the moment an invoice was
        // generated and then vanished on the next page load.
        invoice: { select: { id: true, invoiceNumber: true, createdAt: true } },
      },
    });
    if (!order) {
      return NextResponse.json({ error: "Order not found" }, { status: 404 });
    }

    // This endpoint backs the customer order-confirmation page as well as the
    // admin dashboard, so a customer may read their own order and nothing else.
    if (
      !ADMIN_ROLES.includes(currentUser.role) &&
      order.userId !== currentUser.id
    ) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    return NextResponse.json({ order }, { status: 200 });
  } catch (error) {
    console.error("Error fetching order:", error);
    return NextResponse.json(
      { error: "Failed to fetch order: " + error.message },
      { status: 500 }
    );
  }
}

/**
 * Builds the row for a new invoice.
 *
 * The id is chosen here rather than left to the database default so the record
 * can store the URL it is actually served from. Invoices are rendered on
 * demand by GET /api/admin/invoices/[invoiceId]/pdf; the previous value
 * pointed at a placeholder storage bucket that never existed.
 */
function buildInvoiceRecord(order) {
  const id = randomUUID();

  return {
    id,
    invoiceNumber: `INV-${order.id.slice(0, 8)}-${Date.now()}`,
    invoiceUrl: `/api/admin/invoices/${id}/pdf`,
  };
}

export async function PATCH(request, { params }) {
  try {
       const authCheck = await requireAuthenticatedUser(request);
  
    if (authCheck) return authCheck;
    const { id: orderId } = await params;
    const { status, isPaid, generateInvoice } = await request.json();

    if (!orderId || (!status && isPaid === undefined && !generateInvoice)) {
      return NextResponse.json(
        { error: "Missing orderId or updates" },
        { status: 400 }
      );
    }

    const orderToUpdate = await prisma.order.findUnique({
      where: { id: orderId },
      include: { invoice: true, items: true },
    });

    if (!orderToUpdate) {
      return NextResponse.json({ error: "Order not found" }, { status: 404 });
    }

    if (status && !ORDER_STATUSES.includes(status)) {
      return NextResponse.json({ error: "Invalid status" }, { status: 400 });
    }

    const transitionError = rejectInvalidStatusTransition(
      orderToUpdate.status,
      status
    );
    if (transitionError) {
      return NextResponse.json({ error: transitionError }, { status: 409 });
    }

    if (generateInvoice && !orderToUpdate.isInvoiceGenerated) {
      if (orderToUpdate.status !== "PENDING") {
        return NextResponse.json(
          { error: "Invoice can only be generated for PENDING orders." },
          { status: 400 }
        );
      }
    }

    let updatedOrder;

    await prisma.$transaction(
      async (tx) => {
        const updateData = {};

        if (status) {
          updateData.status = status;
        }

        if (isPaid !== undefined) {
          updateData.isPaid = isPaid;
        }

        // Stock is decremented once, when the order is created in
        // POST /api/admin/orders. Generating the invoice must NOT decrement
        // it again — doing so double-counted every invoiced order.
        if (generateInvoice && !orderToUpdate.isInvoiceGenerated) {
          // Created inside the transaction: if this fails, the order must not
          // be left flagged as invoiced with no invoice row to show for it.
          await tx.invoice.create({
            data: {
              ...buildInvoiceRecord(orderToUpdate),
              order: { connect: { id: orderId } },
            },
          });

          updateData.isInvoiceGenerated = true;
          updateData.status = "PROCESSING";
        }

        // Cancelling returns the items to stock, but only while they are
        // still on the shelf — see orderHoldsStock. This also makes a repeated
        // cancel a no-op rather than a second restock.
        if (
          updateData.status === "CANCELLED" &&
          orderHoldsStock(orderToUpdate.status)
        ) {
          await restoreStockForOrder(tx, orderToUpdate.items);
        }

        updatedOrder = await tx.order.update({
          where: { id: orderId },
          data: updateData,
          include: {
            user: { select: { id: true, email: true, name: true } },
            shippingAddress: true,
            paymentMethod: true,
            items: {
              include: { product: { select: { id: true, name: true } } },
            },
            invoice: true,
          },
        });
      },
      { timeout: 10000 }
    );

    // `updatedOrder.invoice` is the real row — it is created inside the
    // transaction above, so it carries the invoice id. The response used to
    // splice in a partial object with no id, which is why the client's
    // "email the invoice to the customer" step silently never fired.
    return NextResponse.json({ order: updatedOrder }, { status: 200 });
  } catch (error) {
    console.error("Error updating order:", error);
    return NextResponse.json(
      { error: error.message || "Failed to update order." },
      { status: 500 }
    );
  }
}
