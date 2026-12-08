/**
 * PATCH /api/admin/loans/[id]/installments/[instId]
 *
 * Staff adjustments to one installment:
 *   reschedule | adjust_amount | add_late_fee | remove_late_fee | waive | reset
 *
 * Every action runs with the loan locked, is written to the audit log, and
 * re-checks the loan status afterwards (so waiving the last installment
 * completes the loan, and resetting one reopens it).
 */

import { NextResponse, after } from "next/server";
import { getCurrentUser } from "@/lib/user";
import { prisma } from "@/lib/prisma";
import { isAdminUser, f2, installmentDue, isZero } from "@/lib/loan-utils";
import { sendLoanEmail } from "@/lib/loan-email";
import { cleanText } from "@/lib/sanitize";
import { LoanError, lockLoan, syncLoanStatus, writeLoanAudit } from "@/lib/loan-service";

const EMAIL_TYPE_BY_ACTION = {
  reschedule: "INSTALLMENT_RESCHEDULED",
  adjust_amount: "INSTALLMENT_AMOUNT_UPDATED",
  add_late_fee: "LATE_FEE_ADDED",
  remove_late_fee: "LATE_FEE_REMOVED",
  waive: "INSTALLMENT_WAIVED",
  reset: "INSTALLMENT_RESET",
};

const MAX_AMOUNT = 100000000;

export async function PATCH(req, { params }) {
  try {
    const current = await getCurrentUser();

    if (!isAdminUser(current)) {
      return NextResponse.json({ error: "Forbidden." }, { status: 403 });
    }

    const { id, instId } = await params;
    const body = await req.json().catch(() => ({}));
    const { action, newDueDate, newAmount } = body;
    // The dashboard sends "lateFee"; "feeAmount" is the documented name.
    const feeInput = body.feeAmount ?? body.lateFee;
    const reason = cleanText(body.reason, 500);

    if (!action || !EMAIL_TYPE_BY_ACTION[action]) {
      return NextResponse.json(
        { error: action ? `Unknown action: "${action}".` : "action is required." },
        { status: 400 }
      );
    }

    const updated = await prisma.$transaction(
      async (tx) => {
        const loan = await lockLoan(tx, id);
        if (!loan) throw new LoanError("Loan not found.", 404);

        const inst = loan.installments.find((installment) => installment.id === instId);
        if (!inst) throw new LoanError("Installment not found.", 404);

        if (!["DOWN_PAYMENT_PENDING", "ACTIVE", "COMPLETED"].includes(loan.status)) {
          throw new LoanError(`Installments cannot be changed on a ${loan.status} loan.`);
        }
        // A finished loan can only be reopened by resetting an installment.
        if (loan.status === "COMPLETED" && action !== "reset") {
          throw new LoanError("This loan is completed. Reset an installment to reopen it.");
        }

        const settled = ["PAID", "WAIVED"].includes(inst.status);
        let data = {};
        let refund = 0;

        switch (action) {
          case "reschedule": {
            const dueDate = new Date(newDueDate);
            if (!newDueDate || Number.isNaN(dueDate.getTime())) {
              throw new LoanError("A valid new due date is required.");
            }
            if (settled) throw new LoanError(`Cannot reschedule a ${inst.status} installment.`);

            // A new date clears the late fee and the overdue mark.
            data = {
              dueDate,
              isDateChanged: true,
              dateChangedReason: reason || "Rescheduled by admin",
              lateFee: 0,
              remainingAmount: installmentDue({ ...inst, lateFee: 0 }),
              status: inst.paidAmount > 0 ? "PARTIAL" : "UNPAID",
              note: reason || "Due date rescheduled",
            };
            break;
          }

          case "adjust_amount": {
            const amount = f2(parseFloat(newAmount));
            if (!Number.isFinite(amount) || amount <= 0 || amount > MAX_AMOUNT) {
              throw new LoanError("The new amount must be greater than 0.");
            }
            if (settled) throw new LoanError(`Cannot adjust a ${inst.status} installment.`);
            if (amount + inst.lateFee + 0.005 < inst.paidAmount) {
              throw new LoanError(
                `The customer has already paid ৳${inst.paidAmount} on this installment, so it cannot be lowered below that.`
              );
            }

            const remainingAmount = installmentDue({ ...inst, amount });
            data = {
              amount,
              remainingAmount,
              status: isZero(remainingAmount)
                ? "PAID"
                : inst.status === "OVERDUE"
                  ? "OVERDUE"
                  : inst.paidAmount > 0
                    ? "PARTIAL"
                    : "UNPAID",
              paidAt: isZero(remainingAmount) ? inst.paidAt ?? new Date() : null,
              note: reason || `Amount adjusted from ৳${inst.amount} to ৳${amount}`,
            };
            break;
          }

          case "add_late_fee": {
            if (settled) throw new LoanError(`Cannot add a fee to a ${inst.status} installment.`);

            const addFee = f2(parseFloat(feeInput ?? loan.lateFee));
            if (!Number.isFinite(addFee) || addFee <= 0 || addFee > MAX_AMOUNT) {
              throw new LoanError("The late fee must be greater than 0.");
            }

            const lateFee = f2(inst.lateFee + addFee);
            data = {
              lateFee,
              remainingAmount: installmentDue({ ...inst, lateFee }),
              status: "OVERDUE",
              note: reason || `Late fee ৳${addFee} added`,
            };
            break;
          }

          case "remove_late_fee": {
            if (inst.lateFee <= 0) throw new LoanError("No late fee to remove.");
            if (settled) throw new LoanError(`Cannot change a ${inst.status} installment. Reset it first.`);
            if (inst.paidAmount > inst.amount + 0.005) {
              throw new LoanError(
                "Part of the late fee has already been paid. Reset the installment to undo the payment first."
              );
            }

            const remainingAmount = installmentDue({ ...inst, lateFee: 0 });
            data = {
              lateFee: 0,
              remainingAmount,
              status: isZero(remainingAmount) ? "PAID" : inst.paidAmount > 0 ? "PARTIAL" : "UNPAID",
              paidAt: isZero(remainingAmount) ? inst.paidAt ?? new Date() : null,
              note: reason || "Late fee removed",
            };
            break;
          }

          case "waive": {
            if (inst.status === "PAID") throw new LoanError("Cannot waive a PAID installment.");
            if (inst.status === "WAIVED") throw new LoanError("Already WAIVED.");
            if (!reason) throw new LoanError("A reason is required to waive an installment.");

            data = {
              status: "WAIVED",
              remainingAmount: 0,
              paidAt: new Date(),
              note: reason,
            };
            break;
          }

          case "reset": {
            if (inst.paidAmount > 0 && !reason) {
              throw new LoanError("A reason is required to reset an installment that has payments.");
            }

            // Money already recorded against this installment is reversed with
            // a refund entry, so "total collected" stays correct and the
            // original payment record is never deleted.
            refund = f2(inst.paidAmount);
            data = {
              paidAmount: 0,
              remainingAmount: f2(inst.amount),
              lateFee: 0,
              status: "UNPAID",
              paidAt: null,
              isDateChanged: false,
              dateChangedReason: null,
              note: reason || "Reset by admin",
            };
            break;
          }
        }

        await tx.installmentPayment.update({ where: { id: instId }, data });

        if (refund > 0) {
          await tx.loanPayment.create({
            data: {
              loanApplicationId: id,
              installmentId: instId,
              paymentType: "REFUND",
              status: "SUCCESS",
              amount: refund,
              receivedBy: current.name || current.email,
              paidAt: new Date(),
              note: `Installment #${inst.installmentNo} reset: ${reason}`,
            },
          });
        }

        const statusChange = await syncLoanStatus(tx, id);

        await writeLoanAudit(tx, {
          loanId: id,
          installmentId: instId,
          actor: current,
          action: `installment_${action}`,
          details: {
            installmentNo: inst.installmentNo,
            reason: reason || null,
            before: {
              amount: inst.amount,
              paidAmount: inst.paidAmount,
              lateFee: inst.lateFee,
              status: inst.status,
              dueDate: inst.dueDate,
            },
            after: data,
            ...(refund > 0 && { refunded: refund }),
            ...(statusChange && { loanStatus: statusChange }),
          },
        });

        const installment = await tx.installmentPayment.findUnique({
          where: { id: instId },
          include: {
            loanApplication: {
              include: {
                user: { select: { email: true, name: true } },
                product: { select: { name: true } },
              },
            },
          },
        });
        return { installment, statusChange };
      },
      { timeout: 15000 }
    );

    after(async () => {
      try {
        await sendLoanEmail({
          type: EMAIL_TYPE_BY_ACTION[action],
          loan: updated.installment.loanApplication,
          installment: updated.installment,
        });
        if (updated.statusChange === "completed") {
          await sendLoanEmail({ type: "COMPLETED", loan: updated.installment.loanApplication });
        }
      } catch (emailError) {
        console.error("[INSTALLMENT_ACTION_EMAIL_ERROR]", emailError);
      }
    });

    return NextResponse.json({
      message: `Action "${action}" applied.`,
      installment: updated.installment,
      ...(updated.statusChange && { loanStatusChange: updated.statusChange }),
    });
  } catch (err) {
    if (err instanceof LoanError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error("[PATCH /api/admin/loans/[id]/installments/[instId]]", err);

    return NextResponse.json({ error: "Internal server error." }, { status: 500 });
  }
}
