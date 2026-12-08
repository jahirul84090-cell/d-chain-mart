import { NextResponse } from "next/server";

import { requireStaff } from "@/lib/authCheck";
import { prisma } from "@/lib/prisma";
import { buildExport } from "@/lib/export/report";
import { readRange } from "@/lib/export/range-params";
import { formatDate } from "@/lib/format";

const COLUMNS = [
  { key: "date", header: "Date", type: "date", width: 21 },
  { key: "brand", header: "Brand", type: "text", width: 16 },
  { key: "model", header: "Model", type: "text", width: 20 },
  { key: "variant", header: "Variant", type: "text", width: 13 },
  { key: "qty", header: "Qty", type: "int", width: 7 },
  { key: "buyPrice", header: "Buy", type: "money", width: 12 },
  { key: "sellPrice", header: "Sell", type: "money", width: 12 },
  { key: "revenue", header: "Revenue", type: "money", width: 14 },
  { key: "cost", header: "Cost", type: "money", width: 14 },
  { key: "profit", header: "Profit", type: "money", width: 13 },
  { key: "margin", header: "Margin", type: "percent", width: 10 },
  { key: "countedIn", header: "Counted in", type: "text", width: 13 },
  { key: "note", header: "Note", type: "text", width: 22 },
];

const MONTHS = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

// GET /api/admin/inventory/sales/export?format=xlsx|pdf&month=&year=&range=&from=&to=
//
// The list filters by the accounting month a sale is counted in; the export
// range filters by the day it was actually recorded. Both can be used, and
// the subtitle says which is which so a file is never ambiguous.
export async function GET(req) {
  try {
    const { response } = await requireStaff();
    if (response) return response;

    const { searchParams } = new URL(req.url);
    const format = searchParams.get("format") === "pdf" ? "pdf" : "xlsx";
    const monthParam = searchParams.get("month");
    const yearParam = searchParams.get("year");
    const range = readRange(searchParams, "createdAt");

    const where = {
      ...(monthParam && monthParam !== "all"
        ? { month: Number.parseInt(monthParam, 10) }
        : {}),
      ...(yearParam ? { year: Number.parseInt(yearParam, 10) } : {}),
      ...range.where,
    };

    const sales = await prisma.inventorySale.findMany({
      where,
      include: {
        product: { select: { brandName: true, model: true, variant: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 5000,
    });

    const rows = sales.map((sale) => {
      const revenue = sale.sellPrice * sale.qty;
      const cost = sale.buyPrice * sale.qty;
      return {
        date: formatDate(sale.createdAt, { withTime: true }),
        brand: sale.product?.brandName || "",
        model: sale.product?.model || "",
        variant: sale.product?.variant || "",
        qty: sale.qty,
        buyPrice: sale.buyPrice,
        sellPrice: sale.sellPrice,
        revenue,
        cost,
        profit: sale.profit,
        margin: sale.buyPrice > 0 ? ((sale.sellPrice - sale.buyPrice) / sale.buyPrice) * 100 : 0,
        countedIn: `${MONTHS[sale.month - 1] || ""} ${sale.year}`,
        note: sale.note || "",
      };
    });

    const totals = {
      label: "Total",
      values: {
        qty: rows.reduce((sum, r) => sum + r.qty, 0),
        revenue: rows.reduce((sum, r) => sum + r.revenue, 0),
        cost: rows.reduce((sum, r) => sum + r.cost, 0),
        profit: rows.reduce((sum, r) => sum + r.profit, 0),
      },
    };

    const countedIn =
      monthParam && monthParam !== "all"
        ? `counted in ${MONTHS[Number.parseInt(monthParam, 10) - 1]} ${yearParam || ""}`.trim()
        : yearParam
        ? `counted in ${yearParam}`
        : null;

    const { body, headers } = await buildExport(
      {
        title: "Sales",
        subtitle: [
          `${rows.length} ${rows.length === 1 ? "sale" : "sales"}`,
          countedIn,
          range.preset === "all" ? null : `recorded ${range.label.toLowerCase()}`,
          formatDate(new Date()),
        ]
          .filter(Boolean)
          .join(" · "),
        columns: COLUMNS,
        rows,
        totals,
      },
      format,
      "sales",
      range.fileSuffix
    );

    return new NextResponse(body, { headers });
  } catch (error) {
    console.error("[GET /api/admin/inventory/sales/export]", error);
    return NextResponse.json(
      { error: error.message || "Could not build the export" },
      { status: 500 }
    );
  }
}
