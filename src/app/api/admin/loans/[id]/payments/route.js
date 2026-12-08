/**
 * /api/admin/loans/[id]/payments
 *
 * GET  — payment history for a loan
 * POST — record a payment (down payment, installment, late fee, other)
 *
 * Recording a payment locks the loan row for the length of the transaction
 * and re-reads everything inside it, so two staff members submitting at the
 * same moment can never apply the same money twice.
 */

import { NextResponse, after } from "next/server";
import { getCurrentUser } from "@/lib/user";
import { prisma } from "@/lib/prisma";
import {
  SETTLED_INSTALLMENT_STATUSES,
  isAdminUser,
  f2,
  installmentDue,
  isZero,
} from "@/lib/loan-utils";
import { sendLoanEmail } from "@/lib/loan-email";
import { cleanText } from "@/lib/sanitize";
import {
  LoanError,
  createLoanOrder,
  lockLoan,
  syncLoanStatus,
  writeLoanAudit,
} from "@/lib/loan-service";

const VALID_TYPES = ["DOWN_PAYMENT", "INSTALLMENT", "LATE_FEE", "OTHER"];
const VALID_METHODS = [
  "bKash",
  "Nagad",
  "Rocket",
  "Bank Transfer",
  "Cash",
  "Card",
  "Cheque",
  "Other",
];

const isSettled = (installment) => SETTLED_INSTALLMENT_STATUSES.includes(installment.status);

export async function GET(req, { params }) {
  try {
    const current = await getCurrentUser();

    if (!isAdminUser(current)) {
      return NextResponse.json({ error: "Forbidden." }, { status: 403 });
    }

    const { id } = await params;

    const payments = await prisma.loanPayment.findMany({
      where: { loanApplicationId: id },
      include: {
        installment: {
          select: { installmentNo: true, dueDate: true, amount: true },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    const totalCollected = payments
      .filter((payment) => payment.status === "SUCCESS")
      .reduce((sum, payment) => sum + Number(payment.amount), 0);

    return NextResponse.json({ payments, totalCollected: f2(totalCollected) });
  } catch (err) {
    console.error("[GET /api/admin/loans/[id]/payments]", err);

    return NextResponse.json({ error: "Internal server error." }, { status: 500 });
  }
}

// Applies money to one installment and returns how much of it was used.
async function payInstallment(tx, installment, amount) {
  const due = installmentDue(installment);
  if (due <= 0.005) return 0;

  const apply = Math.min(amount, due);
  const paidAmount = f2(Number(installment.paidAmount) + apply);
  const remainingAmount = installmentDue({ ...installment, paidAmount });
  const done = isZero(remainingAmount);

  await tx.installmentPayment.update({
    where: { id: installment.id },
    data: {
      paidAmount,
      remainingAmount,
      // A part-paid installment that is already late stays marked overdue.
      status: done ? "PAID" : installment.status === "OVERDUE" ? "OVERDUE" : "PARTIAL",
      paidAt: done ? new Date() : null,
    },
  });
  return apply;
}

export async function POST(req, { params }) {
  try {
    const current = await getCurrentUser();

    if (!isAdminUser(current)) {
      return NextResponse.json({ error: "Forbidden." }, { status: 403 });
    }

    const { id } = await params;
    const body = await req.json().catch(() => ({}));
    const { paymentType, installmentId, paymentMethod } = body;

    if (!paymentType || !VALID_TYPES.includes(paymentType)) {
      return NextResponse.json(
        { error: `paymentType must be one of: ${VALID_TYPES.join(", ")}.` },
        { status: 400 }
      );
    }

    const parsedAmount = f2(parseFloat(body.amount));

    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      return NextResponse.json({ error: "amount must be a positive number." }, { status: 400 });
    }

    if (paymentMethod && !VALID_METHODS.includes(paymentMethod)) {
      return NextResponse.json(
        { error: `paymentMethod must be one of: ${VALID_METHODS.join(", ")}.` },
        { status: 400 }
      );
    }

    const paymentBase = {
      loanApplicationId: id,
      status: "SUCCESS",
      amount: parsedAmount,
      paymentMethod: paymentMethod || null,
      transactionNumber: cleanText(body.transactionNumber, 120) || null,
      referenceNumber: cleanText(body.referenceNumber, 120) || null,
      receivedBy: current.name || current.email,
      paidAt: new Date(),
      note: cleanText(body.note, 1000) || null,
    };

    const result = await prisma.$transaction(
      async (tx) => {
        // From here on this loan is locked; everything is read fresh.
        const loan = await lockLoan(tx, id);
        if (!loan) throw new LoanError("Loan not found.", 404);

        // The same transaction ID cannot be recorded twice on a loan.
        if (paymentBase.transactionNumber) {
          const duplicate = await tx.loanPayment.findFirst({
            where: {
              loanApplicationId: id,
              status: "SUCCESS",
              transactionNumber: paymentBase.transactionNumber,
            },
            select: { id: true },
          });
          if (duplicate) {
            throw new LoanError(
              "A payment with this transaction number is already recorded on this loan.",
              409
            );
          }
        }

        let payment;
        let loanActivated = false;

        if (paymentType === "DOWN_PAYMENT") {
          if (loan.status !== "DOWN_PAYMENT_PENDING") {
            throw new LoanError(
              `Down payment only allowed when status is DOWN_PAYMENT_PENDING. Current: ${loan.status}.`
            );
          }
          const remaining = f2(Number(loan.downPayment) - Number(loan.downPaymentPaid));
          if (parsedAmount > remaining + 0.005) {
            throw new LoanError(
              `Payment ৳${parsedAmount} exceeds remaining down payment ৳${remaining}.`
            );
          }

          const newPaid = f2(Number(loan.downPaymentPaid) + parsedAmount);
          loanActivated = newPaid + 0.005 >= Number(loan.downPayment);

          payment = await tx.loanPayment.create({
            data: { ...paymentBase, paymentType: "DOWN_PAYMENT", installmentId: null },
          });
          await tx.loanApplication.update({
            where: { id },
            data: { downPaymentPaid: newPaid, ...(loanActivated && { status: "ACTIVE" }) },
          });
          // The sale is now real: create its order so it can be packed,
          // delivered and invoiced like any other.
          if (loanActivated) await createLoanOrder(tx, id);
        } else if (paymentType === "INSTALLMENT") {
          // Installments can only be paid once the down payment is complete,
          // otherwise a loan could finish without it ever being collected.
          if (loan.status !== "ACTIVE") {
            throw new LoanError(
              loan.status === "DOWN_PAYMENT_PENDING"
                ? "Record the full down payment first. Installments can be paid once the loan is active."
                : `Installment requires an ACTIVE loan. Current: ${loan.status}.`
            );
          }

          const open = loan.installments.filter((installment) => !isSettled(installment));
          const totalOutstanding = f2(open.reduce((sum, i) => sum + installmentDue(i), 0));

          if (totalOutstanding <= 0) {
            throw new LoanError("All installments are already settled.");
          }
          if (parsedAmount > totalOutstanding + 0.005) {
            throw new LoanError(
              `Payment ৳${parsedAmount} exceeds total outstanding ৳${totalOutstanding}.`
            );
          }

          const startIdx = installmentId
            ? loan.installments.findIndex((installment) => installment.id === installmentId)
            : loan.installments.findIndex((installment) => !isSettled(installment));
          if (startIdx === -1) throw new LoanError("No unpaid installment found.");
          if (installmentId && isSettled(loan.installments[startIdx])) {
            throw new LoanError(
              `Installment #${loan.installments[startIdx].installmentNo} is already ${loan.installments[startIdx].status}.`
            );
          }

          // Pay the chosen installment first, then the following ones, then
          // any earlier ones that are still open.
          const order = [
            ...loan.installments.slice(startIdx),
            ...loan.installments.slice(0, startIdx),
          ];
          let remaining = parsedAmount;
          const applied = [];
          for (const installment of order) {
            if (remaining <= 0.005) break;
            if (isSettled(installment)) continue;
            const used = await payInstallment(tx, installment, remaining);
            if (used > 0) applied.push({ installmentNo: installment.installmentNo, amount: f2(used) });
            remaining = f2(remaining - used);
          }

          payment = await tx.loanPayment.create({
            data: {
              ...paymentBase,
              paymentType: "INSTALLMENT",
              installmentId: loan.installments[startIdx].id,
              note:
                applied.length > 1
                  ? [paymentBase.note, `Applied to ${applied.map((a) => `#${a.installmentNo}: ৳${a.amount}`).join(", ")}`]
                      .filter(Boolean)
                      .join(" · ")
                  : paymentBase.note,
            },
          });
        } else if (paymentType === "LATE_FEE") {
          if (!["ACTIVE", "COMPLETED"].includes(loan.status)) {
            throw new LoanError(`Late fee requires an ACTIVE loan. Current: ${loan.status}.`);
          }
          if (!installmentId) throw new LoanError("installmentId required for LATE_FEE.");

          const installment = loan.installments.find((item) => item.id === installmentId);
          if (!installment) throw new LoanError("Installment not found.", 404);
          if (isSettled(installment)) {
            throw new LoanError(
              `Installment #${installment.installmentNo} is already ${installment.status}.`
            );
          }

          const due = installmentDue(installment);
          if (parsedAmount > due + 0.005) {
            throw new LoanError(`Payment ৳${parsedAmount} exceeds installment balance ৳${due}.`);
          }

          await payInstallment(tx, installment, parsedAmount);
          payment = await tx.loanPayment.create({
            data: { ...paymentBase, paymentType: "LATE_FEE", installmentId },
          });
        } else {
          if (["REJECTED", "CANCELLED"].includes(loan.status)) {
            throw new LoanError(`Cannot record a payment on a ${loan.status} loan.`);
          }
          payment = await tx.loanPayment.create({
            data: { ...paymentBase, paymentType: "OTHER", installmentId: null },
          });
        }

        const statusChange = await syncLoanStatus(tx, id);

        await writeLoanAudit(tx, {
          loanId: id,
          installmentId: payment.installmentId,
          actor: current,
          action: "payment",
          details: {
            paymentId: payment.id,
            paymentType,
            amount: parsedAmount,
            method: paymentBase.paymentMethod,
            transactionNumber: paymentBase.transactionNumber,
          },
        });

        const updatedLoan = await tx.loanApplication.findUnique({ where: { id } });
        return {
          payment,
          loan: updatedLoan,
          loanActivated,
          loanCompleted: statusChange === "completed",
        };
      },
      { timeout: 15000 }
    );

    if (result.loanActivated || result.loanCompleted) {
      after(async () => {
        try {
          const emailLoan = await prisma.loanApplication.findUnique({
            where: { id },
            include: {
              user: { select: { email: true, name: true } },
              product: { select: { name: true } },
            },
          });
          if (result.loanActivated) await sendLoanEmail({ type: "ACTIVE", loan: emailLoan });
          if (result.loanCompleted) await sendLoanEmail({ type: "COMPLETED", loan: emailLoan });
        } catch (emailError) {
          console.error("[PAYMENT_EMAIL_ERROR]", emailError);
        }
      });
    }

    return NextResponse.json({
      message: "Payment recorded.",
      payment: result.payment,
      loan: result.loan,
      ...(result.loanCompleted && { loanCompleted: true }),
      ...(result.loanActivated && { loanActivated: true }),
    });
  } catch (err) {
    if (err instanceof LoanError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error("[POST /api/admin/loans/[id]/payments]", err);

    return NextResponse.json({ error: "Internal server error." }, { status: 500 });
  }
}
