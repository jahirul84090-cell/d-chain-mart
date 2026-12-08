// The product list query, shared by the JSON API (/api/admin/product) and the
// server-rendered shop page, so both always return the same products for the
// same filters.

import { prisma } from "./prisma";
import { SHOP_PAGE_SIZE } from "./shop-params";

export const LOW_STOCK = 5;

const SORTS = {
  "price-asc": { price: "asc" },
  "price-desc": { price: "desc" },
  "stock-asc": { stockAmount: "asc" },
  "stock-desc": { stockAmount: "desc" },
  oldest: { createdAt: "asc" },
  deals: { discount: "desc" },
  newest: { createdAt: "desc" },
};



const averageRating = (reviews) =>
  reviews.length > 0
    ? (reviews.reduce((sum, review) => sum + review.rating, 0) / reviews.length).toFixed(1)
    : "N/A";

/**
 * Finds products for a listing.
 *
 * filters: { search, categoryIds, isFeatured, isPopular, isNewArrival,
 *            isSlider, isActive, stock, minPrice, maxPrice, minRating,
 *            sortBy, page, limit }
 * options: { includeCost } — include the cost price (staff only)
 *
 * Returns { products, total, totalPages, currentPage }.
 */
export async function searchProducts(filters = {}, { includeCost = false } = {}) {
  const search = String(filters.search || "").trim().slice(0, 100);
  const categoryIds = (filters.categoryIds || []).filter((id) => typeof id === "string").slice(0, 50);
  const page = Math.max(1, parseInt(filters.page) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(filters.limit) || SHOP_PAGE_SIZE));
  const orderBy = SORTS[filters.sortBy] || SORTS.newest;
  const { minPrice, maxPrice, minRating, stock } = filters;

  // Rating filter: resolve matching product ids first, so paging and the
  // total count are correct (only approved reviews count).
  let ratedIds;
  if (Number.isFinite(minRating) && minRating > 0) {
    const rated = await prisma.review.groupBy({
      by: ["productId"],
      where: { isApproved: true },
      _avg: { rating: true },
      having: { rating: { _avg: { gte: minRating } } },
    });
    ratedIds = rated.map((r) => r.productId);
  }

  const flag = (name) => (typeof filters[name] === "boolean" ? { [name]: filters[name] } : {});

  const where = {
    AND: [
      ratedIds ? { id: { in: ratedIds } } : {},
      search ? { OR: [{ name: { contains: search } }, { slug: { contains: search } }] } : {},
      stock === "out" ? { stockAmount: { lte: 0 } } : {},
      stock === "low" ? { stockAmount: { gt: 0, lte: LOW_STOCK } } : {},
      categoryIds.length > 0 ? { categoryId: { in: categoryIds } } : {},
      flag("isFeatured"),
      flag("isPopular"),
      flag("isNewArrival"),
      flag("isSlider"),
      flag("isActive"),
      Number.isFinite(minPrice) ? { price: { gte: minPrice } } : {},
      Number.isFinite(maxPrice) ? { price: { lte: maxPrice } } : {},
      // Optional, used by the export's date range. Callers that pass nothing
      // are unaffected.
      filters.createdWhere || {},
    ],
  };

  const [products, total] = await Promise.all([
    prisma.product.findMany({
      where,
      ...(includeCost ? { omit: { buyingPrice: false } } : {}),
      include: {
        category: { select: { name: true } },
        images: { select: { url: true } },
        reviews: { where: { isApproved: true }, select: { rating: true } },
      },
      orderBy,
      skip: (page - 1) * limit,
      take: limit,
    }),
    prisma.product.count({ where }),
  ]);

  return {
    products: products.map((product) => ({ ...product, rating: averageRating(product.reviews) })),
    total,
    totalPages: Math.ceil(total / limit),
    currentPage: page,
  };
}
