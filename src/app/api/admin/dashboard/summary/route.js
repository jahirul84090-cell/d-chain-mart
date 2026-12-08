import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { subDays } from "date-fns";
import { requireAuthenticatedUser } from "@/lib/authCheck";
import { getRevenue } from "@/lib/revenue";

const LOW_STOCK_THRESHOLD = 5;
const PERIOD_DAYS = { "7days": 7, "15days": 15, "1month": 30 };

// GET /api/admin/dashboard/summary?period=7days|15days|1month|all-time
// Totals are calculated by the database, so the response stays small and
// fast however many orders the store has.
export async function GET(request) {
  const authCheck = await requireAuthenticatedUser(request);

  if (authCheck) return authCheck;
  try {
    const { searchParams } = new URL(request.url);
    const days = PERIOD_DAYS[searchParams.get("period")];
    const inPeriod = days ? { createdAt: { gte: subDays(new Date(), days) } } : {};
    const live = { ...inPeriod, status: { not: "CANCELLED" } };

    const [
      revenue,
      totalOrders,
      cancelledOrders,
      profit,
      recentOrders,
      topSold,
      totalProducts,
      totalUsers,
      lowStockProducts,
    ] = await Promise.all([
      // Money actually received: paid orders plus EMI payments collected.
      getRevenue(inPeriod.createdAt),
      prisma.order.count({ where: inPeriod }),
      prisma.order.count({ where: { ...inPeriod, status: "CANCELLED" } }),
      prisma.orderItem.aggregate({
        where: { order: { ...live, isPaid: true } },
        _sum: { totalProfit: true },
      }),
      prisma.order.findMany({
        where: inPeriod,
        include: {
          user: { select: { name: true } },
          items: { select: { id: true, quantity: true, pricePaid: true, productSnapshot: true } },
        },
        orderBy: { createdAt: "desc" },
        take: 5,
      }),
      prisma.orderItem.groupBy({
        by: ["productId"],
        where: { order: live },
        _sum: { quantity: true },
        orderBy: { _sum: { quantity: "desc" } },
        take: 1,
      }),
      prisma.product.count(),
      // Customer accounts (staff excluded).
      prisma.user.count({ where: { role: "USER" } }),
      prisma.product.findMany({
        where: { isActive: true, stockAmount: { lte: LOW_STOCK_THRESHOLD } },
        select: { id: true, name: true, slug: true, stockAmount: true, mainImage: true },
        orderBy: { stockAmount: "asc" },
        take: 20,
      }),
    ]);

    let topSellingProduct = null;
    if (topSold.length > 0) {
      const product = await prisma.product.findUnique({
        where: { id: topSold[0].productId },
        select: { id: true, name: true, mainImage: true },
      });
      if (product) {
        topSellingProduct = {
          id: product.id,
          name: product.name,
          // Kept as { url } for the dashboard card.
          image: { url: product.mainImage },
          quantitySold: topSold[0]._sum.quantity || 0,
        };
      }
    }

    return NextResponse.json({
      orders: recentOrders,
      metrics: {
        totalRevenue: revenue.totalRevenue,
        orderRevenue: revenue.orderRevenue,
        emiRevenue: revenue.emiRevenue,
        pendingRevenue: revenue.pendingRevenue,
        totalProfit: profit._sum.totalProfit || 0,
        totalOrders,
        cancelledOrders,
        totalProducts,
        totalUsers,
      },
      topSellingProduct,
      lowStockProducts,
    });
  } catch (error) {
    console.error("API error:", error);
    return NextResponse.json({ error: "Failed to fetch dashboard data." }, { status: 500 });
  }
}
