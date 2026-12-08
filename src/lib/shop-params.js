// The shop page keeps its filters in the URL:
//   ?q=&categoryId=&minPrice=&maxPrice=&minRating=&sort=&page=
// These helpers read them the same way on the server (first render) and in
// the browser. No database access here, so the file is safe to import in
// client components.

export const SHOP_PAGE_SIZE = 20;
export const SHOP_MAX_PRICE = 200000;
export const SORT_OPTIONS = ["newest", "oldest", "price-asc", "price-desc", "deals"];

const first = (value) => (Array.isArray(value) ? value[0] : value);
const list = (value) => (value == null ? [] : Array.isArray(value) ? value : [value]);

// Accepts Next.js `searchParams` (plain object) or a URLSearchParams.
export function readShopParams(input) {
  const get = (key) => (typeof input?.get === "function" ? input.get(key) : first(input?.[key]));
  const getAll = (key) => (typeof input?.getAll === "function" ? input.getAll(key) : list(input?.[key]));

  const number = (key) => {
    const raw = get(key);
    const value = raw == null || raw === "" ? NaN : Number(raw);
    return Number.isFinite(value) ? value : null;
  };

  const page = number("page");
  const minPrice = number("minPrice");
  const maxPrice = number("maxPrice");
  const minRating = number("minRating");
  const sort = get("sort");

  return {
    q: String(get("q") || "").trim().slice(0, 100),
    categoryIds: getAll("categoryId").filter(Boolean).map(String).slice(0, 50),
    minPrice: minPrice != null && minPrice > 0 ? minPrice : 0,
    maxPrice: maxPrice != null && maxPrice > 0 && maxPrice < SHOP_MAX_PRICE ? maxPrice : SHOP_MAX_PRICE,
    minRating: minRating != null && minRating > 0 && minRating <= 5 ? minRating : 0,
    sort: SORT_OPTIONS.includes(sort) ? sort : "newest",
    page: page != null && Number.isInteger(page) && page >= 1 ? page : 1,
  };
}

// True when anything other than the page number narrows or reorders the list.
export const hasShopFilters = (p) =>
  !!p.q || p.categoryIds.length > 0 || p.minPrice > 0 || p.maxPrice < SHOP_MAX_PRICE || p.minRating > 0 || p.sort !== "newest";

// Filters for searchProducts() from parsed shop parameters.
export const shopFilters = (p) => ({
  search: p.q,
  categoryIds: p.categoryIds,
  ...(p.minPrice > 0 && { minPrice: p.minPrice }),
  ...(p.maxPrice < SHOP_MAX_PRICE && { maxPrice: p.maxPrice }),
  ...(p.minRating > 0 && { minRating: p.minRating }),
  sortBy: p.sort,
  page: p.page,
  limit: SHOP_PAGE_SIZE,
  isActive: true,
});

// A stable string for a set of shop parameters, used to tell whether the
// products rendered by the server already match what the browser wants.
export const shopParamsKey = (p) =>
  JSON.stringify([p.q, [...p.categoryIds].sort(), p.minPrice, p.maxPrice, p.minRating, p.sort, p.page]);
