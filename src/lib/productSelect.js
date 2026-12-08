/**
 * Product field projections, split by who is asking.
 *
 * `include: { ... }` in a Prisma query returns every scalar column on the model
 * alongside the named relations. On Product that means `buyingPrice` — the
 * purchase cost, and with it the margin on every line — plus `views`. The
 * product list, product-by-id and product-by-slug endpoints all used `include`,
 * and all three are whitelisted as public GETs in src/middleware.js, so the
 * store's cost base was readable by anyone with curl and no account at all.
 *
 * `totalSales` is deliberately public: the storefront displays "Sold: n" (see
 * components/website/All Products/ProductCard.jsx). `views` is admin-only, shown
 * in the dashboard product table.
 *
 * Staff still need the cost — the product editor loads it into its form — so the
 * projection is chosen from the caller's role rather than stripped outright.
 */

/**
 * Minimal shape for embedding a product inside a customer's cart or wishlist.
 * Kept narrow on purpose: those responses need a card, not a product page.
 */
export const PUBLIC_PRODUCT_SELECT = {
  id: true,
  name: true,
  slug: true,
  shortdescription: true,
  price: true,
  oldPrice: true,
  discount: true,
  mainImage: true,
  stockAmount: true,
  isActive: true,
  availableSizes: true,
  availableColors: true,
  categoryId: true,
};

/**
 * Everything the storefront renders on a listing or a product page.
 *
 * Excludes exactly two columns: `buyingPrice` and `views`. Any new column is
 * excluded by default simply by not being listed here, which is the reason for
 * spelling the projection out rather than deriving it by omission.
 */
export const PUBLIC_PRODUCT_DETAIL_SELECT = {
  id: true,
  name: true,
  slug: true,
  shortdescription: true,
  description: true,
  price: true,
  oldPrice: true,
  discount: true,
  stockAmount: true,
  availableSizes: true,
  availableColors: true,
  isFeatured: true,
  isPopular: true,
  isNewArrival: true,
  isSlider: true,
  mainImage: true,
  isActive: true,
  categoryId: true,
  totalSales: true,
  createdAt: true,
  updatedAt: true,
};

/**
 * Builds the query fragment for a product read.
 *
 * Prisma rejects `select` and `include` in the same query, so the relations a
 * route needs are passed in and folded into whichever branch applies.
 *
 * @param {object}  options
 * @param {boolean} options.isAdmin   True for staff — returns the full row.
 * @param {object}  options.relations Relation sub-queries (category, images, …).
 * @returns {{select: object}|{include: object}} Spread into the Prisma call.
 *
 * @example
 *   const product = await prisma.product.findUnique({
 *     where: { slug },
 *     ...productProjection({ isAdmin, relations: { images: { select: { url: true } } } }),
 *   });
 */
export function productProjection({ isAdmin, relations = {} }) {
  if (isAdmin) return { include: relations };

  return { select: { ...PUBLIC_PRODUCT_DETAIL_SELECT, ...relations } };
}
