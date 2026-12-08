import { NextResponse } from "next/server";
import { requireStaff } from "@/lib/authCheck";
import { prisma } from "@/lib/prisma";

export async function GET(req) {
  try {
    // Shop inventory is internal business data: staff only.
    const { user: current, response } = await requireStaff();
    if (response) return response;

    const { searchParams } = new URL(req.url);

    const monthParam = searchParams.get("month");
    const yearParam = searchParams.get("year");
    const productIdParam = searchParams.get("productId");

    const where = {
      ...(monthParam ? { month: Number.parseInt(monthParam, 10) } : {}),
      ...(yearParam ? { year: Number.parseInt(yearParam, 10) } : {}),
      ...(productIdParam ? { productId: productIdParam } : {}),
    };

    // A shop builds up thousands of sales, so the list is paged. Passing no
    // page returns the first one; the totals below still cover the whole
    // filtered period, not just the page on screen.
    const page = Math.max(1, Number.parseInt(searchParams.get("page"), 10) || 1);
    const limit = Math.min(
      200,
      Math.max(1, Number.parseInt(searchParams.get("limit"), 10) || 20)
    );

    const [sales, total] = await Promise.all([
      prisma.inventorySale.findMany({
        where,
        include: {
          product: {
            select: {
              id: true,
              brandName: true,
              model: true,
              variant: true,
            },
          },
        },
        orderBy: {
          createdAt: "desc",
        },
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.inventorySale.count({ where }),
    ]);

    const enriched = sales.map((sale) => {
      const revenue = sale.sellPrice * sale.qty;
      const cost = sale.buyPrice * sale.qty;

      const margin =
        sale.buyPrice > 0
          ? Number((((sale.sellPrice - sale.buyPrice) / sale.buyPrice) * 100).toFixed(2))
          : 0;

      return {
        ...sale,
        revenue: Number(revenue.toFixed(2)),
        cost: Number(cost.toFixed(2)),
        margin,
      };
    });

    // Totals are for the whole period the filters describe, so they are read
    // from every matching row rather than the page. Only the four numbers the
    // sums need are selected, which keeps this cheap next to the paged query.
    const forTotals = await prisma.inventorySale.findMany({
      where,
      select: { qty: true, sellPrice: true, buyPrice: true, profit: true },
    });

    const totals = {
      revenue: Number(
        forTotals.reduce((sum, s) => sum + s.sellPrice * s.qty, 0).toFixed(2)
      ),
      cost: Number(
        forTotals.reduce((sum, s) => sum + s.buyPrice * s.qty, 0).toFixed(2)
      ),
      profit: Number(forTotals.reduce((sum, s) => sum + s.profit, 0).toFixed(2)),
      units: forTotals.reduce((sum, s) => sum + s.qty, 0),
      count: forTotals.length,
    };

    return NextResponse.json({
      sales: enriched,
      totals,
      page,
      pageSize: limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    });
  } catch (error) {
    console.error("[GET /api/admin/inventory/sales]", error);

    return NextResponse.json(
      { error: "Internal server error." },
      { status: 500 }
    );
  }
}

export async function POST(req) {
  try {
    // Shop inventory is internal business data: staff only.
    const { user: current, response } = await requireStaff();
    if (response) return response;

    const body = await req.json().catch(() => ({}));

    const { productId, qty, sellPrice, month, year, note } = body;

    if (!productId) {
      return NextResponse.json(
        { error: "productId is required." },
        { status: 400 }
      );
    }

    const q = Number.parseInt(qty, 10);
    const sp = Number.parseFloat(sellPrice);
    const m = Number.parseInt(month, 10);
    const y = Number.parseInt(year, 10);

    if (Number.isNaN(q) || q <= 0) {
      return NextResponse.json(
        { error: "qty must be a positive integer." },
        { status: 400 }
      );
    }

    if (Number.isNaN(sp) || sp <= 0) {
      return NextResponse.json(
        { error: "sellPrice must be a positive number." },
        { status: 400 }
      );
    }

    if (Number.isNaN(m) || m < 1 || m > 12) {
      return NextResponse.json(
        { error: "month must be between 1 and 12." },
        { status: 400 }
      );
    }

    if (Number.isNaN(y) || y < 2000 || y > 2100) {
      return NextResponse.json(
        { error: "year must be a valid 4-digit year." },
        { status: 400 }
      );
    }

    const product = await prisma.inventoryProduct.findUnique({
      where: { id: productId },
    });

    if (!product) {
      return NextResponse.json(
        { error: "Product not found." },
        { status: 404 }
      );
    }

    if (!product.isActive) {
      return NextResponse.json(
        { error: "Product is inactive." },
        { status: 400 }
      );
    }

    const profit = Number(((sp - product.buyPrice) * q).toFixed(2));

    // Stock is taken with a conditional update inside the transaction, so two
    // sales recorded at the same moment cannot both use the last units.
    const sale = await prisma.$transaction(async (tx) => {
      const taken = await tx.inventoryProduct.updateMany({
        where: { id: productId, isActive: true, stock: { gte: q } },
        data: { stock: { decrement: q } },
      });
      if (taken.count === 0) return null;

      return tx.inventorySale.create({
        data: {
          productId,
          ownerId: current.id,
          qty: q,
          sellPrice: sp,
          buyPrice: product.buyPrice,
          profit,
          month: m,
          year: y,
          note: String(note ?? "").trim().slice(0, 255) || null,
        },
        include: {
          product: {
            select: {
              id: true,
              brandName: true,
              model: true,
              variant: true,
            },
          },
        },
      });
    });

    if (!sale) {
      return NextResponse.json(
        {
          error: `Insufficient stock. Available: ${product.stock}, requested: ${q}.`,
        },
        { status: 400 }
      );
    }

    return NextResponse.json(
      {
        message: "Sale recorded successfully.",
        sale: {
          ...sale,
          revenue: Number((sp * q).toFixed(2)),
          cost: Number((product.buyPrice * q).toFixed(2)),
          margin:
            product.buyPrice > 0
              ? Number((((sp - product.buyPrice) / product.buyPrice) * 100).toFixed(2))
              : 0,
        },
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("[POST /api/admin/inventory/sales]", error);

    return NextResponse.json(
      { error: "Internal server error." },
      { status: 500 }
    );
  }
}