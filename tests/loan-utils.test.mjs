import test from "node:test";
import assert from "node:assert/strict";
import {
  addMonths,
  calcFlatProductPriceEmi,
  collectedTotal,
  installmentDue,
  isPastGrace,
  splitIntoInstallments,
} from "../src/lib/loan-utils.js";

const sum = (list) => Math.round(list.reduce((a, b) => a + b, 0) * 100) / 100;

test("installments always add up to exactly what is owed", () => {
  for (const [total, months] of [[1000, 3], [100, 3], [49999.99, 6], [1, 3], [12345.67, 12]]) {
    const parts = splitIntoInstallments(total, months);
    assert.equal(parts.length, months);
    assert.equal(sum(parts), total);
    assert.ok(parts.every((p) => p >= 0));
  }
  assert.deepEqual(splitIntoInstallments(1000, 3), [333.33, 333.33, 333.34]);
});

test("flat-rate plan: interest on the product price", () => {
  const plan = calcFlatProductPriceEmi(40000, 10000, 10, 3);
  assert.equal(plan.interestAmount, 4000);
  assert.equal(plan.totalPayable, 44000);
  assert.equal(plan.remainingPayable, 34000);
  assert.equal(sum(plan.schedule), 34000);
  assert.equal(plan.monthlyEmi, plan.schedule[0]);
});

test("month arithmetic keeps the day and clamps at month end", () => {
  assert.equal(addMonths(new Date(2026, 0, 31), 1).getDate(), 28);
  assert.equal(addMonths(new Date(2026, 0, 15), 2).getMonth(), 2);
  assert.equal(addMonths(new Date(2026, 10, 30), 3).getFullYear(), 2027);
});

test("overdue only after the due date plus grace days has passed", () => {
  const now = new Date(2026, 5, 10, 15, 0);
  assert.equal(isPastGrace(new Date(2026, 5, 10), 0, now), false); // due today
  assert.equal(isPastGrace(new Date(2026, 5, 9), 0, now), true);
  assert.equal(isPastGrace(new Date(2026, 5, 7), 3, now), false); // last grace day
  assert.equal(isPastGrace(new Date(2026, 5, 6), 3, now), true);
});

test("amount due includes late fee and never goes negative", () => {
  assert.equal(installmentDue({ amount: 1000, lateFee: 100, paidAmount: 300 }), 800);
  assert.equal(installmentDue({ amount: 1000, lateFee: 0, paidAmount: 1200 }), 0);
});

test("collected total subtracts refunds and ignores failed payments", () => {
  assert.equal(
    collectedTotal([
      { amount: 500, status: "SUCCESS", paymentType: "DOWN_PAYMENT" },
      { amount: 300, status: "SUCCESS", paymentType: "INSTALLMENT" },
      { amount: 300, status: "SUCCESS", paymentType: "REFUND" },
      { amount: 999, status: "FAILED", paymentType: "INSTALLMENT" },
    ]),
    500
  );
});
