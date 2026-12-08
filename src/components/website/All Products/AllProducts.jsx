"use client";

import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import Link from "next/link";
import { useSearchParams, usePathname } from "next/navigation";
import {
  Search,
  Filter,
  LayoutGrid,
  List,
  XCircle,
  SlidersHorizontal,
  Star,
  ChevronLeft,
  ChevronRight,
  PackageSearch,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { Separator } from "@/components/ui/separator";
import { Checkbox } from "@/components/ui/checkbox";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
  SheetFooter,
} from "@/components/ui/sheet";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { formatBDT } from "@/lib/format";
import { SHOP_MAX_PRICE, SHOP_PAGE_SIZE, readShopParams, shopParamsKey } from "@/lib/shop-params";
import { useDebounce } from "@/lib/useDebounce";
import { useCartWithSession } from "@/lib/cartStore";
import { useWishlistWithSession } from "@/lib/wishlistStore";
import { ProductCardSkeleton } from "@/components/productCard/ProductCardSkeleton";
import MergedProductCard from "@/components/productCard/MargedProductCard";
import ShopHeading from "./ShopHeading";

// Max price constant — change if your products go higher
const MAX_PRICE = SHOP_MAX_PRICE;

const ProductSkeleton = ({ viewMode }) => (
  <ProductCardSkeleton className={viewMode === "list" ? "sm:max-w-none" : ""} />
);

const StarRow = ({ count }) => (
  <div className="flex items-center gap-0.5">
    {Array.from({ length: 5 }, (_, i) => (
      <Star
        key={i}
        className={cn(
          "size-3.5",
          i < count
            ? "fill-foreground text-foreground"
            : "fill-muted text-border"
        )}
      />
    ))}
  </div>
);

const FilterPanel = ({
  displayPriceRange,
  handlePriceRangeChange,
  minRating,
  setMinRating,
  categories,
  selectedCategories,
  handleCategoryToggle,
  onClearFilters,
}) => {
  const activeCount = selectedCategories.length + (minRating > 0 ? 1 : 0);

  return (
    <div className="flex flex-col gap-6 h-full">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <SlidersHorizontal className="size-4 text-muted-foreground" />
          <span className="text-sm font-medium text-foreground">Filters</span>
          {activeCount > 0 && (
            <span className="text-sm tabular-nums text-muted-foreground">
              {activeCount}
            </span>
          )}
        </div>
        {activeCount > 0 && (
          <button
            onClick={onClearFilters}
            className="text-xs text-muted-foreground transition-colors hover:text-foreground"
          >
            Clear all
          </button>
        )}
      </div>

      <Separator />

      <div className="space-y-4">
        <p className="text-[13px] font-medium text-foreground">Price range</p>
        <Slider
          value={displayPriceRange}
          max={MAX_PRICE}
          step={500}
          onValueChange={handlePriceRangeChange}
        />
        <div className="flex items-baseline justify-between gap-2 text-xs tabular-nums text-muted-foreground">
          <span>{formatBDT(displayPriceRange[0])}</span>
          <span>{formatBDT(displayPriceRange[1])}</span>
        </div>
      </div>

      <div className="space-y-3 flex-1 overflow-y-auto">
        <p className="text-[13px] font-medium text-foreground">Categories</p>
        <div className="space-y-1">
          {categories.map((cat) => (
            <div
              key={cat.id}
              onClick={() => handleCategoryToggle(cat.id)}
              className={cn(
                "flex h-9 cursor-pointer items-center gap-3 rounded-md px-3 transition-colors",
                selectedCategories.includes(cat.id)
                  ? "bg-muted"
                  : "hover:bg-muted/60"
              )}
            >
              <Checkbox
                id={`cat-${cat.id}`}
                checked={selectedCategories.includes(cat.id)}
                onCheckedChange={() => handleCategoryToggle(cat.id)}
              />
              <Label
                htmlFor={`cat-${cat.id}`}
                className="cursor-pointer text-sm text-foreground flex-1 leading-none select-none"
              >
                {cat.name}
              </Label>
            </div>
          ))}
        </div>
      </div>

      <Separator />

      <div className="space-y-3">
        <p className="text-[13px] font-medium text-foreground">Minimum rating</p>
        <RadioGroup
          value={String(minRating)}
          onValueChange={(v) => setMinRating(Number(v))}
          className="space-y-1"
        >
          {[0, 1, 2, 3, 4, 5].map((r) => (
            <div
              key={r}
              className={cn(
                "flex h-9 cursor-pointer items-center gap-3 rounded-md px-3 transition-colors",
                minRating === r ? "bg-muted" : "hover:bg-muted/60"
              )}
              onClick={() => setMinRating(r)}
            >
              <RadioGroupItem value={String(r)} id={`rating-${r}`} />
              <Label
                htmlFor={`rating-${r}`}
                className="cursor-pointer flex items-center gap-2 flex-1"
              >
                {r === 0 ? (
                  <span className="text-sm text-muted-foreground">
                    All ratings
                  </span>
                ) : (
                  <>
                    <StarRow count={r} />
                    <span className="text-xs text-muted-foreground">& up</span>
                  </>
                )}
              </Label>
            </div>
          ))}
        </RadioGroup>
      </div>
    </div>
  );
};

// Products per page; also used for the "Showing X–Y of Z" line.
const PAGE_SIZE = SHOP_PAGE_SIZE;

// One style for every removable filter chip, whatever it filters by.
const chipClass =
  "cursor-pointer select-none gap-1.5 rounded-md border border-border bg-muted px-2 py-1 text-xs font-normal text-foreground transition-colors hover:bg-accent";

/**
 * The shop listing. The server renders the first view for whatever filters
 * and page are in the URL (`initialData`), so the products are in the HTML
 * for visitors and search engines. After that the list updates in the
 * browser as filters change.
 */
export default function AllProducts({ initialData = null, initialKey = null }) {
  const searchParams = useSearchParams();
  const pathname = usePathname();

  // Set while the server-rendered products still match the current filters,
  // so they are not fetched a second time on load.
  const serverRenderedKey = useRef(initialData ? initialKey : null);

  // Price range — only apply filter if user has changed from defaults
  const [displayPriceRange, setDisplayPriceRange] = useState([
    Number(searchParams.get("minPrice")) || 0,
    Number(searchParams.get("maxPrice")) || MAX_PRICE,
  ]);
  const debouncedPriceRange = useDebounce(displayPriceRange, 300);

  const [minRating, setMinRating] = useState(
    Number(searchParams.get("minRating")) || 0
  );
  const [categories, setCategories] = useState([]);
  const [selectedCategories, setSelectedCategories] = useState(
    searchParams.getAll("categoryId") || []
  );
  const [searchQuery, setSearchQuery] = useState(searchParams.get("q") || "");
  const [sortOption, setSortOption] = useState(
    searchParams.get("sort") || "newest"
  );
  const [viewMode, setViewMode] = useState(searchParams.get("view") || "grid");
  const [products, setProducts] = useState(initialData?.products || []);
  // True while a request is in flight — the initial load and every filter,
  // sort or page change after it. The grid distinguishes the two: nothing
  // to show yet renders skeletons, but a refetch over existing results
  // dims them in place instead of replacing them, so changing a filter
  // does not flash the whole page back to grey boxes every time.
  const [isFetching, setIsFetching] = useState(!initialData);
  const [totalProducts, setTotalProducts] = useState(initialData?.total || 0);
  const [totalPages, setTotalPages] = useState(initialData?.totalPages || 1);
  const [currentPage, setCurrentPage] = useState(
    Number(searchParams.get("page")) || 1
  );
  const [hasInitialized, setHasInitialized] = useState(false);

  const { wishlist } = useWishlistWithSession();
  const debouncedSearchQuery = useDebounce(searchQuery, 500);

  const updateUrlParams = useCallback(
    (updates = {}) => {
      const params = new URLSearchParams(searchParams.toString());
      Object.entries(updates).forEach(([key, value]) => {
        if (Array.isArray(value)) {
          params.delete(key);
          value.forEach((item) => {
            if (item !== "" && item !== null && item !== undefined) {
              params.append(key, String(item));
            }
          });
          return;
        }
        if (
          value === "" ||
          value === null ||
          value === undefined ||
          value === 0 ||
          value === "newest" ||
          value === "grid"
        ) {
          params.delete(key);
        } else {
          params.set(key, String(value));
        }
      });
      const queryString = params.toString();
      const url = queryString ? `${pathname}?${queryString}` : pathname;
      // The list is refreshed in the browser, so the address bar is updated
      // without asking the server to render the page again. A page change is
      // a new history entry (Back returns to the previous page of results).
      if (updates.page && Object.keys(updates).length === 1) {
        window.history.pushState(null, "", url);
      } else {
        window.history.replaceState(null, "", url);
      }
    },
    [pathname, searchParams]
  );

  // Back/Forward: follow the page number in the address bar.
  useEffect(() => {
    const urlPage = readShopParams(searchParams).page;
    setCurrentPage((current) => (current === urlPage ? current : urlPage));
  }, [searchParams]);

  const handlePriceRangeChange = useCallback(
    (value) => {
      setDisplayPriceRange(value);
      setCurrentPage(1);
      updateUrlParams({ minPrice: value[0], maxPrice: value[1], page: 1 });
    },
    [updateUrlParams]
  );


  // Fetch categories — always unblock product fetch via finally
  useEffect(() => {
    async function fetchCategories() {
      try {
        const res = await fetch("/api/admin/categories");
        if (!res.ok) throw new Error();
        const data = await res.json();
        setCategories(data.categories || []);
        if (!hasInitialized) {
          const urlCategoryIds = searchParams.getAll("categoryId");
          if (urlCategoryIds.length > 0) {
            const validIds = urlCategoryIds.filter((id) =>
              data.categories?.some((c) => c.id === id)
            );
            setSelectedCategories(validIds);
          }
        }
      } catch (error) {
        console.error(error);
      } finally {
        setHasInitialized(true); // always unblock
      }
    }
    fetchCategories();
  }, [searchParams, hasInitialized]);

  // Fetch products — no price filter sent if at defaults
  useEffect(() => {
    // The server already rendered exactly this view: nothing to fetch.
    const key = shopParamsKey({
      q: debouncedSearchQuery.trim(),
      categoryIds: selectedCategories,
      minPrice: debouncedPriceRange[0],
      maxPrice: debouncedPriceRange[1],
      minRating,
      sort: sortOption,
      page: currentPage,
    });
    if (serverRenderedKey.current === key) return;
    if (!hasInitialized) return;
    serverRenderedKey.current = null;

    const fetchProducts = async () => {
      setIsFetching(true);

      const params = new URLSearchParams({
        page: currentPage,
        limit: PAGE_SIZE,
        sortBy: sortOption,
        isActive: true,
      });

      // Only send search if not empty
      if (debouncedSearchQuery) params.set("search", debouncedSearchQuery);

      // Only send price filter if user changed from defaults
      if (debouncedPriceRange[0] > 0)
        params.set("minPrice", debouncedPriceRange[0]);
      if (debouncedPriceRange[1] < MAX_PRICE)
        params.set("maxPrice", debouncedPriceRange[1]);

      // Only send rating filter if user selected one
      if (minRating > 0) params.set("minRating", minRating);

      // Categories
      selectedCategories.forEach((id) => params.append("categoryId", id));

      try {
        const res = await fetch(`/api/admin/product?${params}`);
        const data = await res.json();
        if (res.ok) {
          setProducts(data.products || []);
          setTotalProducts(data.total || 0);
          setTotalPages(data.totalPages || 1);
        } else {
          setProducts([]);
        }
      } catch {
        setProducts([]);
      } finally {
        setIsFetching(false);
      }
    };

    fetchProducts();
  }, [
    debouncedSearchQuery,
    debouncedPriceRange,
    minRating,
    selectedCategories,
    currentPage,
    sortOption,
    hasInitialized,
  ]);

  const handleCategoryToggle = (id) => {
    setSelectedCategories((prev) => {
      const next = prev.includes(id)
        ? prev.filter((cid) => cid !== id)
        : [...prev, id];
      updateUrlParams({ categoryId: next, page: 1 });
      return next;
    });
    setCurrentPage(1);
  };

  const handleClearFilters = () => {
    setDisplayPriceRange([0, MAX_PRICE]);
    setMinRating(0);
    setSelectedCategories([]);
    setSearchQuery("");
    setCurrentPage(1);
    setSortOption("newest");
    window.history.replaceState(null, "", pathname);
  };

  const currentCategoryNames = useMemo(
    () =>
      categories
        .filter((c) => selectedCategories.includes(c.id))
        .map((c) => c.name),
    [categories, selectedCategories]
  );

  const activeFilterCount =
    currentCategoryNames.length +
    (minRating > 0 ? 1 : 0) +
    (searchQuery ? 1 : 0);

  // Address of another page of the same results. Pagination uses real links
  // so every page can be opened, shared and crawled.
  const pageHref = (page) => {
    const params = new URLSearchParams(searchParams.toString());
    if (page > 1) params.set("page", String(page));
    else params.delete("page");
    const query = params.toString();
    return query ? `${pathname}?${query}` : pathname;
  };

  const goToPage = (event, page) => {
    // Let the browser handle "open in new tab" and similar clicks itself.
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
    event.preventDefault();
    if (page === currentPage) return;
    setCurrentPage(page);
    updateUrlParams({ page });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const renderPagination = () => {
    if (totalPages <= 1) return null;
    const pages = Array.from({ length: totalPages }, (_, i) => i + 1);
    const visible = pages.filter(
      (page) =>
        page === 1 ||
        page === totalPages ||
        Math.abs(page - currentPage) <= 1
    );
    const arrowClass = "size-9 rounded-md border-border";
    return (
      <nav
        aria-label="Product pages"
        className="mt-10 flex flex-wrap items-center justify-center gap-1.5"
      >
        {currentPage > 1 ? (
          <Button asChild variant="outline" size="icon" className={arrowClass}>
            <Link
              href={pageHref(currentPage - 1)}
              rel="prev"
              aria-label="Previous page"
              onClick={(e) => goToPage(e, currentPage - 1)}
            >
              <ChevronLeft className="h-4 w-4" />
            </Link>
          </Button>
        ) : (
          <Button variant="outline" size="icon" disabled aria-label="Previous page" className={cn(arrowClass, "opacity-40")}>
            <ChevronLeft className="h-4 w-4" />
          </Button>
        )}
        {visible.map((page, index) => {
          const prev = visible[index - 1];
          return (
            <span key={page} className="flex items-center gap-1.5">
              {prev && page - prev > 1 && (
                <span className="text-muted-foreground text-sm px-1">…</span>
              )}
              <Button
                asChild
                variant={currentPage === page ? "default" : "outline"}
                size="icon"
                className={cn(
                  "size-9 rounded-md text-sm font-medium tabular-nums transition-colors",
                  currentPage === page
                    ? "bg-primary text-primary-foreground"
                    : "border-border"
                )}
              >
                <Link
                  href={pageHref(page)}
                  aria-label={`Page ${page}`}
                  aria-current={currentPage === page ? "page" : undefined}
                  onClick={(e) => goToPage(e, page)}
                >
                  {page}
                </Link>
              </Button>
            </span>
          );
        })}
        {currentPage < totalPages ? (
          <Button asChild variant="outline" size="icon" className={arrowClass}>
            <Link
              href={pageHref(currentPage + 1)}
              rel="next"
              aria-label="Next page"
              onClick={(e) => goToPage(e, currentPage + 1)}
            >
              <ChevronRight className="h-4 w-4" />
            </Link>
          </Button>
        ) : (
          <Button variant="outline" size="icon" disabled aria-label="Next page" className={cn(arrowClass, "opacity-40")}>
            <ChevronRight className="h-4 w-4" />
          </Button>
        )}
      </nav>
    );
  };

  return (
    <div className="bg-background">
      <ShopHeading />

      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="flex flex-col gap-6 lg:flex-row lg:gap-8">
          <aside className="hidden w-64 flex-shrink-0 lg:block">
            <div className="sticky top-[calc(var(--header-h)_+_1.5rem)] rounded-xl border border-border bg-card p-5">
              <FilterPanel
                displayPriceRange={displayPriceRange}
                handlePriceRangeChange={handlePriceRangeChange}
                minRating={minRating}
                setMinRating={(value) => {
                  setMinRating(value);
                  setCurrentPage(1);
                  updateUrlParams({ minRating: value, page: 1 });
                }}
                categories={categories}
                selectedCategories={selectedCategories}
                handleCategoryToggle={handleCategoryToggle}
                onClearFilters={handleClearFilters}
              />
            </div>
          </aside>

          <div className="min-w-0 flex-1 space-y-4">
            <div className="flex flex-wrap items-center gap-3 border-b border-border pb-4">
              <div className="relative min-w-[200px] flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  placeholder="Search"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setCurrentPage(1);
                    updateUrlParams({ q: e.target.value, page: 1 });
                  }}
                  className="h-10 rounded-md border-border bg-background pl-9 pr-9 text-sm"
                />
                {searchQuery && (
                  <button
                    onClick={() => {
                      setSearchQuery("");
                      setCurrentPage(1);
                      updateUrlParams({ q: "", page: 1 });
                    }}
                    aria-label="Clear search"
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground transition-colors hover:text-foreground"
                  >
                    <XCircle className="size-4" />
                  </button>
                )}
              </div>

              <Sheet>
                <SheetTrigger asChild>
                  <Button
                    variant="outline"
                    className="h-10 gap-2 rounded-md text-sm font-medium lg:hidden"
                  >
                    <Filter className="size-4" />
                    Filters
                    {activeFilterCount > 0 && (
                      <span className="tabular-nums text-muted-foreground">
                        {activeFilterCount}
                      </span>
                    )}
                  </Button>
                </SheetTrigger>
                <SheetContent side="left" className="w-80 flex flex-col p-0 gap-0">
                  <SheetHeader className="border-b border-border p-5">
                    <SheetTitle className="text-base font-medium">Filters</SheetTitle>
                  </SheetHeader>
                  <div className="flex-1 overflow-y-auto p-5">
                    <FilterPanel
                      displayPriceRange={displayPriceRange}
                      handlePriceRangeChange={handlePriceRangeChange}
                      minRating={minRating}
                      setMinRating={(value) => {
                        setMinRating(value);
                        setCurrentPage(1);
                        updateUrlParams({ minRating: value, page: 1 });
                      }}
                      categories={categories}
                      selectedCategories={selectedCategories}
                      handleCategoryToggle={handleCategoryToggle}
                      onClearFilters={handleClearFilters}
                    />
                  </div>
                  <SheetFooter className="border-t border-border p-5">
                    <Button
                      onClick={handleClearFilters}
                      variant="outline"
                      className="h-10 w-full rounded-md"
                    >
                      Clear all filters
                    </Button>
                  </SheetFooter>
                </SheetContent>
              </Sheet>

              <div className="flex items-center gap-2 ml-auto">
                <Select
                  value={sortOption}
                  onValueChange={(value) => {
                    setSortOption(value);
                    setCurrentPage(1);
                    updateUrlParams({ sort: value, page: 1 });
                  }}
                >
                  <SelectTrigger className="h-10 w-48 rounded-md border-border text-sm">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="rounded-md border-border">
                    <SelectItem value="newest">Newest arrivals</SelectItem>
                    <SelectItem value="deals">Best deals</SelectItem>
                    <SelectItem value="oldest">Oldest first</SelectItem>
                    <SelectItem value="price-asc">Price: low to high</SelectItem>
                    <SelectItem value="price-desc">Price: high to low</SelectItem>
                  </SelectContent>
                </Select>

                <div className="flex h-10 items-center gap-1 rounded-md border border-border bg-muted p-1">
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label="Grid view"
                    aria-pressed={viewMode === "grid"}
                    onClick={() => { setViewMode("grid"); updateUrlParams({ view: "grid" }); }}
                    className={cn(
                      "size-8 rounded transition-colors",
                      viewMode === "grid"
                        ? "border border-border bg-background text-foreground"
                        : "text-muted-foreground hover:bg-transparent hover:text-foreground"
                    )}
                  >
                    <LayoutGrid className="size-4" />
                  </Button>
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label="List view"
                    aria-pressed={viewMode === "list"}
                    onClick={() => { setViewMode("list"); updateUrlParams({ view: "list" }); }}
                    className={cn(
                      "size-8 rounded transition-colors",
                      viewMode === "list"
                        ? "border border-border bg-background text-foreground"
                        : "text-muted-foreground hover:bg-transparent hover:text-foreground"
                    )}
                  >
                    <List className="size-4" />
                  </Button>
                </div>
              </div>
            </div>

            {(currentCategoryNames.length > 0 || minRating > 0 || searchQuery) && (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs text-muted-foreground">
                  Active filters
                </span>
                {currentCategoryNames.map((name) => (
                  <Badge
                    key={name}
                    className={chipClass}
                    onClick={() =>
                      handleCategoryToggle(
                        categories.find((c) => c.name === name)?.id
                      )
                    }
                  >
                    {name}
                    <XCircle className="size-3 flex-shrink-0 text-muted-foreground" />
                  </Badge>
                ))}
                {minRating > 0 && (
                  <Badge
                    className={chipClass}
                    onClick={() => {
                      setMinRating(0);
                      setCurrentPage(1);
                      updateUrlParams({ minRating: 0, page: 1 });
                    }}
                  >
                    <span className="tabular-nums">{minRating}</span> stars and up
                    <XCircle className="size-3 flex-shrink-0 text-muted-foreground" />
                  </Badge>
                )}
                {searchQuery && (
                  <Badge
                    className={chipClass}
                    onClick={() => {
                      setSearchQuery("");
                      setCurrentPage(1);
                      updateUrlParams({ q: "", page: 1 });
                    }}
                  >
                    {searchQuery}
                    <XCircle className="size-3 flex-shrink-0 text-muted-foreground" />
                  </Badge>
                )}
                <button
                  onClick={handleClearFilters}
                  className="ml-1 text-xs text-muted-foreground underline underline-offset-2 transition-colors hover:text-foreground"
                >
                  Clear all
                </button>
              </div>
            )}

            {products.length > 0 && (
              <p className="text-[13px] tabular-nums text-muted-foreground">
                Showing {(currentPage - 1) * PAGE_SIZE + 1}–
                {Math.min((currentPage - 1) * PAGE_SIZE + products.length, totalProducts)}{" "}
                of {totalProducts} products
              </p>
            )}

            {isFetching && products.length === 0 ? (
              <div
                className={cn(
                  "grid gap-4",
                  viewMode === "grid"
                    ? "grid-cols-2 md:grid-cols-3 xl:grid-cols-4"
                    : "grid-cols-1"
                )}
              >
                {Array.from({ length: 8 }).map((_, i) => (
                  <ProductSkeleton key={i} viewMode={viewMode} />
                ))}
              </div>
            ) : products.length === 0 ? (
              <div className="flex min-h-[320px] flex-col items-center justify-center rounded-xl border border-border bg-card px-6 py-16 text-center">
                <div className="flex size-12 items-center justify-center rounded-full bg-muted">
                  <PackageSearch className="size-5 text-muted-foreground" />
                </div>
                <p className="mt-4 text-base font-medium">No products found</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  Try fewer filters or a different search
                </p>
                <Button onClick={handleClearFilters} className="mt-6 h-11 px-6 text-[15px]">
                  Clear filters
                </Button>
              </div>
            ) : (
              // A refetch (new filter, sort, or page) dims the existing cards
              // instead of swapping to skeletons: the customer just changed
              // something and already knows what they are waiting for, so
              // the old results are better context than empty grey boxes.
              // Opacity only, 200ms ease-out — it has to resolve before the
              // next click, and it survives prefers-reduced-motion as-is
              // since that preference keeps opacity transitions and only
              // strips movement.
              <div
                aria-busy={isFetching}
                className={cn(
                  "grid gap-4 transition-opacity duration-200 ease-out",
                  isFetching ? "opacity-50" : "opacity-100",
                  viewMode === "grid"
                    ? "grid-cols-2 md:grid-cols-3 xl:grid-cols-4"
                    : "grid-cols-1"
                )}
              >
                {products.map((product) => (
                  <MergedProductCard
                    key={product.id}
                    product={product}
                    layout={viewMode}
                    tags={product.isNewArrival ? "New" : undefined}
                  />
                ))}
              </div>
            )}

            {renderPagination()}
          </div>
        </div>
      </div>
    </div>
  );
}