const { prisma } = require("../prisma");

export async function getInvoiceWithOrderDetails(invoiceId) {
  try {
    return prisma.invoice.findUnique({
      where: { id: invoiceId },
      include: {
        order: {
          include: {
            // Never widen this to `user: true` — that pulls the bcrypt hash,
            // otpCode and googleId into every invoice and PDF payload.
            user: { select: { id: true, name: true, email: true } },
            shippingAddress: true,
            // The PDF describes each line from `OrderItem.productSnapshot`, so
            // the live product row is only a fallback for the name. `product:
            // true` pulled every column — buyingPrice included — through the
            // invoice and email path for no reason, which is the same mistake
            // the note above guards against for `user`.
            items: {
              include: { product: { select: { id: true, name: true } } },
            },
          },
        },
      },
    });
  } catch (error) {
    console.error("Error fetching invoice details:", error);
    return null;
  }
}

/**
 * Returns an order's items to stock.
 *
 * Stock is decremented exactly once, at order creation. This is the only
 * path that puts it back, used when an order is cancelled or deleted.
 * Callers must guard on the previous status so it cannot run twice.
 *
 * @param tx     an active Prisma transaction client
 * @param items  order items with { productId, quantity }
 */
export async function restoreStockForOrder(tx, items) {
  await Promise.all(
    (items || []).map((item) =>
      tx.product.update({
        where: { id: item.productId },
        data: {
          stockAmount: { increment: item.quantity },
          totalSales: { decrement: item.quantity },
        },
      })
    )
  );
}

// Stock is committed at order creation, but it physically leaves the
// warehouse when the order ships. Only an order still being prepared is
// holding stock that can be handed back — restocking a SHIPPED or DELIVERED
// order would invent inventory that is not on the shelf, and a CANCELLED one
// was already restocked when it was cancelled.
const STOCK_HOLDING_STATUSES = ["PENDING", "PROCESSING"];

/** True when the order's items are still on the shelf. */
export function orderHoldsStock(status) {
  return STOCK_HOLDING_STATUSES.includes(status);
}

export const ORDER_STATUSES = [
  "PENDING",
  "PROCESSING",
  "SHIPPED",
  "DELIVERED",
  "CANCELLED",
];

// CANCELLED and DELIVERED are terminal. This is a correctness rule, not just
// workflow hygiene: cancelling returns the items to stock, so re-opening a
// cancelled order would leave that stock credited AND the order live, which
// oversells. Everything else stays freely adjustable so staff can correct a
// mis-click without an admin having to touch the database.
const TERMINAL_STATUSES = ["DELIVERED", "CANCELLED"];

/**
 * Returns null when the transition is allowed, or a reason string when it
 * is not.
 */
export function rejectInvalidStatusTransition(from, to) {
  if (!to || from === to) return null;

  if (!ORDER_STATUSES.includes(to)) {
    return `Invalid status: ${to}.`;
  }

  if (TERMINAL_STATUSES.includes(from)) {
    return `An order that is ${from} cannot be moved to ${to}.`;
  }

  return null;
}
