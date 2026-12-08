import { prisma } from "./prisma";

/**
 * Money received in a period, with one rule used by every dashboard figure:
 *
 *   orders — paid, not cancelled orders (EMI orders are left out here,
 *            because their money arrives through the loan)
 *   emi    — down payments, installments and late fees actually collected
 *            on loans, minus refunds
 *
 * `createdAt` is an optional Prisma date filter, e.g. { gte: someDate }.
 */
export async function getRevenue(createdAt) {
  const orderPeriod = createdAt ? { createdAt } : {};
  const paymentPeriod = createdAt ? { paidAt: createdAt } : {};
  const normalOrder = { ...orderPeriod, status: { not: "CANCELLED" }, loanApplications: { none: {} } };

  const [paid, unpaid, emiIn, emiRefunds] = await Promise.all([
    prisma.order.aggregate({
      where: { ...normalOrder, isPaid: true },
      _sum: { orderTotal: true },
      _count: { _all: true },
    }),
    prisma.order.aggregate({ where: { ...normalOrder, isPaid: false }, _sum: { orderTotal: true } }),
    prisma.loanPayment.aggregate({
      where: { ...paymentPeriod, status: "SUCCESS", paymentType: { not: "REFUND" } },
      _sum: { amount: true },
    }),
    prisma.loanPayment.aggregate({
      where: { ...paymentPeriod, status: "SUCCESS", paymentType: "REFUND" },
      _sum: { amount: true },
    }),
  ]);

  const orderRevenue = paid._sum.orderTotal || 0;
  const emiRevenue = (emiIn._sum.amount || 0) - (emiRefunds._sum.amount || 0);

  return {
    orderRevenue,
    emiRevenue,
    totalRevenue: orderRevenue + emiRevenue,
    pendingRevenue: unpaid._sum.orderTotal || 0,
    paidOrders: paid._count._all,
  };
}
