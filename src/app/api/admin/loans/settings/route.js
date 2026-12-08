import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireStaff } from "@/lib/authCheck";
import {
  DEFAULT_LOAN_SETTINGS,
  getActiveLoanSettings,
  normalizePlanRates,
} from "@/lib/loan-plans";
import { cleanText } from "@/lib/sanitize";

// Admin: GET — the active loan settings plus plan rates (defaults if none saved).
export async function GET() {
  const { response } = await requireStaff();
  if (response) return response;
  try {
    const settings = await getActiveLoanSettings(prisma);
    return NextResponse.json({ settings, planRates: settings.planRates });
  } catch (err) {
    console.error("[GET loan settings]", err);
    return NextResponse.json({ error: "Internal server error." }, { status: 500 });
  }
}

const numberIn = (value, min, max, { integer = false } = {}) => {
  const n = Number(value);
  if (!Number.isFinite(n) || n < min || n > max) return null;
  if (integer && !Number.isInteger(n)) return null;
  return n;
};

/**
 * Admin: PUT — save loan settings. Only the fields that are sent change.
 * New settings apply to new applications; existing loans keep the terms
 * they were created with.
 *
 * Body: { planRates?: {"3":10,"6":20}, minDownPaymentPct?, firstEmiDelayDays?,
 *         gracePeriodDays?, lateFee?, downPaymentWindowHours?, paymentInstructions? }
 */
export async function PUT(request) {
  const { response } = await requireStaff();
  if (response) return response;

  try {
    const body = await request.json().catch(() => ({}));
    const data = {};

    const fields = [
      ["minDownPaymentPct", 0, 90, {}, "Minimum down payment must be between 0 and 90%."],
      ["firstEmiDelayDays", 1, 90, { integer: true }, "First installment delay must be 1–90 days."],
      ["gracePeriodDays", 0, 60, { integer: true }, "Grace period must be 0–60 days."],
      ["lateFee", 0, 100000, {}, "Late fee must be 0 or more."],
      ["downPaymentWindowHours", 1, 720, { integer: true }, "Down payment window must be 1–720 hours."],
    ];
    for (const [key, min, max, options, message] of fields) {
      if (body[key] === undefined) continue;
      const value = numberIn(body[key], min, max, options);
      if (value === null) return NextResponse.json({ error: message }, { status: 400 });
      data[key] = value;
    }

    if (body.planRates !== undefined) {
      const planRates = normalizePlanRates(body.planRates);
      if (!planRates) {
        return NextResponse.json(
          { error: "Add at least one plan, e.g. 3 months at 10%." },
          { status: 400 }
        );
      }
      if (Object.keys(planRates).length > 12) {
        return NextResponse.json({ error: "Up to 12 plans are allowed." }, { status: 400 });
      }
      data.planRates = planRates;
      // Kept in step for older screens that read these two fields.
      const firstTenure = Number(Object.keys(planRates)[0]);
      data.defaultTenure = firstTenure;
      data.defaultInterest = planRates[firstTenure];
    }

    if (body.paymentInstructions !== undefined) {
      data.paymentInstructions = cleanText(body.paymentInstructions, 2000) || null;
    }

    if (!Object.keys(data).length) {
      return NextResponse.json({ error: "Nothing to update." }, { status: 400 });
    }

    const existing = await prisma.loanSetting.findFirst({
      where: { isActive: true },
      orderBy: { createdAt: "desc" },
      select: { id: true },
    });

    if (existing) {
      await prisma.loanSetting.update({ where: { id: existing.id }, data });
    } else {
      const { planRates: _ignored, paymentInstructions: _alsoIgnored, ...defaults } = DEFAULT_LOAN_SETTINGS;
      await prisma.loanSetting.create({ data: { ...defaults, ...data, isActive: true } });
    }

    const settings = await getActiveLoanSettings(prisma);
    return NextResponse.json({ settings, planRates: settings.planRates });
  } catch (err) {
    console.error("[PUT loan settings]", err);
    return NextResponse.json({ error: "Internal server error." }, { status: 500 });
  }
}
