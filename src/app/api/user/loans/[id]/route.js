/**
 * /api/user/loans/[id]
 *
 * GET    — full detail of one of the signed-in customer's loans
 * DELETE — the customer cancels their own application
 *          (only before any payment has been recorded)
 */

import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/user";
import { prisma } from "@/lib/prisma";
import { SETTLED_INSTALLMENT_STATUSES, collectedTotal, f2 } from "@/lib/loan-utils";
import { withSignedDocuments } from "@/lib/loan-documents";
import { getActiveLoanSettings } from "@/lib/loan-plans";
import { cleanText } from "@/lib/sanitize";
import { limitRequest } from "@/lib/rate-limit";
import {
  LoanError,
  lockLoan,
  markOverdueInstallments,
  releaseLoanStock,
  toCustomerLoan,
  writeLoanAudit,
} from "@/lib/loan-service";

const include = {
  product: {
    select: {
      id: true, name: true, mainImage: true, slug: true, price: true,
      category: { select: { name: true } },
    },
  },
  installments: {
    orderBy: { installmentNo: "asc" },
  },
  documents: {
    orderBy: { createdAt: "asc" },
  },
  payments: {
    where: { status: "SUCCESS" },
    orderBy: { paidAt: "desc" },
    select: {
      id: true,
      amount: true,
      status: true,
      paymentType: true,
      paymentMethod: true,
      transactionNumber: true,
      paidAt: true,
      installment: {
        select: { installmentNo: true, dueDate: true, amount: true },
      },
    },
  },
};

export async function GET(req, { params }) {
  try {
    const current = await getCurrentUser();
    if (!current) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });

    const { id } = await params;

    // Looked up by id and owner together, so another customer's loan simply
    // does not exist for this user.
    let loan = await prisma.loanApplication.findFirst({
      where: { id, userId: current.id },
      include,
    });

    if (!loan) return NextResponse.json({ error: "Loan not found." }, { status: 404 });

    if (loan.status === "ACTIVE" && (await markOverdueInstallments({ loanId: id })) > 0) {
      loan = await prisma.loanApplication.findFirst({ where: { id, userId: current.id }, include });
    }

    const installments = loan.installments || [];
    const isSettled = (i) => SETTLED_INSTALLMENT_STATUSES.includes(i.status);
    const paidCount = installments.filter(isSettled).length;
    const totalCount = installments.length;

    // How to pay is only needed while money is still owed.
    const owesMoney = ["DOWN_PAYMENT_PENDING", "ACTIVE"].includes(loan.status);
    const settings = owesMoney ? await getActiveLoanSettings(prisma) : null;
    const hasPayments = loan.payments.some((p) => p.paymentType !== "REFUND");

    return NextResponse.json({
      loan: {
        ...withSignedDocuments(toCustomerLoan(loan)),
        totalCollected: collectedTotal(loan.payments),
        totalOutstanding: f2(installments.reduce((s, i) => s + (i.remainingAmount || 0), 0)),
        paidInstallments: paidCount,
        overdueInstallments: installments.filter((i) => i.status === "OVERDUE").length,
        totalInstallments: totalCount,
        progressPct: totalCount > 0 ? Math.round((paidCount / totalCount) * 100) : 0,
        nextDueInstallment: installments.find((i) => !isSettled(i)) || null,
        paymentInstructions: settings?.paymentInstructions || null,
        canCancel:
          ["PENDING", "REVIEWING", "DOWN_PAYMENT_PENDING"].includes(loan.status) && !hasPayments,
      },
    });
  } catch (err) {
    console.error("[GET /api/user/loans/[id]]", err);
    return NextResponse.json({ error: "Internal server error." }, { status: 500 });
  }
}

export async function DELETE(req, { params }) {
  try {
    const current = await getCurrentUser();
    if (!current) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });

    const limited = limitRequest(req, "loan-cancel", {
      key: current.id,
      limit: 10,
      windowMs: 60 * 60 * 1000,
    });
    if (limited) return limited;

    const { id } = await params;
    const body = await req.json().catch(() => ({}));
    const reason = cleanText(body?.reason, 250);

    const owned = await prisma.loanApplication.findFirst({
      where: { id, userId: current.id },
      select: { id: true },
    });
    if (!owned) return NextResponse.json({ error: "Loan not found." }, { status: 404 });

    await prisma.$transaction(async (tx) => {
      const loan = await lockLoan(tx, id);

      if (!["PENDING", "REVIEWING", "DOWN_PAYMENT_PENDING"].includes(loan.status)) {
        throw new LoanError(
          loan.status === "CANCELLED"
            ? "This application is already cancelled."
            : "This loan can no longer be cancelled online. Please contact us.",
          409
        );
      }

      const received = await tx.loanPayment.count({
        where: { loanApplicationId: id, status: "SUCCESS" },
      });
      if (received > 0) {
        throw new LoanError(
          "A payment has already been recorded on this loan. Please contact us to cancel it.",
          409
        );
      }

      await releaseLoanStock(tx, loan, "cancelled by customer");
      await tx.installmentPayment.deleteMany({ where: { loanApplicationId: id } });
      await writeLoanAudit(tx, {
        loanId: id,
        actor: { id: current.id, name: current.name || "Customer" },
        action: "customer_cancel",
        details: { fromStatus: loan.status, reason: reason || null },
      });
      await tx.loanApplication.update({
        where: { id },
        data: {
          status: "CANCELLED",
          cancelledAt: new Date(),
          cancelReason: reason ? `Customer: ${reason}` : "Cancelled by the customer",
        },
      });
    });

    return NextResponse.json({ message: "Your application has been cancelled." });
  } catch (err) {
    if (err instanceof LoanError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error("[DELETE /api/user/loans/[id]]", err);
    return NextResponse.json({ error: "Internal server error." }, { status: 500 });
  }
}
