// Shared loan operations used by the admin, customer and scheduled-job
// endpoints, so the money and stock rules live in one place.

import { prisma } from "./prisma";
import { decryptField, maskValue } from "./field-crypto";
import { buildOrderItem, money } from "./order-status";
import { EMI_ORDER_PREFIX } from "./emi-order";
import {
  SETTLED_INSTALLMENT_STATUSES,
  f2,
  installmentDue,
  isPastGrace,
  startOfDay,
} from "./loan-utils";

export class LoanError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

/**
 * Locks one loan row for the rest of the transaction (SELECT ... FOR UPDATE)
 * and returns it with its installments. Two staff members recording a
 * payment at the same moment are processed one after the other, so the same
 * installment can never be paid twice.
 */
export async function lockLoan(tx, loanId) {
  await tx.$queryRaw`SELECT id FROM LoanApplication WHERE id = ${loanId} FOR UPDATE`;
  return tx.loanApplication.findUnique({
    where: { id: loanId },
    include: { installments: { orderBy: { installmentNo: "asc" } } },
  });
}

export async function writeLoanAudit(db, { loanId, installmentId, actor, action, details }) {
  await db.loanAuditLog.create({
    data: {
      loanApplicationId: loanId,
      installmentId: installmentId || null,
      actorId: actor?.id || null,
      actorName: actor?.name || actor?.email || (actor ? "Staff" : "System"),
      action,
      details: details ?? undefined,
    },
  });
}

// ─── Stock ───────────────────────────────────────────────────────────────────

/**
 * Takes one unit out of stock for an approved loan. Throws LoanError when
 * the product has sold out since the customer applied.
 */
export async function reserveLoanStock(tx, loan) {
  if (loan.stockReserved) return;
  const { count } = await tx.product.updateMany({
    where: { id: loan.productId, stockAmount: { gte: 1 } },
    data: { stockAmount: { decrement: 1 }, totalSales: { increment: 1 } },
  });
  if (count === 0) {
    throw new LoanError("This product is out of stock, so the loan cannot be approved.", 409);
  }
  await tx.stockLedger.create({
    data: {
      productId: loan.productId,
      type: "SALE",
      quantity: -1,
      note: `EMI loan ${loanRef(loan.id)} approved`,
    },
  });
  await tx.loanApplication.update({ where: { id: loan.id }, data: { stockReserved: true } });
}

// Puts the unit back when an approved loan is rejected, cancelled or lapses.
export async function releaseLoanStock(tx, loan, reason = "cancelled") {
  if (!loan.stockReserved) return;
  await tx.product.update({
    where: { id: loan.productId },
    data: { stockAmount: { increment: 1 }, totalSales: { decrement: 1 } },
  });
  await tx.stockLedger.create({
    data: {
      productId: loan.productId,
      type: "RETURN",
      quantity: 1,
      note: `EMI loan ${loanRef(loan.id)} ${reason}`,
    },
  });
  await tx.loanApplication.update({ where: { id: loan.id }, data: { stockReserved: false } });
}

export const loanRef = (id) => `EMI-${String(id).replace(/-/g, "").slice(0, 8).toUpperCase()}`;

// ─── Order for an EMI sale ───────────────────────────────────────────────────

/**
 * Creates the order for an EMI sale when the loan becomes active (down
 * payment received), so the sale goes through the same packing, delivery,
 * tracking and invoice steps as every other order.
 *
 * - Stock was already taken when the loan was approved, so none is taken here.
 * - The order total is the product's cash price; interest is part of the
 *   loan, not of the order.
 * - The order is marked paid when the loan is completed (see syncLoanStatus).
 *   Money received along the way is reported from the loan payments.
 */
export async function createLoanOrder(tx, loanId) {
  const loan = await tx.loanApplication.findUnique({
    where: { id: loanId },
    include: {
      user: { select: { id: true, name: true, phoneNumber: true } },
      product: { omit: { buyingPrice: false } },
    },
  });
  if (!loan || loan.orderId) return null;

  const order = await tx.order.create({
    data: {
      userId: loan.userId,
      status: "PROCESSING",
      isPaid: false,
      orderTotal: money(loan.productPrice),
      deliveryFee: 0,
      paymentMethodName: `EMI · ${loan.tenureMonths} months`,
      transactionNumber: `${EMI_ORDER_PREFIX}${loanRef(loan.id).replace("EMI-", "")}_${Date.now()}`,
      customerNote: `EMI purchase, loan ${loanRef(loan.id)}`,
      shippingSnapshot: {
        name: loan.applicantName || loan.user?.name || null,
        phone: loan.user?.phoneNumber || null,
        street: loan.applicantAddress || null,
        city: null,
        state: null,
        zipCode: null,
        country: "Bangladesh",
      },
      items: {
        create: [
          buildOrderItem({
            product: loan.product,
            quantity: 1,
            price: loan.productPrice,
            selectedSize: loan.selectedSize,
            selectedColor: loan.selectedColor,
          }),
        ],
      },
    },
  });

  await tx.loanApplication.update({ where: { id: loan.id }, data: { orderId: order.id } });
  return order;
}

// ─── Status ──────────────────────────────────────────────────────────────────

/**
 * Brings the loan status in line with its installments after any change:
 * ACTIVE → COMPLETED when everything is settled, and COMPLETED → ACTIVE if
 * an installment is reopened. Returns "completed", "reopened" or null.
 */
export async function syncLoanStatus(tx, loanId) {
  const loan = await tx.loanApplication.findUnique({
    where: { id: loanId },
    select: {
      status: true,
      orderId: true,
      downPayment: true,
      downPaymentPaid: true,
      installments: { select: { status: true } },
    },
  });
  if (!loan || loan.installments.length === 0) return null;

  const allSettled = loan.installments.every((i) => SETTLED_INSTALLMENT_STATUSES.includes(i.status));
  const downPaymentDone = Number(loan.downPaymentPaid) + 0.005 >= Number(loan.downPayment);

  if (loan.status === "ACTIVE" && allSettled && downPaymentDone) {
    await tx.loanApplication.update({ where: { id: loanId }, data: { status: "COMPLETED" } });
    // Fully paid: the order for this sale is now paid too.
    if (loan.orderId) await tx.order.update({ where: { id: loan.orderId }, data: { isPaid: true } });
    return "completed";
  }
  if (loan.status === "COMPLETED" && !allSettled) {
    await tx.loanApplication.update({ where: { id: loanId }, data: { status: "ACTIVE" } });
    if (loan.orderId) await tx.order.update({ where: { id: loan.orderId }, data: { isPaid: false } });
    return "reopened";
  }
  return null;
}

// ─── Overdue ─────────────────────────────────────────────────────────────────

/**
 * Marks installments of active loans as overdue once their due date plus the
 * loan's grace period has passed, and applies the loan's late fee once.
 * Safe to call often: each installment is only changed the first time.
 * Returns the number of installments newly marked overdue.
 */
export async function markOverdueInstallments({ loanId } = {}, db = prisma) {
  const candidates = await db.installmentPayment.findMany({
    where: {
      status: { in: ["UNPAID", "PARTIAL"] },
      dueDate: { lt: startOfDay() },
      loanApplication: { status: "ACTIVE", ...(loanId ? { id: loanId } : {}) },
    },
    include: {
      loanApplication: { select: { lateFee: true, gracePeriodDays: true } },
    },
  });

  let marked = 0;
  for (const installment of candidates) {
    const loan = installment.loanApplication;
    if (!isPastGrace(installment.dueDate, loan.gracePeriodDays)) continue;

    const lateFee = installment.lateFee > 0 ? installment.lateFee : f2(loan.lateFee || 0);
    const remainingAmount = installmentDue({ ...installment, lateFee });
    // Conditional update: a payment recorded at this very moment wins.
    const { count } = await db.installmentPayment.updateMany({
      where: {
        id: installment.id,
        status: { in: ["UNPAID", "PARTIAL"] },
        paidAmount: installment.paidAmount,
      },
      data: { status: "OVERDUE", lateFee, remainingAmount },
    });
    marked += count;
  }
  return marked;
}

/**
 * Cancels approved loans whose down payment window has closed without any
 * payment, and returns their reserved stock. Returns the cancelled loans.
 */
export async function expireUnpaidApprovals(db = prisma) {
  const lapsed = await db.loanApplication.findMany({
    where: {
      status: "DOWN_PAYMENT_PENDING",
      downPaymentPaid: { lte: 0 },
      downPaymentDueAt: { lt: new Date() },
    },
    select: { id: true },
  });

  const cancelled = [];
  for (const { id } of lapsed) {
    const result = await db.$transaction(async (tx) => {
      const loan = await lockLoan(tx, id);
      if (!loan || loan.status !== "DOWN_PAYMENT_PENDING" || loan.downPaymentPaid > 0) return null;

      await releaseLoanStock(tx, loan, "lapsed (down payment not received)");
      await tx.installmentPayment.deleteMany({ where: { loanApplicationId: id } });
      await writeLoanAudit(tx, {
        loanId: id,
        action: "auto_cancel",
        details: { reason: "Down payment not received in time" },
      });
      return tx.loanApplication.update({
        where: { id },
        data: {
          status: "CANCELLED",
          cancelledAt: new Date(),
          cancelReason: "Down payment was not received in time",
        },
        include: {
          user: { select: { email: true, name: true } },
          product: { select: { name: true } },
        },
      });
    });
    if (result) cancelled.push(result);
  }
  return cancelled;
}

// ─── Output shaping ──────────────────────────────────────────────────────────

const INTERNAL_FIELDS = [
  "productBuyingPrice",
  "productProfit",
  "interestProfit",
  "expectedProfit",
  "adminNote",
  "stockReserved",
  "auditLogs",
];

/**
 * A loan as its owner may see it: business figures and staff notes removed,
 * and the national ID masked.
 */
export function toCustomerLoan(loan) {
  if (!loan) return loan;
  const safe = { ...loan };
  for (const field of INTERNAL_FIELDS) delete safe[field];
  safe.nidNumber = loan.nidLast4
    ? `${"•".repeat(6)}${loan.nidLast4}`
    : maskValue(decryptField(loan.nidNumber));
  return safe;
}

// A loan for staff: the national ID is decrypted for verification.
export function toStaffLoan(loan) {
  if (!loan) return loan;
  return { ...loan, nidNumber: decryptField(loan.nidNumber) };
}

// Profit figures saved on the loan when it is approved.
export function loanProfit({ productPrice, buyingPrice, totalPayable }) {
  const interestProfit = f2(Number(totalPayable) - Number(productPrice));
  const hasCost = Number(buyingPrice) > 0;
  const productProfit = hasCost ? f2(Number(productPrice) - Number(buyingPrice)) : 0;
  return {
    productBuyingPrice: f2(buyingPrice || 0),
    productProfit,
    interestProfit,
    expectedProfit: f2(productProfit + interestProfit),
  };
}
