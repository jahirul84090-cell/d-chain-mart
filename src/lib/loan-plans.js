// Single source of truth for EMI plans and loan settings defaults,
// shared by the application page, the loan APIs and the loan lists.

// Flat interest (% of the product price) charged for each plan length.
// These are the defaults; staff can change them in the loan settings, which
// are stored in the LoanSetting table (planRates).
export const LOAN_PLAN_RATES = { 3: 10, 6: 20 };
export const LOAN_TENURES = Object.keys(LOAN_PLAN_RATES).map(Number);

// Used when no active LoanSetting row exists.
export const DEFAULT_LOAN_SETTINGS = {
  minDownPaymentPct: 0,
  defaultInterest: LOAN_PLAN_RATES[3],
  defaultTenure: 3,
  firstEmiDelayDays: 30,
  gracePeriodDays: 3,
  lateFee: 100,
  downPaymentWindowHours: 48,
  paymentInstructions: null,
  isActive: true,
};

export const MAX_TENURE_MONTHS = 36;
export const MAX_INTEREST_PCT = 100;

/**
 * Cleans a { months: ratePct } map. Returns null when nothing valid is left,
 * so callers can fall back to the defaults.
 */
export function normalizePlanRates(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const rates = {};
  for (const [key, value] of Object.entries(input)) {
    const months = Number(key);
    const rate = Number(value);
    if (!Number.isInteger(months) || months < 1 || months > MAX_TENURE_MONTHS) continue;
    if (!Number.isFinite(rate) || rate < 0 || rate > MAX_INTEREST_PCT) continue;
    rates[months] = Math.round(rate * 100) / 100;
  }
  return Object.keys(rates).length ? rates : null;
}

// Active settings merged over the defaults, always with usable planRates.
export async function getActiveLoanSettings(prisma) {
  const setting = await prisma.loanSetting.findFirst({
    where: { isActive: true },
    orderBy: { createdAt: "desc" },
  });
  const merged = { ...DEFAULT_LOAN_SETTINGS, ...(setting || {}) };
  merged.planRates = normalizePlanRates(setting?.planRates) || { ...LOAN_PLAN_RATES };
  return merged;
}

// Smallest down payment allowed for a price (at least ৳1).
export function minimumDownPayment(price, minPct) {
  return Math.max(1, Math.ceil((Number(price) * Number(minPct || 0)) / 100));
}

export const planLabel = (months, rate) =>
  `${months}-month plan · ${rate}% flat`;

// Loan statuses where money has actually been lent.
export const DISBURSED_STATUSES = ["APPROVED", "DOWN_PAYMENT_PENDING", "ACTIVE", "COMPLETED"];
// Statuses that count as an open application for one customer.
export const OPEN_LOAN_STATUSES = ["PENDING", "REVIEWING", "APPROVED", "DOWN_PAYMENT_PENDING", "ACTIVE"];
// A customer may have this many open applications at the same time.
export const MAX_OPEN_LOANS_PER_USER = 2;
