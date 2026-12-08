/**
 * File: app/api/loans/settings/route.js
 */

import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { LOAN_SETTING_DEFAULTS } from "@/lib/loan-utils";

// Shared with the admin endpoint so the two cannot describe different terms.
const DEFAULTS = LOAN_SETTING_DEFAULTS;

export async function GET() {
  try {
    const setting = await prisma.loanSetting.findFirst({
      where: { isActive: true },
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json({
      settings: setting
        ? {
            ...DEFAULTS,
            ...setting,
          }
        : DEFAULTS,
    });
  } catch (err) {
    console.error("[GET /api/loans/settings]", err);

    return NextResponse.json(
      { error: "Internal server error." },
      { status: 500 }
    );
  }
}