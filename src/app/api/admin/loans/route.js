/**
 * File: app/api/admin/loans/route.js
 *
 * GET /api/admin/loans
 *
 * Paginated, filterable list of all loan applications.
 * Includes per-loan totalCollected and global KPI stats.
 *
 * Query params:
 *   status    — LoanStatus enum value or "ALL" (default "ALL")
 *   search    — searches user name, email, NID number, product name
 *   page      — page number, default 1
 *   limit     — results per page, default 20, max 50
 *   sortBy    — field name, default "appliedAt"
 *   sortOrder — "asc" | "desc", default "desc"
 *
 * Response shape:
 *   {
 *     loans:      LoanApplication[] (each with totalCollected attached),
 *     pagination: { total, page, limit, totalPages },
 *     stats: {
 *       [LoanStatus]: { count, totalLoanAmount, totalPayable },
 *       _global: { totalCollected, totalOutstanding, totalDisbursed }
 *     }
 *   }
 */

import { NextResponse }   from "next/server";
import { getCurrentUser } from "@/lib/user";
import { DISBURSED_STATUSES } from "@/lib/loan-plans";
import { prisma }         from "@/lib/prisma";
import { collectedTotal, isAdminUser } from "@/lib/loan-utils";
import { markOverdueInstallments, toStaffLoan } from "@/lib/loan-service";

const LOAN_STATUSES = [
  "PENDING", "REVIEWING", "APPROVED", "REJECTED",
  "DOWN_PAYMENT_PENDING", "ACTIVE", "COMPLETED", "CANCELLED",
];
// Only sort on known columns; anything else would make Prisma throw.
const SORTABLE = ["appliedAt", "approvedAt", "loanAmount", "totalPayable", "monthlyEmi", "status", "productPrice"];

// ─── GET /api/admin/loans ─────────────────────────────────────────────────────

export async function GET(req) {
  try {
    // ── Auth ──
    const current = await getCurrentUser();
    if (!isAdminUser(current))
      return NextResponse.json({ error: "Forbidden." }, { status: 403 });

    const { searchParams } = new URL(req.url);
    const requested = searchParams.get("status") || "ALL";
    const status    = LOAN_STATUSES.includes(requested) ? requested : "ALL";
    const search    = (searchParams.get("search") || "").trim().slice(0, 100);
    const page      = Math.max(1, parseInt(searchParams.get("page")) || 1);
    const limit     = Math.min(50, Math.max(1, parseInt(searchParams.get("limit")) || 20));
    const sortBy    = SORTABLE.includes(searchParams.get("sortBy")) ? searchParams.get("sortBy") : "appliedAt";
    const sortOrder = searchParams.get("sortOrder") === "asc" ? "asc" : "desc";
    const skip      = (page - 1) * limit;

    // Keeps the overdue counts on the list current between daily job runs.
    await markOverdueInstallments();

    // ── Where clause ──
    const where = {
      ...(status && status !== "ALL" ? { status } : {}),
      ...(search.trim()
        ? {
            OR: [
              { user:    { name:  { contains: search } } },
              { user:    { email: { contains: search } } },
              // The full NID is encrypted, so it is searched by its last 4 digits.
              ...(/^\d{4}$/.test(search) ? [{ nidLast4: search }] : []),
              { applicantName:     { contains: search } },
              { product: { name:   { contains: search } } },
            ],
          }
        : {}),
    };

    // ── Parallel queries ──
    const [loans, total, rawStats, globalPayments, globalRefunds] = await Promise.all([
      // Paginated loan list
      prisma.loanApplication.findMany({
        where,
        skip,
        take:    limit,
        orderBy: { [sortBy]: sortOrder },
        include: {
          user:    { select: { id: true, name: true, email: true, image: true } },
          product: { select: { id: true, name: true, mainImage: true, slug: true } },
          installments: {
            select: {
              id: true, status: true, amount: true,
              paidAmount: true, remainingAmount: true, lateFee: true,
            },
          },
          payments: {
            where:  { status: "SUCCESS" },
            select: { amount: true, status: true, paymentType: true },
          },
          _count: { select: { payments: true, documents: true } },
        },
      }),

      // Total count for pagination
      prisma.loanApplication.count({ where }),

      // Per-status KPI stats (always unfiltered for global overview)
      prisma.loanApplication.groupBy({
        by:    ["status"],
        _count: { id: true },
        _sum:   { loanAmount: true, totalPayable: true },
      }),

      // Global total collected from all SUCCESS payments
      prisma.loanPayment.aggregate({
        where:  { status: "SUCCESS", paymentType: { not: "REFUND" } },
        _sum:   { amount: true },
      }),

      // Refunds are taken off the collected total
      prisma.loanPayment.aggregate({
        where:  { status: "SUCCESS", paymentType: "REFUND" },
        _sum:   { amount: true },
      }),
    ]);

    // ── Attach totalCollected to each loan ──
    const loansWithCollected = loans.map((l) => {
      const totalCollected = collectedTotal(l.payments || []);
      const totalOutstanding = (l.installments || []).reduce(
        (sum, i) => sum + (i.remainingAmount || 0),
        0
      );
      // Remove raw payments array from response (already aggregated)
      const { payments: _p, ...rest } = toStaffLoan(l);
      return {
        ...rest,
        totalCollected:   parseFloat(totalCollected.toFixed(2)),
        totalOutstanding: parseFloat(totalOutstanding.toFixed(2)),
      };
    });

    // ── Build per-status stat map ──
    const stats = {};
    for (const s of rawStats) {
      stats[s.status] = {
        count:           s._count.id,
        totalLoanAmount: parseFloat((s._sum.loanAmount  || 0).toFixed(2)),
        totalPayable:    parseFloat((s._sum.totalPayable || 0).toFixed(2)),
      };
    }

    // ── Global financial summary ──
    // Only loans that were approved count as disbursed.
    const totalDisbursed  = rawStats
      .filter((s) => DISBURSED_STATUSES.includes(s.status))
      .reduce((a, s) => a + (s._sum.loanAmount || 0), 0);
    const totalCollectedGlobal =
      (globalPayments._sum.amount || 0) - (globalRefunds._sum.amount || 0);

    stats._global = {
      totalDisbursed:   parseFloat(totalDisbursed.toFixed(2)),
      totalCollected:   parseFloat(totalCollectedGlobal.toFixed(2)),
    };

    return NextResponse.json({
      loans:      loansWithCollected,
      pagination: { total, page, limit, totalPages: Math.ceil(total / limit) },
      stats,
    });
  } catch (err) {
    console.error("[GET /api/admin/loans]", err);
    return NextResponse.json({ error: "Internal server error." }, { status: 500 });
  }
}