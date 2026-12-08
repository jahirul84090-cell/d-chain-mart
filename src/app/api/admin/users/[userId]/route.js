import { requireAuthenticatedUser } from "@/lib/authCheck";
import { prisma } from "@/lib/prisma";
import { NextResponse } from "next/server";

export async function GET(request, { params }) {
  try {
    const authCheck = await requireAuthenticatedUser(request);

    if (authCheck) return authCheck;

    // Next 15 passes params as a promise to route handlers.
    const { userId } = await params;
    const { searchParams } = new URL(request.url);
    const page = parseInt(searchParams.get("page")) || 1;
    const pageSize = parseInt(searchParams.get("pageSize")) || 10;
    const skip = (page - 1) * pageSize;

    if (!userId) {
      return NextResponse.json({ error: "Missing userId" }, { status: 400 });
    }

    // Aggregated over every order, not just the page being displayed.
    //
    // The client summed the ten orders it had been sent and presented the
    // result as the customer's lifetime value, then divided that by the
    // all-time order count to get an average — so both figures were wrong for
    // anyone with more than one page of history, and wrong by a different
    // amount on every page. A SUM belongs in the database.
    const [totalOrders, orderTotals] = await Promise.all([
      prisma.order.count({ where: { userId } }),
      prisma.order.aggregate({
        where: { userId },
        _sum: { orderTotal: true },
        _avg: { orderTotal: true },
      }),
    ]);

    const lifetimeValue = orderTotals._sum.orderTotal ?? 0;
    const averageOrderValue = orderTotals._avg.orderTotal ?? 0;

    const targetUser = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        name: true,
        role: true,
        createdAt: true,
        updatedAt: true,
        orders: {
          select: {
            id: true,
            orderTotal: true,
            status: true,
            createdAt: true,
            updatedAt: true,
            shippingAddress: {
              select: { street: true, city: true, country: true },
            },
            items: {
              select: {
                id: true,
                productId: true,
                quantity: true,
                pricePaid: true,
                productSnapshot: true,
              },
            },
          },
          orderBy: { createdAt: "desc" },
          skip: skip,
          take: pageSize,
        },
      },
    });

    if (!targetUser) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    return NextResponse.json(
      { user: targetUser, totalOrders, lifetimeValue, averageOrderValue },
      { status: 200 }
    );
  } catch (error) {
    console.error("Error fetching user details:", error);
    return NextResponse.json(
      { error: "Failed to fetch user details: " + error.message },
      { status: 500 }
    );
  }
}
