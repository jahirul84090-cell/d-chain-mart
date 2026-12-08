import { NextResponse } from "next/server";
import { requireStaff } from "@/lib/authCheck";
import { prisma } from "@/lib/prisma";

export async function GET(req) {
  try {
    // Shop inventory is internal business data: staff only.
    const { user: current, response } = await requireStaff();
    if (response) return response;

    const { searchParams } = new URL(req.url);
    const includeInactive = searchParams.get("includeInactive") === "true";
    const search = (searchParams.get("search") || "").trim().slice(0, 100);

    const where = {
      ...(includeInactive ? {} : { isActive: true }),
      ...(search
        ? {
            OR: [
              { brandName: { contains: search } },
              { model: { contains: search } },
              { variant: { contains: search } },
            ],
          }
        : {}),
    };

    // Paging is opt-in: the sale form needs every in-stock product for its
    // picker, so a call with no page parameter still returns the whole list.
    const pageParam = searchParams.get("page");
    const limitParam = searchParams.get("limit");
    const paged = pageParam !== null || limitParam !== null;
    const page = Math.max(1, Number.parseInt(pageParam, 10) || 1);
    const limit = Math.min(200, Math.max(1, Number.parseInt(limitParam, 10) || 20));

    const products = await prisma.inventoryProduct.findMany({
      where,
      include: {
        _count: {
          select: {
            sales: true,
          },
        },
        // Each product's own sales, read only for the rows being returned.
        // Before paging this pulled every sale in the shop on every load.
        sales: {
          select: {
            qty: true,
            profit: true,
            sellPrice: true,
            buyPrice: true,
          },
        },
      },
      orderBy: {
        createdAt: "desc",
      },
      ...(paged ? { skip: (page - 1) * limit, take: limit } : {}),
    });

    const enriched = products.map((p) => {
      const totalUnitsSold = p.sales.reduce((sum, sale) => sum + sale.qty, 0);

      const totalRevenue = p.sales.reduce(
        (sum, sale) => sum + sale.sellPrice * sale.qty,
        0
      );

      const totalCost = p.sales.reduce(
        (sum, sale) => sum + sale.buyPrice * sale.qty,
        0
      );

      const totalProfit = p.sales.reduce(
        (sum, sale) => sum + sale.profit,
        0
      );

      const stockValue = p.buyPrice * p.stock;

      const margin =
        p.buyPrice > 0
          ? Number((((p.sellPrice - p.buyPrice) / p.buyPrice) * 100).toFixed(2))
          : 0;

      return {
        id: p.id,
        brandName: p.brandName,
        model: p.model,
        variant: p.variant,
        buyPrice: p.buyPrice,
        sellPrice: p.sellPrice,
        stock: p.stock,
        isActive: p.isActive,
        createdAt: p.createdAt,
        updatedAt: p.updatedAt,
        margin,
        stockValue,
        totalUnitsSold,
        totalRevenue: Number(totalRevenue.toFixed(2)),
        totalCost: Number(totalCost.toFixed(2)),
        totalProfit: Number(totalProfit.toFixed(2)),
        salesCount: p._count.sales,
      };
    });

    if (!paged) {
      return NextResponse.json({ products: enriched });
    }

    // The four figures above the list describe the whole catalogue the
    // filters match, not the page on screen, so they are read separately.
    const [total, shelf, soldProfit] = await Promise.all([
      prisma.inventoryProduct.count({ where }),
      prisma.inventoryProduct.findMany({
        where,
        select: { buyPrice: true, sellPrice: true, stock: true },
      }),
      prisma.inventorySale.aggregate({
        where: { product: where },
        _sum: { profit: true },
      }),
    ]);

    const totals = {
      products: total,
      units: shelf.reduce((sum, p) => sum + p.stock, 0),
      stockAtCost: Number(
        shelf.reduce((sum, p) => sum + p.buyPrice * p.stock, 0).toFixed(2)
      ),
      stockAtRetail: Number(
        shelf.reduce((sum, p) => sum + p.sellPrice * p.stock, 0).toFixed(2)
      ),
      profitFromSales: Number((soldProfit._sum.profit || 0).toFixed(2)),
    };

    return NextResponse.json({
      products: enriched,
      totals,
      page,
      pageSize: limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    });
  } catch (error) {
    console.error("[GET /api/admin/inventory/products]", error);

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

    const { buyPrice, sellPrice, stock } = body;
    const text = (value) => String(value ?? "").trim().slice(0, 100);
    const brandName = text(body.brandName);
    const model = text(body.model);
    const variant = text(body.variant);

    if (!brandName?.trim()) {
      return NextResponse.json(
        { error: "brandName is required." },
        { status: 400 }
      );
    }

    if (!model?.trim()) {
      return NextResponse.json(
        { error: "model is required." },
        { status: 400 }
      );
    }

    const bp = Number.parseFloat(buyPrice);
    const sp = Number.parseFloat(sellPrice);
    const st = Number.parseInt(stock ?? 0, 10);

    if (Number.isNaN(bp) || bp <= 0) {
      return NextResponse.json(
        { error: "buyPrice must be a positive number." },
        { status: 400 }
      );
    }

    if (Number.isNaN(sp) || sp <= 0) {
      return NextResponse.json(
        { error: "sellPrice must be a positive number." },
        { status: 400 }
      );
    }

    if (Number.isNaN(st) || st < 0) {
      return NextResponse.json(
        { error: "stock cannot be negative." },
        { status: 400 }
      );
    }

    const product = await prisma.inventoryProduct.create({
      data: {
        ownerId: current.id,
        brandName: brandName.trim(),
        model: model.trim(),
        variant: variant?.trim() || null,
        buyPrice: bp,
        sellPrice: sp,
        stock: st,
      },
    });

    return NextResponse.json(
      {
        message: "Product created.",
        product,
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("[POST /api/admin/inventory/products]", error);

    return NextResponse.json(
      { error: "Internal server error." },
      { status: 500 }
    );
  }
}