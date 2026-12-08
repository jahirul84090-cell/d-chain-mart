/**
 * File: lib/loan-utils.js
 *
 * Shared business logic for the entire loan system.
 * Imported by all loan API routes — single source of truth.
 */

// ─── EMI Calculator: Flat Interest On Full Product Price ──────────────────────

/**
 * Your business rule:
 * Interest is calculated on the FULL product price.
 * Down payment only reduces remaining payable, not interest.
 *
 * Example:
 * Product price = 4000
 * Interest = 10% = 400
 * Total payable = 4400
 * Down payment = 2000
 * Remaining = 2400
 * 3-month EMI = 800
 */
export function calcFlatProductPriceEmi(
  productPrice,
  downPayment,
  interestRatePct,
  tenureMonths
) {
  const price = Number(productPrice);
  const dp = Number(downPayment);
  const rate = Number(interestRatePct);
  const months = Number(tenureMonths);

  if (!price || price <= 0) throw new Error("productPrice must be > 0");
  if (dp < 0) throw new Error("downPayment cannot be negative");
  if (dp >= price) throw new Error("downPayment must be less than productPrice");
  if (!months || months <= 0) throw new Error("tenureMonths must be > 0");

  if (!Number.isFinite(rate) || rate < 0) throw new Error("interestRate cannot be negative");

  const interestAmount = f2(price * (rate / 100));
  const totalPayable = f2(price + interestAmount);
  const remainingPayable = f2(totalPayable - dp);
  const schedule = splitIntoInstallments(remainingPayable, months);

  return {
    interestAmount,
    totalPayable,
    remainingPayable,
    // The regular monthly amount; the final installment may differ by a few
    // paisa so the schedule adds up exactly (see splitIntoInstallments).
    monthlyEmi: schedule[0],
    schedule,
  };
}

/**
 * Splits an amount into equal installments that add up to it exactly.
 * Each installment is rounded down to 2 decimals and the last one takes the
 * remainder, e.g. 1000 over 3 months → 333.33, 333.33, 333.34.
 */
export function splitIntoInstallments(total, months) {
  const count = Number(months);
  const cents = Math.round(Number(total) * 100);
  if (!Number.isInteger(count) || count <= 0) throw new Error("months must be a positive whole number");
  if (!Number.isFinite(cents) || cents <= 0) throw new Error("total must be > 0");

  const base = Math.floor(cents / count);
  const amounts = Array.from({ length: count }, () => base / 100);
  amounts[count - 1] = (cents - base * (count - 1)) / 100;
  return amounts;
}

// ─── Old EMI Calculator: Reducing Balance ─────────────────────────────────────
// Keep this if any old admin/report route still imports calcEmi.

export function calcEmi(loanAmount, annualRatePct, tenureMonths) {
  const principal = Number(loanAmount);
  const rate = Number(annualRatePct);
  const months = Number(tenureMonths);

  if (!principal || principal <= 0) throw new Error("loanAmount must be > 0");
  if (!months || months <= 0) throw new Error("tenureMonths must be > 0");

  const mr = rate / 100 / 12;

  if (mr === 0) return principal / months;

  return (
    (principal * mr * Math.pow(1 + mr, months)) /
    (Math.pow(1 + mr, months) - 1)
  );
}

// ─── Admin Guard ──────────────────────────────────────────────────────────────

export function isAdminUser(currentUser) {
  return (
    currentUser !== null &&
    ["ADMIN", "SUPER_ADMIN"].includes(currentUser?.role)
  );
}

// ─── Down Payment Validation ──────────────────────────────────────────────────

/**
 * Rules:
 *  1. Must be positive
 *  2. Cannot be >= product price
 *  3. No minimum percentage required
 */
export function validateDownPayment(downPayment, productPrice, minPct = 0) {
  const dp = Number(downPayment);
  const pp = Number(productPrice);

  if (!pp || pp <= 0) {
    return "Invalid product price.";
  }

  if (!dp || dp <= 0) {
    return "Down payment must be a positive number.";
  }

  const minimum = Math.max(1, Math.ceil((pp * Number(minPct || 0)) / 100));
  if (dp < minimum) {
    return `Minimum down payment is ${minPct}% of the price (৳${minimum.toLocaleString("en-BD")}).`;
  }

  if (dp >= pp) {
    return `Down payment (৳${dp}) cannot equal or exceed the product price (৳${pp}).`;
  }

  return null;
}

// ─── Date Helpers ─────────────────────────────────────────────────────────────

// Adds calendar months and keeps the day of the month where possible:
// 31 Jan + 1 month is 28/29 Feb, not 3 Mar.
export function addMonths(date, months) {
  const d = new Date(date);
  const day = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + Number(months));
  const lastDay = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(day, lastDay));
  return d;
}

export function startOfDay(date = new Date()) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
}

/**
 * An installment is overdue once its due date plus the grace period has
 * fully passed. Due today (or still inside the grace days) is not overdue.
 */
export function isPastGrace(dueDate, gracePeriodDays = 0, now = new Date()) {
  const deadline = startOfDay(dueDate);
  deadline.setDate(deadline.getDate() + Math.max(0, Number(gracePeriodDays) || 0));
  return deadline < startOfDay(now);
}

// What is still owed on one installment, late fee included.
export function installmentDue(installment) {
  return f2(
    Math.max(
      0,
      Number(installment.amount) + Number(installment.lateFee || 0) - Number(installment.paidAmount || 0)
    )
  );
}

export const SETTLED_INSTALLMENT_STATUSES = ["PAID", "WAIVED"];

// ─── Float Helpers ────────────────────────────────────────────────────────────

export const f2 = (n) => Number(Number(n || 0).toFixed(2));

export const isZero = (n) => Math.abs(Number(n || 0)) < 0.005;
/**
 * Money actually received on a loan: successful payments minus refunds.
 * Each payment needs { amount, status, paymentType }.
 */
export function collectedTotal(payments = []) {
  return f2(
    payments
      .filter((payment) => (payment.status ?? "SUCCESS") === "SUCCESS")
      .reduce(
        (sum, payment) =>
          sum + (payment.paymentType === "REFUND" ? -1 : 1) * Number(payment.amount || 0),
        0
      )
  );
}
