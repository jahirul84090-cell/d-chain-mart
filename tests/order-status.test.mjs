import test from "node:test";
import assert from "node:assert/strict";
import {
  buildOrderItem,
  canTransition,
  orderShipping,
  quantitiesByProduct,
  transitionError,
} from "../src/lib/order-status.js";

test("order status transitions", () => {
  assert.equal(canTransition("PENDING", "PROCESSING"), true);
  assert.equal(canTransition("PENDING", "PENDING"), true);
  assert.equal(canTransition("DELIVERED", "PENDING"), false);
  assert.equal(canTransition("CANCELLED", "SHIPPED"), false);
  assert.equal(transitionError("PENDING", "CANCELLED"), null);
  assert.match(transitionError("DELIVERED", "SHIPPED"), /cannot be changed/);
});

test("stock is counted per product across variants", () => {
  const map = quantitiesByProduct([
    { productId: "a", quantity: 1 },
    { productId: "a", quantity: 2 },
    { productId: "b", quantity: 5 },
  ]);
  assert.equal(map.get("a"), 3);
  assert.equal(map.get("b"), 5);
});

test("order line records cost and profit only when a cost is known", () => {
  const withCost = buildOrderItem({ product: { id: "p", name: "Phone", buyingPrice: 800 }, quantity: 2, price: 1000 });
  assert.equal(withCost.totalRevenue, 2000);
  assert.equal(withCost.totalCost, 1600);
  assert.equal(withCost.totalProfit, 400);
  const noCost = buildOrderItem({ product: { id: "p", name: "Phone" }, quantity: 1, price: 1000 });
  assert.equal(noCost.totalProfit, 0);
});

test("delivery details prefer the frozen copy", () => {
  const order = { shippingSnapshot: { name: "A", city: "Dhaka" }, shippingAddress: { city: "Khulna" } };
  assert.equal(orderShipping(order).city, "Dhaka");
  assert.equal(orderShipping({ shippingAddress: { city: "Khulna", phoneNumber: "017" }, user: { name: "B" } }).name, "B");
});
