import { requireAuthenticatedUser } from "@/lib/authCheck";
import { prisma } from "@/lib/prisma";
import { NextResponse } from "next/server";
import { getRevenue } from "@/lib/revenue";

const PERIOD_DAYS = { day: 1, week: 7, month: 30 };

// GET /api/admin/dashboard/orders?period=day|week|month
// Uses the same revenue rule as the dashboard summary (see src/lib/revenue.js).
export async function GET(request) {
  const authCheck = await requireAuthenticatedUser(request);

  if (authCheck) return authCheck;
  try {
    const { searchParams } = new URL(request.url);
    const days = PERIOD_DAYS[searchParams.get("period")] || 7;
    const startDate = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
    const inPeriod = { createdAt: { gte: startDate } };

    const [orders, paid, totalOrders] = await Promise.all([
      prisma.order.findMany({
        where: inPeriod,
        include: {
          user: { select: { name: true, email: true } },
          items: { select: { id: true, quantity: true, pricePaid: true, productSnapshot: true } },
        },
        orderBy: { createdAt: "desc" },
        take: 100,
      }),
      getRevenue(inPeriod.createdAt),
      prisma.order.count({ where: inPeriod }),
    ]);

    const { totalRevenue, orderRevenue, emiRevenue, paidOrders } = paid;

    return NextResponse.json({
      orders,
      metrics: {
        totalRevenue,
        totalOrders,
        orderRevenue,
        emiRevenue,
        averageOrderValue: paidOrders > 0 ? orderRevenue / paidOrders : 0,
      },
    });
  } catch (error) {
    console.error("API error:", error);
    return NextResponse.json({ error: "Failed to fetch orders." }, { status: 500 });
  }
}
