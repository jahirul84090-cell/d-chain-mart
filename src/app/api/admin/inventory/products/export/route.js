import { NextResponse } from "next/server";

import { requireStaff } from "@/lib/authCheck";
import { prisma } from "@/lib/prisma";
import { buildExport } from "@/lib/export/report";
import { formatDate } from "@/lib/format";
import { readRange } from "@/lib/export/range-params";

const COLUMNS = [
  { key: "brand", header: "Brand", type: "text", width: 18 },
  { key: "model", header: "Model", type: "text", width: 22 },
  { key: "variant", header: "Variant", type: "text", width: 14 },
  { key: "buyPrice", header: "Buy", type: "money", width: 12 },
  { key: "sellPrice", header: "Sell", type: "money", width: 12 },
  { key: "margin", header: "Margin", type: "percent", width: 10 },
  { key: "stock", header: "Stock", type: "int", width: 9 },
  { key: "stockValue", header: "Stock value", type: "money", width: 14 },
  { key: "unitsSold", header: "Units sold", type: "int", width: 11 },
  { key: "profit", header: "Profit earned", type: "money", width: 14 },
  { key: "status", header: "Status", type: "text", width: 13 },
  { key: "added", header: "Added", type: "date", width: 20 },
];

const LOW_STOCK_AT = 3;

const stockLabel = (stock) =>
  stock === 0 ? "Out of stock" : stock < LOW_STOCK_AT ? "Low stock" : "In stock";

// GET /api/admin/inventory/products/export?format=xlsx|pdf&search=
// Exports every product the search matches, not just the page on screen.
export async function GET(req) {
  try {
    const { response } = await requireStaff();
    if (response) return response;

    const { searchParams } = new URL(req.url);
    const format = searchParams.get("format") === "pdf" ? "pdf" : "xlsx";
    const search = (searchParams.get("search") || "").trim().slice(0, 100);
    // Scoped by when a product was added to the stock book.
    const range = readRange(searchParams, "createdAt");

    const where = {
      isActive: true,
      ...(search
        ? {
            OR: [
              { brandName: { contains: search } },
              { model: { contains: search } },
              { variant: { contains: search } },
            ],
          }
        : {}),
      ...range.where,
    };

    const products = await prisma.inventoryProduct.findMany({
      where,
      include: { sales: { select: { qty: true, profit: true } } },
      orderBy: { createdAt: "desc" },
    });

    const rows = products.map((p) => {
      const unitsSold = p.sales.reduce((sum, s) => sum + s.qty, 0);
      const profit = p.sales.reduce((sum, s) => sum + s.profit, 0);
      return {
        brand: p.brandName,
        model: p.model,
        variant: p.variant || "",
        buyPrice: p.buyPrice,
        sellPrice: p.sellPrice,
        margin:
          p.buyPrice > 0 ? ((p.sellPrice - p.buyPrice) / p.buyPrice) * 100 : 0,
        stock: p.stock,
        stockValue: p.buyPrice * p.stock,
        unitsSold,
        profit: Number(profit.toFixed(2)),
        status: stockLabel(p.stock),
        added: formatDate(p.createdAt, { withTime: true }),
      };
    });

    const totals = {
      label: "Total",
      values: {
        stock: rows.reduce((sum, r) => sum + r.stock, 0),
        stockValue: rows.reduce((sum, r) => sum + r.stockValue, 0),
        unitsSold: rows.reduce((sum, r) => sum + r.unitsSold, 0),
        profit: rows.reduce((sum, r) => sum + r.profit, 0),
      },
    };

    const units = totals.values.stock;
    const { body, headers } = await buildExport(
      {
        title: "Inventory",
        subtitle: [
          `${rows.length} ${rows.length === 1 ? "product" : "products"}`,
          `${units} ${units === 1 ? "unit" : "units"} on the shelf`,
          search ? `matching "${search}"` : null,
          range.preset === "all" ? null : `added ${range.label.toLowerCase()}`,
          formatDate(new Date()),
        ]
          .filter(Boolean)
          .join(" · "),
        columns: COLUMNS,
        rows,
        totals,
      },
      format,
      "inventory",
      range.fileSuffix
    );

    return new NextResponse(body, { headers });
  } catch (error) {
    console.error("[GET /api/admin/inventory/products/export]", error);
    return NextResponse.json(
      { error: error.message || "Could not build the export" },
      { status: 500 }
    );
  }
}
