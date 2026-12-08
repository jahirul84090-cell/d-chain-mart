/**
 * File: app/api/loans/apply/route.js
 *
 * POST /api/loans/apply  — Submit loan application (auth required)
 * GET  /api/loans/apply  — List current user's own applications
 */

import { NextResponse, after } from "next/server";
import { getCurrentUser } from "@/lib/user";
import { prisma } from "@/lib/prisma";
import {
  calcFlatProductPriceEmi,
  validateDownPayment,
  f2,
} from "@/lib/loan-utils";
import { sendLoanEmail } from "@/lib/loan-email";
import {
  MAX_OPEN_LOANS_PER_USER,
  OPEN_LOAN_STATUSES,
  getActiveLoanSettings,
} from "@/lib/loan-plans";
import { isOwnLoanDocumentUrl } from "@/lib/loan-documents";
import { encryptField } from "@/lib/field-crypto";
import { cleanText } from "@/lib/sanitize";
import { limitRequest } from "@/lib/rate-limit";
import { parseOptions } from "@/lib/product-options";
import { toCustomerLoan } from "@/lib/loan-service";

const LOAN_STATUSES = [
  "PENDING", "REVIEWING", "APPROVED", "REJECTED",
  "DOWN_PAYMENT_PENDING", "ACTIVE", "COMPLETED", "CANCELLED",
];
const REQUIRED_DOC_TYPES = ["nid_front", "nid_back", "selfie", "nominee_photo"];

const DOC_TYPE_MAP = {
  nid_front: "NID_FRONT",
  nid_back: "NID_BACK",
  selfie: "SELFIE",
  nominee_photo: "NOMINEE_PHOTO",
};

const DOC_TITLES = {
  nid_front: "NID front",
  nid_back: "NID back",
  selfie: "Selfie",
  nominee_photo: "Nominee photo",
};

const bad = (error, status = 400) => NextResponse.json({ error }, { status });

export async function POST(req) {
  try {
    const current = await getCurrentUser();

    if (!current) {
      return bad("Unauthorized. Please sign in.", 401);
    }

    const limited = limitRequest(req, "loan-apply", {
      key: current.id,
      limit: 5,
      windowMs: 24 * 60 * 60 * 1000,
      message: "You have submitted several applications today. Please try again tomorrow.",
    });
    if (limited) return limited;

    const body = await req.json().catch(() => ({}));
    const { productId, downPayment, tenureMonths, monthlyIncome, documents } = body;

    // Free-text fields are trimmed and capped so nothing oversized is stored.
    const nidNumber = String(body.nidNumber ?? "").trim();
    const jobType = cleanText(body.jobType, 80);
    const customerNote = cleanText(body.customerNote, 1000) || null;
    const applicantName = cleanText(body.applicantName, 100);
    const applicantAddress = cleanText(body.applicantAddress, 300);
    const nomineeName = cleanText(body.nomineeName, 100);
    const nomineeRelation = cleanText(body.nomineeRelation, 50);
    const nomineePhone = String(body.nomineePhone ?? "").trim();
    const nomineeAddress = cleanText(body.nomineeAddress, 300);

    const missing = [];

    if (!productId) missing.push("product");
    if (!downPayment) missing.push("down payment");
    if (!tenureMonths) missing.push("plan length");
    if (!nidNumber) missing.push("NID number");
    if (!monthlyIncome) missing.push("monthly income");
    if (!jobType) missing.push("occupation");
    if (!applicantName) missing.push("your name");
    if (!applicantAddress) missing.push("your address");
    if (!nomineeName) missing.push("nominee name");
    if (!nomineeRelation) missing.push("nominee relation");
    if (!nomineePhone) missing.push("nominee phone");
    if (!nomineeAddress) missing.push("nominee address");

    if (missing.length) {
      return bad(`Missing required fields: ${missing.join(", ")}.`);
    }

    const setting = await getActiveLoanSettings(prisma);
    const allowedTenures = Object.keys(setting.planRates).map(Number);
    const tenure = Number(tenureMonths);

    if (!allowedTenures.includes(tenure)) {
      return bad(`Invalid plan length. Available: ${allowedTenures.join(", ")} months.`);
    }

    if (!/^\d{10}$|^\d{17}$/.test(nidNumber)) {
      return bad("NID must be exactly 10 or 17 digits.");
    }

    const income = Number(monthlyIncome);

    if (!Number.isFinite(income) || income <= 0 || income > 100000000) {
      return bad("Monthly income must be a positive amount.");
    }

    if (applicantName.length < 3) return bad("Applicant name must be at least 3 characters.");
    if (applicantAddress.length < 10) return bad("Applicant address must be at least 10 characters.");
    if (nomineeName.length < 3) return bad("Nominee name must be at least 3 characters.");
    if (nomineeRelation.length < 2) return bad("Nominee relation is required.");
    if (!/^01[3-9]\d{8}$/.test(nomineePhone)) {
      return bad("Nominee phone must be a valid BD mobile number (01XXXXXXXXX).");
    }
    if (nomineeAddress.length < 10) return bad("Nominee address must be at least 10 characters.");

    if (!Array.isArray(documents) || documents.length === 0) {
      return bad(`All documents required: ${REQUIRED_DOC_TYPES.join(", ")}.`);
    }
    if (documents.length > REQUIRED_DOC_TYPES.length) {
      return bad("Please upload each document once.");
    }

    const submittedTypes = documents.map((doc) => String(doc?.type || "").toLowerCase());
    const missingDocs = REQUIRED_DOC_TYPES.filter((type) => !submittedTypes.includes(type));

    if (missingDocs.length) {
      return bad(`Missing documents: ${missingDocs.join(", ")}.`);
    }
    if (new Set(submittedTypes).size !== submittedTypes.length) {
      return bad("Please upload each document once.");
    }

    for (const doc of documents) {
      const type = String(doc?.type || "").toLowerCase();

      if (!REQUIRED_DOC_TYPES.includes(type)) {
        return bad("Invalid document type.");
      }

      // Only files this customer uploaded through /api/loans/upload are accepted.
      if (!isOwnLoanDocumentUrl(doc.url, current.id)) {
        return bad(`The ${DOC_TITLES[type]} photo could not be verified. Please upload it again.`);
      }
    }

    const product = await prisma.product.findFirst({
      where: { id: String(productId), isActive: true },
      select: {
        id: true,
        name: true,
        price: true,
        stockAmount: true,
        availableSizes: true,
        availableColors: true,
      },
    });

    if (!product) {
      return bad("Product not found or inactive.", 404);
    }

    if (Number(product.stockAmount || 0) <= 0) {
      return bad("This product is out of stock.");
    }

    // The chosen size/colour must be one the product actually offers.
    const sizes = parseOptions(product.availableSizes);
    const colors = parseOptions(product.availableColors);
    const selectedSize = sizes.length ? String(body.selectedSize || "") : null;
    const selectedColor = colors.length ? String(body.selectedColor || "") : null;
    if (sizes.length && !sizes.includes(selectedSize)) return bad("Please select a size.");
    if (colors.length && !colors.includes(selectedColor)) return bad("Please select a colour.");

    const dpErr = validateDownPayment(
      Number(downPayment),
      Number(product.price),
      setting.minDownPaymentPct
    );

    if (dpErr) {
      return bad(dpErr);
    }

    const dp = f2(downPayment);
    const loanAmount = f2(Number(product.price) - dp);

    if (loanAmount <= 0) {
      return bad("Loan amount must be greater than zero.");
    }

    const openLoans = await prisma.loanApplication.findMany({
      where: { userId: current.id, status: { in: OPEN_LOAN_STATUSES } },
      select: { productId: true },
    });

    if (openLoans.some((loan) => loan.productId === product.id)) {
      return bad("You already have an active loan for this product.", 409);
    }
    if (openLoans.length >= MAX_OPEN_LOANS_PER_USER) {
      return bad(
        `You can have up to ${MAX_OPEN_LOANS_PER_USER} EMI applications open at a time. Please complete or cancel one first.`,
        409
      );
    }

    const interestRate = setting.planRates[tenure];
    const loanCalc = calcFlatProductPriceEmi(Number(product.price), dp, interestRate, tenure);

    const loan = await prisma.loanApplication.create({
      data: {
        userId: current.id,
        productId: product.id,
        productPrice: Number(product.price),
        downPayment: dp,
        downPaymentPaid: 0,
        loanAmount,
        interestRate,
        tenureMonths: tenure,
        monthlyEmi: loanCalc.monthlyEmi,
        totalPayable: loanCalc.totalPayable,
        firstEmiDelayDays: setting.firstEmiDelayDays,
        gracePeriodDays: setting.gracePeriodDays,
        lateFee: setting.lateFee,
        selectedSize,
        selectedColor,
        // The national ID is stored encrypted; only the last 4 digits stay readable.
        nidNumber: encryptField(nidNumber),
        nidLast4: nidNumber.slice(-4),
        monthlyIncome: f2(income),
        jobType,
        customerNote,
        applicantName,
        applicantAddress,
        nomineeName,
        nomineeRelation,
        nomineePhone,
        nomineeAddress,
        status: "PENDING",

        documents: {
          create: documents.map((doc) => {
            const type = String(doc.type).toLowerCase();
            return { type: DOC_TYPE_MAP[type], url: doc.url, title: DOC_TITLES[type] };
          }),
        },
      },
      include: {
        user: { select: { email: true, name: true } },
        product: { select: { id: true, name: true, price: true, mainImage: true } },
      },
    });

    // Email after the response so the customer is not kept waiting on SMTP.
    after(async () => {
      try {
        await sendLoanEmail({ type: "APPLICATION_SUBMITTED", loan });
      } catch (emailError) {
        console.error("[LOAN_APPLICATION_EMAIL_ERROR]", emailError);
      }
    });

    return NextResponse.json(
      {
        message: "Loan application submitted successfully.",
        loan: {
          id: loan.id,
          status: loan.status,
          productName: loan.product.name,
          productPrice: loan.productPrice,
          downPayment: loan.downPayment,
          loanAmount: loan.loanAmount,
          interestRate: loan.interestRate,
          tenureMonths: loan.tenureMonths,
          monthlyEmi: loan.monthlyEmi,
          totalPayable: loan.totalPayable,
          appliedAt: loan.appliedAt,
        },
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("[POST /api/loans/apply]", err);

    return NextResponse.json({ error: "Internal server error." }, { status: 500 });
  }
}

export async function GET(req) {
  try {
    const current = await getCurrentUser();

    if (!current) {
      return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
    }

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
            id: true,
            name: true,
            mainImage: true,
            slug: true,
          },
        },
        installments: {
          select: {
            id: true,
            installmentNo: true,
            dueDate: true,
            amount: true,
            paidAmount: true,
            remainingAmount: true,
            status: true,
            lateFee: true,
          },
          orderBy: {
            installmentNo: "asc",
          },
        },
        documents: {
          select: {
            id: true,
            type: true,
            title: true,
          },
        },
        payments: {
          where: {
            status: "SUCCESS",
          },
          select: {
            amount: true,
          },
        },
      },
      orderBy: {
        appliedAt: "desc",
      },
    });

    return NextResponse.json({
      loans: loans.map((loan) => ({
        ...toCustomerLoan(loan),
        totalCollected: f2(
          loan.payments.reduce(
            (sum, payment) => sum + Number(payment.amount),
            0
          )
        ),
        payments: undefined,
      })),
    });
  } catch (err) {
    console.error("[GET /api/loans/apply]", err);

    return NextResponse.json(
      { error: "Internal server error." },
      { status: 500 }
    );
  }
}