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
  if (!Number.isFinite(rate) || rate < 0) {
    throw new Error("interestRatePct cannot be negative");
  }

  const interestAmount = price * (rate / 100);
  const totalPayable = price + interestAmount;
  const remainingPayable = totalPayable - dp;
  const monthlyEmi = remainingPayable / months;

  return {
    interestAmount: f2(interestAmount),
    totalPayable: f2(totalPayable),
    remainingPayable: f2(remainingPayable),
    monthlyEmi: f2(monthlyEmi),
  };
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
 * Rules actually enforced:
 *  1. Must be greater than zero — a fully financed purchase is not accepted
 *  2. Cannot equal or exceed the product price
 *
 * Note what is *not* enforced: LoanSetting.minDownPaymentPct is never consulted,
 * here or anywhere else, so a configured minimum percentage has no effect. The
 * only floor is "greater than zero".
 */
export function validateDownPayment(downPayment, productPrice) {
  const dp = Number(downPayment);
  const pp = Number(productPrice);

  if (!pp || pp <= 0) {
    return "Invalid product price.";
  }

  if (!dp || dp <= 0) {
    return "Down payment must be a positive number.";
  }

  if (dp >= pp) {
    return `Down payment (৳${dp}) cannot equal or exceed the product price (৳${pp}).`;
  }

  return null;
}

// ─── Date Helpers ─────────────────────────────────────────────────────────────

/**
 * Adds whole months, clamping to the end of the target month.
 *
 * `setMonth` alone overflows: 31 January plus one month is 31 February, which
 * JavaScript silently rolls forward to 3 March. Building an instalment schedule
 * that way produced due dates that skipped a month and then drifted — a loan
 * starting 31 January fell due on 3 Mar, 31 Mar, 1 May, 31 May. Due dates drive
 * late fees, so the schedule has to land on the day the customer was told.
 *
 * 31 Jan + 1 month is now 28 Feb (29 in a leap year), and + 2 months is 31 Mar:
 * the day-of-month is preserved wherever the target month has it.
 */
export function addMonths(date, months) {
  const d = new Date(date);
  const targetDay = d.getDate();

  // Move to the first before shifting, so the shift itself cannot overflow.
  d.setDate(1);
  d.setMonth(d.getMonth() + Number(months));

  // Day 0 of the following month is the last day of this one.
  const lastDayOfTargetMonth = new Date(
    d.getFullYear(),
    d.getMonth() + 1,
    0
  ).getDate();

  d.setDate(Math.min(targetDay, lastDayOfTargetMonth));
  return d;
}

/**
 * The date an instalment becomes overdue.
 *
 * The grace period is part of the deal: it is configured in LoanSetting, copied
 * onto every loan at application time, adjustable per loan by an admin, and
 * shown to the customer on the apply page. It was then used in no comparison
 * anywhere — both overdue routines tested `dueDate < today` — so a customer
 * promised three days' grace was charged the late fee the day after the due
 * date.
 *
 * @param {Date|string} dueDate
 * @param {number} gracePeriodDays
 * @returns {Date} Midnight on the first day the instalment counts as late.
 */
export function overdueFrom(dueDate, gracePeriodDays) {
  const cutoff = new Date(dueDate);
  const grace = Number(gracePeriodDays);

  cutoff.setDate(cutoff.getDate() + (Number.isFinite(grace) ? grace : 0));
  cutoff.setHours(0, 0, 0, 0);

  // Overdue starts the day *after* the grace period ends.
  cutoff.setDate(cutoff.getDate() + 1);
  return cutoff;
}

/**
 * Instalments that are late as of `asOf`, with the late fee to apply.
 *
 * Shared by the admin and customer loan-detail routes, which each carried their
 * own copy of this rule.
 *
 * @param {object} loan Loan with `installments`, `lateFee` and `gracePeriodDays`.
 * @param {Date} [asOf]
 * @returns {Array<{id: string, lateFee: number, remainingAmount: number}>}
 */
export function findOverdueInstallments(loan, asOf = new Date()) {
  const today = new Date(asOf);
  today.setHours(0, 0, 0, 0);

  return (loan.installments || [])
    .filter(
      (installment) =>
        ["UNPAID", "PARTIAL"].includes(installment.status) &&
        today >= overdueFrom(installment.dueDate, loan.gracePeriodDays)
    )
    .map((installment) => {
      // A fee already recorded on the instalment wins, so this stays idempotent
      // and never stacks a second charge on a later read.
      const lateFee =
        Number(installment.lateFee) > 0
          ? Number(installment.lateFee)
          : Number(loan.lateFee) || 0;

      return {
        id: installment.id,
        lateFee,
        remainingAmount: f2(
          Math.max(
            0,
            Number(installment.amount) +
              lateFee -
              Number(installment.paidAmount)
          )
        ),
      };
    });
}

/**
 * Splits an amount into `count` instalments that sum exactly to it.
 *
 * Every row used to be `monthlyEmi`, which is the total divided by the tenure
 * and rounded — so a 2,500 loan over three months produced three instalments of
 * 833.33 totalling 2,499.99, and the customer was billed a paisa less than the
 * agreed `totalPayable`. The remainder now lands on the final instalment, the
 * way a lender's schedule works.
 */
export function splitIntoInstallments(total, count) {
  const amount = f2(total);
  const n = Number(count);

  if (!n || n <= 0) return [];

  const base = f2(Math.floor((amount / n) * 100) / 100);
  const rows = Array.from({ length: n }, () => base);

  rows[n - 1] = f2(amount - base * (n - 1));
  return rows;
}

// ─── Float Helpers ────────────────────────────────────────────────────────────

export const f2 = (n) => Number(Number(n || 0).toFixed(2));

export const isZero = (n) => Math.abs(Number(n || 0)) < 0.005;
// ─── Loan Settings Defaults ───────────────────────────────────────────────────

/**
 * The values served when no LoanSetting row exists.
 *
 * Which is always, at present: both settings endpoints are GET-only, there is
 * no write endpoint and no admin screen, so the table cannot be populated
 * through the application and these fallbacks are what every caller receives.
 *
 * They were previously duplicated in the two endpoints and had drifted apart —
 * the admin route answered minDownPaymentPct 30 / defaultTenure 12 while the
 * customer route answered 0 / 3, so the dashboard and the apply page described
 * different products. Worse, 12 is not in ALLOWED_TENURES ([3, 6]) in
 * app/api/loans/apply/route.js, so the admin default advertised a term the
 * application endpoint rejects.
 *
 * Only three of these are consumed by anything today:
 *   firstEmiDelayDays — copied onto the loan and used to set the first due date
 *   gracePeriodDays   — used by findOverdueInstallments
 *   lateFee           — charged when an instalment passes its grace period
 *
 * minDownPaymentPct, defaultInterest and defaultTenure are read by no
 * calculation anywhere. Interest is fixed per plan by PLAN_INTEREST_MAP in the
 * apply route, and the minimum down payment is not enforced at all.
 */
export const LOAN_SETTING_DEFAULTS = {
  minDownPaymentPct: 0,
  defaultInterest: 10,
  // Kept inside ALLOWED_TENURES so the advertised default is actually accepted.
  defaultTenure: 3,
  firstEmiDelayDays: 30,
  gracePeriodDays: 3,
  lateFee: 100,
  isActive: true,
};
