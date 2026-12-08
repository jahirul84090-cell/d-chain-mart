// Order status rules and the stock changes that go with them, shared by every
// order endpoint.
//
// Stock is taken at checkout. It is returned when an order is cancelled and
// taken again if a cancelled order is reopened. Invoicing never touches stock.
// Every movement is written to the stock ledger.

import { orderNumber } from "./format";

export const ORDER_STATUSES = ["PENDING", "PROCESSING", "SHIPPED", "DELIVERED", "CANCELLED"];

// Which status an order may move to from each status.
// DELIVERED is final: a delivered order that comes back is handled as a
// return (cancel is still allowed so its stock can be put back).
export const ORDER_TRANSITIONS = {
  PENDING: ["PROCESSING", "SHIPPED", "CANCELLED"],
  PROCESSING: ["PENDING", "SHIPPED", "DELIVERED", "CANCELLED"],
  SHIPPED: ["PROCESSING", "DELIVERED", "CANCELLED"],
  DELIVERED: ["CANCELLED"],
  CANCELLED: ["PENDING"],
};

export function canTransition(from, to) {
  if (!to || from === to) return true;
  return (ORDER_TRANSITIONS[from] || []).includes(to);
}

export function transitionError(from, to) {
  if (canTransition(from, to)) return null;
  const allowed = (ORDER_TRANSITIONS[from] || []).map((s) => s.toLowerCase()).join(", ");
  return `An order that is ${from.toLowerCase()} cannot be changed to ${to.toLowerCase()}. Allowed: ${allowed || "none"}.`;
}

export class StockConflictError extends Error {}

// Total quantity per product across all lines (sizes/colours) of an order.
export function quantitiesByProduct(items) {
  const map = new Map();
  for (const item of items) {
    map.set(item.productId, (map.get(item.productId) || 0) + item.quantity);
  }
  return map;
}

export async function restockOrder(tx, items, note = "Order cancelled") {
  for (const [productId, quantity] of quantitiesByProduct(items)) {
    await tx.product.update({
      where: { id: productId },
      data: {
        stockAmount: { increment: quantity },
        totalSales: { decrement: quantity },
      },
    });
    await tx.stockLedger.create({
      data: { productId, type: "RETURN", quantity, note },
    });
  }
}

export async function reserveOrderStock(tx, items, note = "Order placed") {
  for (const [productId, quantity] of quantitiesByProduct(items)) {
    const { count } = await tx.product.updateMany({
      where: { id: productId, stockAmount: { gte: quantity } },
      data: {
        stockAmount: { decrement: quantity },
        totalSales: { increment: quantity },
      },
    });
    if (count === 0) {
      throw new StockConflictError(
        "Not enough stock for this order. Update the product stock first."
      );
    }
    await tx.stockLedger.create({
      data: { productId, type: "SALE", quantity: -quantity, note },
    });
  }
}

/**
 * Applies the stock side effects of moving an order from one status to
 * another. Call inside a transaction before updating the order.
 */
export async function applyStatusStockChange(tx, order, nextStatus) {
  if (!nextStatus || nextStatus === order.status) return;
  const wasCancelled = order.status === "CANCELLED";
  const willBeCancelled = nextStatus === "CANCELLED";
  const ref = orderNumber(order.id);
  if (!wasCancelled && willBeCancelled) {
    await restockOrder(tx, order.items, `Order ${ref} cancelled`);
  }
  if (wasCancelled && !willBeCancelled) {
    await reserveOrderStock(tx, order.items, `Order ${ref} reopened`);
  }
}

// Money helpers: totals are rounded to 2 decimals so float sums stay exact.
export const money = (n) => Math.round((Number(n) || 0) * 100) / 100;

/**
 * Builds one order line with the sale and cost figures used by reports.
 * `product` must include buyingPrice (it is hidden from queries by default).
 */
export function buildOrderItem({ orderId, product, quantity, price, selectedSize, selectedColor }) {
  const sellingPrice = money(price);
  const buyingPrice = money(product.buyingPrice || 0);
  const totalRevenue = money(sellingPrice * quantity);
  const totalCost = money(buyingPrice * quantity);
  return {
    ...(orderId ? { orderId } : {}),
    productId: product.id,
    quantity,
    pricePaid: sellingPrice,
    sellingPrice,
    buyingPrice,
    totalRevenue,
    totalCost,
    // Profit is only meaningful once a cost price has been entered.
    totalProfit: buyingPrice > 0 ? money(totalRevenue - totalCost) : 0,
    productSnapshot: {
      name: product.name,
      price: sellingPrice,
      selectedSize: selectedSize || null,
      selectedColor: selectedColor || null,
      image: product.mainImage || null,
      slug: product.slug || null,
      sku: product.sku || null,
    },
  };
}

// Delivery details frozen onto the order at checkout.
export function buildShippingSnapshot(address, user) {
  return {
    name: address.recipientName || user?.name || null,
    phone: address.phoneNumber || null,
    street: address.street || null,
    city: address.city || null,
    state: address.state || null,
    zipCode: address.zipCode || null,
    country: address.country || null,
  };
}

// The address to show for an order: the frozen copy when there is one,
// otherwise the linked address (orders placed before snapshots existed).
export function orderShipping(order) {
  const snap = order?.shippingSnapshot;
  if (snap && typeof snap === "object") return snap;
  const a = order?.shippingAddress;
  if (!a) return null;
  return {
    name: a.recipientName || order?.user?.name || null,
    phone: a.phoneNumber || null,
    street: a.street || null,
    city: a.city || null,
    state: a.state || null,
    zipCode: a.zipCode || null,
    country: a.country || null,
  };
}
