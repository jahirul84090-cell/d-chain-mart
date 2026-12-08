/**
 * GET /api/user/loans
 *
 * All loan applications of the signed-in customer, each with its product,
 * installments and a payment summary.
 *
 * Query params:
 *   status — optional filter by LoanStatus
 */

import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/user";
import { prisma } from "@/lib/prisma";
import { SETTLED_INSTALLMENT_STATUSES, collectedTotal, f2 } from "@/lib/loan-utils";
import { markOverdueInstallments, toCustomerLoan } from "@/lib/loan-service";

const LOAN_STATUSES = [
  "PENDING", "REVIEWING", "APPROVED", "REJECTED",
  "DOWN_PAYMENT_PENDING", "ACTIVE", "COMPLETED", "CANCELLED",
];

export async function GET(req) {
  try {
    const current = await getCurrentUser();
    if (!current) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });

    const { searchParams } = new URL(req.url);
    const requested = searchParams.get("status");
    const status = LOAN_STATUSES.includes(requested) ? requested : null;

    const loans = await prisma.loanApplication.findMany({
      where: {
        userId: current.id,
        ...(status ? { status } : {}),
      },
      include: {
        product: {
          select: {
            id: true, name: true, mainImage: true, slug: true,
            category: { select: { name: true } },
          },
        },
        installments: {
          orderBy: { installmentNo: "asc" },
          select: {
            id: true, installmentNo: true, dueDate: true,
            amount: true, paidAmount: true, remainingAmount: true,
            lateFee: true, status: true, paidAt: true,
          },
        },
        payments: {
          where: { status: "SUCCESS" },
          select: { id: true, amount: true, status: true, paymentType: true },
        },
      },
      orderBy: { appliedAt: "desc" },
    });

    // Bring overdue marks up to date for any active loan before answering.
    if (loans.some((loan) => loan.status === "ACTIVE")) {
      const marked = await Promise.all(
        loans
          .filter((loan) => loan.status === "ACTIVE")
          .map((loan) => markOverdueInstallments({ loanId: loan.id }))
      );
      if (marked.some((count) => count > 0)) return GET(req);
    }

    const isSettled = (i) => SETTLED_INSTALLMENT_STATUSES.includes(i.status);

    const enriched = loans.map((loan) => {
      const installments = loan.installments || [];
      // The ID documents themselves are only shown on the loan's own page.
      const { payments, ...rest } = toCustomerLoan(loan);

      return {
        ...rest,
        totalCollected: collectedTotal(payments),
        totalOutstanding: f2(installments.reduce((s, i) => s + (i.remainingAmount || 0), 0)),
        paidInstallments: installments.filter(isSettled).length,
        overdueInstallments: installments.filter((i) => i.status === "OVERDUE").length,
        totalInstallments: installments.length,
        nextDueInstallment: installments.find((i) => !isSettled(i)) || null,
        paymentCount: payments.filter((p) => p.paymentType !== "REFUND").length,
      };
    });

    return NextResponse.json({ loans: enriched });
  } catch (err) {
    console.error("[GET /api/user/loans]", err);
    return NextResponse.json({ error: "Internal server error." }, { status: 500 });
  }
}
