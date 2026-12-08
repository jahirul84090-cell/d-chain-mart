/**
 * POST /api/admin/loans/[id]/reject
 *
 * Rejects an application, or cancels an approved loan before any money has
 * been received. A reason is required and is shown to the customer.
 * Loans that already have payments cannot be rejected: they must be settled
 * (or the payments refunded) first.
 */

import { NextResponse, after } from "next/server";
import { getCurrentUser } from "@/lib/user";
import { prisma } from "@/lib/prisma";
import { isAdminUser } from "@/lib/loan-utils";
import { sendLoanEmail } from "@/lib/loan-email";
import { cleanText } from "@/lib/sanitize";
import { LoanError, lockLoan, releaseLoanStock, writeLoanAudit } from "@/lib/loan-service";

export async function POST(req, { params }) {
  try {
    const current = await getCurrentUser();

    if (!isAdminUser(current)) {
      return NextResponse.json({ error: "Forbidden." }, { status: 403 });
    }

    const { id } = await params;
    const body = await req.json().catch(() => ({}));
    const adminNote = cleanText(body.adminNote, 1000);

    if (!adminNote) {
      return NextResponse.json(
        { error: "Rejection reason (adminNote) is required." },
        { status: 400 }
      );
    }

    const updated = await prisma.$transaction(async (tx) => {
      const loan = await lockLoan(tx, id);

      if (!loan) throw new LoanError("Loan not found.", 404);
      if (["REJECTED", "CANCELLED", "COMPLETED"].includes(loan.status)) {
        throw new LoanError(`Cannot reject status: ${loan.status}.`);
      }

      const received = await tx.loanPayment.aggregate({
        where: { loanApplicationId: id, status: "SUCCESS" },
        _sum: { amount: true },
      });
      if ((received._sum.amount || 0) > 0) {
        throw new LoanError(
          "This loan already has payments recorded, so it cannot be rejected. Refund or reset the payments first.",
          409
        );
      }

      // An approved loan was holding a unit of stock; put it back.
      await releaseLoanStock(tx, loan, "rejected");
      await tx.installmentPayment.deleteMany({ where: { loanApplicationId: id } });
      await writeLoanAudit(tx, {
        loanId: id,
        actor: current,
        action: "reject",
        details: { fromStatus: loan.status, reason: adminNote },
      });

      return tx.loanApplication.update({
        where: { id },
        data: {
          status: "REJECTED",
          rejectedAt: new Date(),
          adminNote,
          cancelReason: adminNote.slice(0, 300),
        },
        include: {
          user: { select: { email: true, name: true } },
          product: { select: { name: true } },
        },
      });
    });

    after(async () => {
      try {
        await sendLoanEmail({ type: "REJECTED", loan: updated });
      } catch (emailError) {
        console.error("[LOAN_REJECT_EMAIL_ERROR]", emailError);
      }
    });

    return NextResponse.json({ message: "Loan rejected.", loan: updated });
  } catch (err) {
    if (err instanceof LoanError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error("[POST /api/admin/loans/[id]/reject]", err);

    return NextResponse.json({ error: "Internal server error." }, { status: 500 });
  }
}
