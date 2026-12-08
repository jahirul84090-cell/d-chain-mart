/**
 * POST /api/admin/loans/[id]/approve
 *
 * Approves a pending application: builds the installment schedule, takes the
 * product out of stock, saves the profit figures and starts the down payment
 * window.
 */

import { NextResponse, after } from "next/server";
import { getCurrentUser } from "@/lib/user";
import { prisma } from "@/lib/prisma";
import { isAdminUser, addMonths, f2, splitIntoInstallments } from "@/lib/loan-utils";
import { sendLoanEmail } from "@/lib/loan-email";
import { getActiveLoanSettings } from "@/lib/loan-plans";
import { cleanText } from "@/lib/sanitize";
import {
  LoanError,
  loanProfit,
  lockLoan,
  reserveLoanStock,
  writeLoanAudit,
} from "@/lib/loan-service";

const validDate = (value) => {
  const date = new Date(value);
  return value && !Number.isNaN(date.getTime()) ? date : null;
};

export async function POST(req, { params }) {
  try {
    const current = await getCurrentUser();

    if (!isAdminUser(current)) {
      return NextResponse.json({ error: "Forbidden." }, { status: 403 });
    }

    const { id } = await params;
    const body = await req.json().catch(() => ({}));
    const adminNote = cleanText(body.adminNote, 1000);
    const customSchedule = Array.isArray(body.customSchedule) ? body.customSchedule : [];

    const startDate = body.loanStartDate ? validDate(body.loanStartDate) : new Date();
    if (!startDate) {
      return NextResponse.json({ error: "Invalid loan start date." }, { status: 400 });
    }

    const settings = await getActiveLoanSettings(prisma);

    const updated = await prisma.$transaction(
      async (tx) => {
        const loan = await lockLoan(tx, id);

        if (!loan) throw new LoanError("Loan not found.", 404);
        if (!["PENDING", "REVIEWING"].includes(loan.status)) {
          throw new LoanError(`Cannot approve status: ${loan.status}.`);
        }

        // What the customer pays in installments: everything except the down payment.
        const installmentTotal = f2(Number(loan.totalPayable) - Number(loan.downPayment));
        if (installmentTotal <= 0) {
          throw new LoanError("Invalid installment total. Check totalPayable and downPayment.");
        }

        const firstDueDate = new Date(startDate);
        firstDueDate.setDate(firstDueDate.getDate() + Number(loan.firstEmiDelayDays || 30));

        let rows;
        if (customSchedule.length > 0) {
          if (customSchedule.length !== loan.tenureMonths) {
            throw new LoanError(
              `Custom schedule has ${customSchedule.length} rows but tenure is ${loan.tenureMonths}.`
            );
          }
          rows = customSchedule.map((row, index) => {
            const dueDate = validDate(row?.dueDate);
            const amount = f2(row?.amount);
            if (!dueDate) throw new LoanError(`Row ${index + 1}: invalid due date.`);
            if (!(amount > 0)) throw new LoanError(`Row ${index + 1}: amount must be greater than 0.`);
            return { dueDate, amount };
          });
          const customTotal = f2(rows.reduce((sum, row) => sum + row.amount, 0));
          if (Math.abs(customTotal - installmentTotal) > 0.01) {
            throw new LoanError(
              `Custom schedule total must be ৳${installmentTotal}. Current total is ৳${customTotal}.`
            );
          }
        } else {
          // Equal installments; the last one absorbs any rounding remainder so
          // the schedule adds up to exactly what is owed.
          rows = splitIntoInstallments(installmentTotal, loan.tenureMonths).map((amount, index) => ({
            dueDate: addMonths(firstDueDate, index),
            amount,
          }));
        }

        // Take the unit out of stock now, so it cannot be sold to someone else
        // while the customer arranges the down payment.
        await reserveLoanStock(tx, loan);

        const product = await tx.product.findUnique({
          where: { id: loan.productId },
          // Selecting the field explicitly overrides the global "hide cost price" rule.
          select: { buyingPrice: true },
        });

        await tx.installmentPayment.deleteMany({ where: { loanApplicationId: loan.id } });
        await tx.installmentPayment.createMany({
          data: rows.map((row, index) => ({
            loanApplicationId: loan.id,
            installmentNo: index + 1,
            dueDate: row.dueDate,
            originalDueDate: row.dueDate,
            amount: row.amount,
            paidAmount: 0,
            remainingAmount: row.amount,
            lateFee: 0,
            status: "UNPAID",
          })),
        });

        const approvedAt = new Date();
        const downPaymentDueAt = new Date(
          approvedAt.getTime() + Number(settings.downPaymentWindowHours || 48) * 60 * 60 * 1000
        );

        await writeLoanAudit(tx, {
          loanId: loan.id,
          actor: current,
          action: "approve",
          details: {
            installments: rows.length,
            installmentTotal,
            customSchedule: customSchedule.length > 0,
            downPaymentDueAt,
          },
        });

        return tx.loanApplication.update({
          where: { id: loan.id },
          data: {
            status: "DOWN_PAYMENT_PENDING",
            approvedAt,
            loanStartDate: startDate,
            firstDueDate: rows[0].dueDate,
            downPaymentDueAt,
            ...loanProfit({
              productPrice: loan.productPrice,
              buyingPrice: product?.buyingPrice || 0,
              totalPayable: loan.totalPayable,
            }),
            ...(adminNote && { adminNote }),
          },
          include: {
            user: { select: { email: true, name: true } },
            product: { select: { name: true } },
          },
        });
      },
      { timeout: 15000 }
    );

    after(async () => {
      try {
        await sendLoanEmail({ type: "DOWN_PAYMENT_PENDING", loan: updated });
      } catch (emailError) {
        console.error("[LOAN_APPROVE_EMAIL_ERROR]", emailError);
      }
    });

    return NextResponse.json({
      message: "Approved. Awaiting down payment.",
      loan: updated,
      installmentCount: updated.tenureMonths,
    });
  } catch (err) {
    if (err instanceof LoanError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error("[POST /api/admin/loans/[id]/approve]", err);

    return NextResponse.json({ error: "Internal server error." }, { status: 500 });
  }
}
