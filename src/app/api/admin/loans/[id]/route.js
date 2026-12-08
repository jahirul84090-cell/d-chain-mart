/**
 * File: app/api/admin/loans/[id]/route.js
 */

import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/user";
import { prisma } from "@/lib/prisma";
import {
  isAdminUser,
  calcFlatProductPriceEmi,
  collectedTotal,
  f2,
} from "@/lib/loan-utils";
import { withSignedDocuments } from "@/lib/loan-documents";
import { MAX_INTEREST_PCT, MAX_TENURE_MONTHS } from "@/lib/loan-plans";
import { cleanText } from "@/lib/sanitize";
import { markOverdueInstallments, toStaffLoan, writeLoanAudit } from "@/lib/loan-service";

const LOAN_INCLUDE = {
  user: {
    select: {
      id: true,
      name: true,
      email: true,
      image: true,
      createdAt: true,
      addresses: {
        take: 1,
        orderBy: { isDefault: "desc" },
      },
    },
  },
  product: {
    select: {
      id: true,
      name: true,
      mainImage: true,
      slug: true,
      price: true,
      category: {
        select: { name: true },
      },
    },
  },
  order: {
    select: {
      id: true,
      transactionNumber: true,
      status: true,
      isPaid: true,
    },
  },
  installments: {
    orderBy: { installmentNo: "asc" },
  },
  documents: true,
  auditLogs: {
    orderBy: { createdAt: "desc" },
    take: 50,
  },
  payments: {
    orderBy: { createdAt: "desc" },
    include: {
      installment: {
        select: {
          installmentNo: true,
          dueDate: true,
          amount: true,
        },
      },
    },
  },
};

function enrichLoan(loan) {
  // Successful payments minus refunds.
  const totalCollected = collectedTotal(loan.payments || []);

  const totalOutstanding = (loan.installments || []).reduce(
    (sum, installment) => sum + Number(installment.remainingAmount || 0),
    0
  );

  let applicantMeta = null;

  try {
    if (loan.customerNote && loan.customerNote.startsWith("{")) {
      applicantMeta = JSON.parse(loan.customerNote);
    }
  } catch {
    applicantMeta = null;
  }

  return {
    ...loan,
    totalCollected: f2(totalCollected),
    totalOutstanding: f2(totalOutstanding),
    applicantMeta,
  };
}

export async function GET(req, { params }) {
  try {
    const current = await getCurrentUser();

    if (!isAdminUser(current)) {
      return NextResponse.json({ error: "Forbidden." }, { status: 403 });
    }

    const { id } = await params;

    let loan = await prisma.loanApplication.findUnique({
      where: { id },
      include: LOAN_INCLUDE,
    });

    if (!loan) {
      return NextResponse.json({ error: "Loan not found." }, { status: 404 });
    }

    // Normally done by the daily job; done here too so the page is always current.
    const marked = await markOverdueInstallments({ loanId: id });
    if (marked > 0) {
      loan = await prisma.loanApplication.findUnique({
        where: { id },
        include: LOAN_INCLUDE,
      });
    }

    return NextResponse.json({
      loan: withSignedDocuments(enrichLoan(toStaffLoan(loan))),
    });
  } catch (err) {
    console.error("[GET /api/admin/loans/[id]]", err);

    return NextResponse.json(
      { error: "Internal server error." },
      { status: 500 }
    );
  }
}

export async function PATCH(req, { params }) {
  try {
    const current = await getCurrentUser();

    if (!isAdminUser(current)) {
      return NextResponse.json({ error: "Forbidden." }, { status: 403 });
    }

    const { id } = await params;

    const body = await req.json().catch(() => ({}));

    const { interestRate, tenureMonths, lateFee, gracePeriodDays } = body;

    const loan = await prisma.loanApplication.findUnique({
      where: { id },
    });

    if (!loan) {
      return NextResponse.json({ error: "Loan not found." }, { status: 404 });
    }

    if (!["PENDING", "REVIEWING"].includes(loan.status)) {
      return NextResponse.json(
        { error: `Cannot edit a loan with status: ${loan.status}.` },
        { status: 400 }
      );
    }

    const data = {};

    if (body.adminNote !== undefined) {
      data.adminNote = cleanText(body.adminNote, 1000) || null;
    }

    if (lateFee !== undefined) {
      const fee = Number(lateFee);
      if (!Number.isFinite(fee) || fee < 0 || fee > 100000) {
        return NextResponse.json({ error: "Late fee must be 0 or more." }, { status: 400 });
      }
      data.lateFee = f2(fee);
    }

    if (gracePeriodDays !== undefined) {
      const days = Number(gracePeriodDays);
      if (!Number.isInteger(days) || days < 0 || days > 60) {
        return NextResponse.json(
          { error: "Grace period must be a whole number of days between 0 and 60." },
          { status: 400 }
        );
      }
      data.gracePeriodDays = days;
    }

    if (interestRate !== undefined || tenureMonths !== undefined) {
      const rate = Number(interestRate ?? loan.interestRate);
      const tenure = Number(tenureMonths ?? loan.tenureMonths);

      if (!Number.isInteger(tenure) || tenure < 1 || tenure > MAX_TENURE_MONTHS) {
        return NextResponse.json(
          { error: `Plan length must be between 1 and ${MAX_TENURE_MONTHS} months.` },
          { status: 400 }
        );
      }

      if (!Number.isFinite(rate) || rate < 0 || rate > MAX_INTEREST_PCT) {
        return NextResponse.json(
          { error: `Interest rate must be between 0 and ${MAX_INTEREST_PCT}%.` },
          { status: 400 }
        );
      }

      const result = calcFlatProductPriceEmi(
        Number(loan.productPrice),
        Number(loan.downPayment),
        rate,
        tenure
      );

      Object.assign(data, {
        interestRate: rate,
        tenureMonths: tenure,
        monthlyEmi: result.monthlyEmi,
        totalPayable: result.totalPayable,
      });
    }

    const updated = await prisma.$transaction(async (tx) => {
      await writeLoanAudit(tx, {
        loanId: id,
        actor: current,
        action: "edit_terms",
        details: { changes: data },
      });
      return tx.loanApplication.update({
        where: { id },
        data: { ...data, status: "REVIEWING" },
      });
    });

    return NextResponse.json({
      message: "Loan updated.",
      loan: updated,
    });
  } catch (err) {
    console.error("[PATCH /api/admin/loans/[id]]", err);

    return NextResponse.json(
      { error: "Internal server error." },
      { status: 500 }
    );
  }
}