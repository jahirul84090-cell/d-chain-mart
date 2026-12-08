import { NextResponse } from "next/server";

import { requireAuthenticatedUser } from "@/lib/authCheck";
import { LOW_STOCK, searchProducts } from "@/lib/product-search";
import { buildExport } from "@/lib/export/report";
import { formatDate } from "@/lib/format";
import { readRange } from "@/lib/export/range-params";

const COLUMNS = [
  { key: "name", header: "Product", type: "text", width: 34 },
  { key: "sku", header: "SKU", type: "text", width: 16 },
  { key: "category", header: "Category", type: "text", width: 18 },
  { key: "price", header: "Price", type: "money", width: 13 },
  { key: "cost", header: "Cost", type: "money", width: 13 },
  { key: "margin", header: "Margin", type: "percent", width: 10 },
  { key: "stock", header: "Stock", type: "int", width: 9 },
  { key: "stockValue", header: "Stock value", type: "money", width: 14 },
  { key: "sold", header: "Sold", type: "int", width: 9 },
  { key: "rating", header: "Rating", type: "text", width: 9 },
  { key: "status", header: "Status", type: "text", width: 11 },
  { key: "added", header: "Added", type: "date", width: 20 },
];

const readFlag = (params, name) =>
  params.get(name) === "true" ? true : params.get(name) === "false" ? false : undefined;

const readNumber = (params, name) => {
  const value = Number.parseFloat(params.get(name));
  return Number.isFinite(value) ? value : undefined;
};

const stockLabel = (stock) =>
  stock <= 0 ? "Out of stock" : stock <= LOW_STOCK ? "Low stock" : "In stock";

// GET /api/admin/product/export?format=xlsx|pdf&...the product list filters
export async function GET(request) {
  const authCheck = await requireAuthenticatedUser(request);
  if (authCheck) return authCheck;

  try {
    const { searchParams } = new URL(request.url);
    const format = searchParams.get("format") === "pdf" ? "pdf" : "xlsx";
    const search = searchParams.get("search");
    const stock = searchParams.get("stock");
    const isActive = readFlag(searchParams, "isActive");
    // Scoped by when a product was added to the catalogue.
    const range = readRange(searchParams, "createdAt");

    // The same query the list uses, so the file matches the screen. The cost
    // price is staff-only and this route is already behind the staff guard.
    const { products, total } = await searchProducts(
      {
        search,
        categoryIds: searchParams.getAll("categoryId"),
        isFeatured: readFlag(searchParams, "isFeatured"),
        isPopular: readFlag(searchParams, "isPopular"),
        isNewArrival: readFlag(searchParams, "isNewArrival"),
        isSlider: readFlag(searchParams, "isSlider"),
        isActive,
        stock,
        minPrice: readNumber(searchParams, "minPrice"),
        maxPrice: readNumber(searchParams, "maxPrice"),
        minRating: readNumber(searchParams, "minRating"),
        sortBy: searchParams.get("sortBy") || "newest",
        createdWhere: range.where,
        page: 1,
        // Everything the filters match, not one page of it.
        limit: 100,
      },
      { includeCost: true }
    );

    // searchProducts pages at 100, so walk the pages for the whole result.
    const all = [...products];
    const pages = Math.ceil(Math.min(total, 5000) / 100);
    for (let page = 2; page <= pages; page++) {
      const next = await searchProducts(
        {
          search,
          categoryIds: searchParams.getAll("categoryId"),
          isFeatured: readFlag(searchParams, "isFeatured"),
          isPopular: readFlag(searchParams, "isPopular"),
          isNewArrival: readFlag(searchParams, "isNewArrival"),
          isSlider: readFlag(searchParams, "isSlider"),
          isActive,
          stock,
          minPrice: readNumber(searchParams, "minPrice"),
          maxPrice: readNumber(searchParams, "maxPrice"),
          minRating: readNumber(searchParams, "minRating"),
          sortBy: searchParams.get("sortBy") || "newest",
        createdWhere: range.where,
          page,
          limit: 100,
        },
        { includeCost: true }
      );
      all.push(...next.products);
    }

    const rows = all.map((p) => {
      const cost = p.buyingPrice || 0;
      return {
        name: p.name,
        sku: p.sku || "",
        category: p.category?.name || "",
        price: p.price,
        // Cost is only meaningful once a buying price has been entered.
        cost: cost > 0 ? cost : null,
        margin: cost > 0 ? ((p.price - cost) / cost) * 100 : null,
        stock: p.stockAmount,
        stockValue: cost > 0 ? cost * p.stockAmount : p.price * p.stockAmount,
        sold: p.totalSales || 0,
        rating: p.rating === "N/A" ? "" : p.rating,
        status: p.isActive ? stockLabel(p.stockAmount) : "Hidden",
        added: formatDate(p.createdAt, { withTime: true }),
      };
    });

    const totals = {
      label: "Total",
      values: {
        stock: rows.reduce((sum, r) => sum + r.stock, 0),
        stockValue: rows.reduce((sum, r) => sum + r.stockValue, 0),
        sold: rows.reduce((sum, r) => sum + r.sold, 0),
      },
    };

    const { body, headers } = await buildExport(
      {
        title: "Products",
        subtitle: [
          `${rows.length} ${rows.length === 1 ? "product" : "products"}`,
          isActive === false ? "hidden only" : isActive === true ? "live only" : null,
          stock === "out" ? "out of stock" : stock === "low" ? "low stock" : null,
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
      "products",
      range.fileSuffix
    );

    return new NextResponse(body, { headers });
  } catch (error) {
    console.error("[GET /api/admin/product/export]", error);
    return NextResponse.json(
      { error: error.message || "Could not build the export" },
      { status: 500 }
    );
  }
}
