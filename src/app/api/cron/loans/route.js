/**
 * GET or POST /api/cron/loans
 *
 * Daily housekeeping for EMI loans. Call it once a day from a scheduler
 * (cron on the server, or any uptime/cron service) with the secret:
 *
 *   curl -fsS -H "Authorization: Bearer $CRON_SECRET" https://your-site/api/cron/loans
 *
 * It:
 *   1. marks installments overdue once their grace period has passed and
 *      applies the late fee,
 *   2. cancels approved loans whose down payment never arrived and returns
 *      their stock,
 *   3. emails a reminder for installments due in the next 3 days and for
 *      installments that just became overdue.
 *
 * The same checks also run when a loan page is opened, so the site stays
 * correct between runs; the job is what makes reminders and automatic
 * cancellation happen without anyone looking.
 */

import { timingSafeEqual } from "crypto";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { sendLoanEmail } from "@/lib/loan-email";
import { startOfDay } from "@/lib/loan-utils";
import { expireUnpaidApprovals, markOverdueInstallments } from "@/lib/loan-service";

export const dynamic = "force-dynamic";

const REMINDER_DAYS_AHEAD = 3;

function isAuthorized(request) {
  const secret = process.env.CRON_SECRET;
  // Without a configured secret the endpoint stays closed.
  if (!secret || secret.length < 16) return false;
  const header = request.headers.get("authorization") || "";
  const given = Buffer.from(header.startsWith("Bearer ") ? header.slice(7) : "");
  const expected = Buffer.from(secret);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

async function run(request) {
  if (!isAuthorized(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const today = startOfDay();
    const dayAfterWindow = new Date(today);
    dayAfterWindow.setDate(dayAfterWindow.getDate() + REMINDER_DAYS_AHEAD + 1);

    const markedOverdue = await markOverdueInstallments();
    const cancelled = await expireUnpaidApprovals();

    for (const loan of cancelled) {
      await sendLoanEmail({ type: "CANCELLED", loan });
    }

    const loanInclude = {
      include: {
        user: { select: { email: true, name: true } },
        product: { select: { name: true } },
      },
    };

    // One reminder per installment per stage. What has been sent is recorded
    // in the loan audit log, which is checked before sending again.
    const [dueSoon, overdue] = await Promise.all([
      prisma.installmentPayment.findMany({
        where: {
          status: { in: ["UNPAID", "PARTIAL"] },
          dueDate: { gte: today, lt: dayAfterWindow },
          loanApplication: { status: "ACTIVE" },
        },
        include: { loanApplication: loanInclude },
      }),
      prisma.installmentPayment.findMany({
        where: { status: "OVERDUE", loanApplication: { status: "ACTIVE" } },
        include: { loanApplication: loanInclude },
      }),
    ]);

    let reminders = 0;
    const notify = async (installment, action, type) => {
      const already = await prisma.loanAuditLog.findFirst({
        where: { installmentId: installment.id, action },
        select: { id: true },
      });
      if (already) return;
      await sendLoanEmail({ type, loan: installment.loanApplication, installment });
      await prisma.loanAuditLog.create({
        data: {
          loanApplicationId: installment.loanApplicationId,
          installmentId: installment.id,
          actorName: "System",
          action,
          details: { dueDate: installment.dueDate, amount: installment.remainingAmount },
        },
      });
      reminders += 1;
    };

    for (const installment of dueSoon) await notify(installment, "reminder_due", "INSTALLMENT_DUE_SOON");
    for (const installment of overdue) await notify(installment, "reminder_overdue", "INSTALLMENT_OVERDUE");

    return NextResponse.json({
      ok: true,
      markedOverdue,
      cancelledApprovals: cancelled.length,
      remindersSent: reminders,
    });
  } catch (error) {
    console.error("[CRON loans]", error);
    return NextResponse.json({ error: "Job failed" }, { status: 500 });
  }
}

export const GET = run;
export const POST = run;
