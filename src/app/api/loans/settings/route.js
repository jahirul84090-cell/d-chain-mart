import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getActiveLoanSettings } from "@/lib/loan-plans";

// GET — the loan terms a customer needs to see before applying.
export async function GET() {
  try {
    const s = await getActiveLoanSettings(prisma);
    const settings = {
      minDownPaymentPct: s.minDownPaymentPct,
      firstEmiDelayDays: s.firstEmiDelayDays,
      gracePeriodDays: s.gracePeriodDays,
      lateFee: s.lateFee,
      downPaymentWindowHours: s.downPaymentWindowHours,
      paymentInstructions: s.paymentInstructions,
    };
    return NextResponse.json({ settings, planRates: s.planRates });
  } catch (err) {
    console.error("[GET loan settings]", err);
    return NextResponse.json({ error: "Internal server error." }, { status: 500 });
  }
}
