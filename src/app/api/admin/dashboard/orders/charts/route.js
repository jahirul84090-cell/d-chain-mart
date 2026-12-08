import { requireAuthenticatedUser } from "@/lib/authCheck";
import { prisma } from "@/lib/prisma";
import { NextResponse } from "next/server";

export async function GET(request) {
  const authCheck = await requireAuthenticatedUser(request);

  if (authCheck) return authCheck;
  try {
    const { searchParams } = new URL(request.url);
    const period = searchParams.get("period");

    const days = { day: 1, week: 7, month: 30 }[period] || 7;
    const startDate = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

    const orders = await prisma.order.findMany({
      where: {
        createdAt: {
          gte: startDate,
        },
        // Cancelled orders are not sales.
        status: { not: "CANCELLED" },
      },
      select: {
        createdAt: true,
        orderTotal: true,
      },
      orderBy: {
        createdAt: "asc",
      },
    });

    return NextResponse.json({ orders });
  } catch (error) {
    console.error("API error:", error);
    return NextResponse.json(
      { error: "Failed to fetch chart data." },
      { status: 500 }
    );
  }
}
