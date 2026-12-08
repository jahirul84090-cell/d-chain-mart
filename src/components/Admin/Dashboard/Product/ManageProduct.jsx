"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Edit,
  Loader2,
  Package,
  PackageX,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  WifiOff,
} from "lucide-react";
import { toast } from "react-toastify";
import { useDebounce } from "@/lib/useDebounce";
import { formatBdt } from "@/lib/format";

const PAGE_SIZE = 10;

/**
 * Sort options, keyed to the values the API actually understands.
 *
 * The page used to send `sortByStock=asc|desc`, which the route does not read —
 * it looks for `sortBy` with one of the values below. The "Sort Stock" toggle
 * therefore did nothing at all: results always came back newest-first.
 */
const SORT_OPTIONS = [
  { value: "newest", label: "Newest first" },
  { value: "oldest", label: "Oldest first" },
  { value: "price-desc", label: "Price: high to low" },
  { value: "price-asc", label: "Price: low to high" },
  { value: "stock-desc", label: "Stock: high to low" },
  { value: "stock-asc", label: "Stock: low to high" },
];

/**
 * Flag filters are tri-state.
 *
 * The route already accepts `true` and `false` for each flag and treats a
 * missing value as "don't filter". The UI used a Switch, which can only ever
 * send `true`, so the whole negative half was unreachable — there was no way to
 * list inactive (hidden) products, which is the usual reason to filter at all.
 */
const FLAG_FILTERS = [
  { key: "isActive", label: "Active" },
  { key: "isFeatured", label: "Featured" },
  { key: "isPopular", label: "Popular" },
  { key: "isNewArrival", label: "New arrival" },
  { key: "isSlider", label: "Slider" },
];

const DEFAULT_FLAGS = {
  isActive: "all",
  isFeatured: "all",
  isPopular: "all",
  isNewArrival: "all",
  isSlider: "all",
};

const TABLE_COLUMNS = [
  "Image",
  "Name",
  "Price",
  "Cost",
  "Margin",
  "Stock",
  "Category",
  "Views",
  "Sales",
  "Rating",
  "Status",
  "Actions",
];

// ─── Presentational helpers ───────────────────────────────────────────────────

function StatusBadge({ isActive }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${
        isActive
          ? "bg-emerald-50 text-emerald-700 ring-emerald-200 dark:bg-emerald-400/10 dark:text-emerald-300 dark:ring-emerald-400/25"
          : "bg-slate-100 text-slate-600 ring-slate-200 dark:bg-slate-400/10 dark:text-slate-300 dark:ring-slate-400/25"
      }`}
    >
      {/* The dot is decorative; the word carries the meaning. A bare coloured
          dot was the only indicator before, which is invisible to a screen
          reader and to anyone who cannot separate the two hues. */}
      <span
        aria-hidden="true"
        className={`h-1.5 w-1.5 rounded-full ${
          isActive ? "bg-emerald-500" : "bg-slate-400"
        }`}
      />
      {isActive ? "Active" : "Hidden"}
    </span>
  );
}

/** Per-unit margin against the selling price. */
function MarginCell({ price, buyingPrice }) {
  const sellingPrice = Number(price);
  const cost = Number(buyingPrice);

  if (!Number.isFinite(sellingPrice) || !Number.isFinite(cost) || cost <= 0) {
    return (
      <span className="text-xs text-muted-foreground" title="No cost recorded">
        —
      </span>
    );
  }

  const profit = sellingPrice - cost;
  const marginPct = sellingPrice > 0 ? (profit / sellingPrice) * 100 : 0;
  const isLoss = profit < 0;
  const isThin = !isLoss && marginPct < 10;

  return (
    <span
      className={`whitespace-nowrap text-sm font-semibold tabular-nums ${
        isLoss
          ? "text-red-600 dark:text-red-400"
          : isThin
            ? "text-amber-600 dark:text-amber-400"
            : "text-emerald-600 dark:text-emerald-400"
      }`}
    >
      {marginPct.toFixed(0)}%
    </span>
  );
}

function TableSkeleton() {
  const widths = ["40px", "70%", "60%", "60%", "40%", "40%", "70%", "40%", "40%", "50%", "60%", "80%"];

  return Array.from({ length: PAGE_SIZE }).map((_, rowIndex) => (
    <TableRow key={rowIndex} className="border-b border-border">
      {TABLE_COLUMNS.map((column, cellIndex) => (
        <TableCell key={column} className="px-4 py-4">
          {cellIndex === 0 ? (
            <Skeleton className="h-10 w-10 rounded-lg" />
          ) : (
            <Skeleton className="h-4" style={{ width: widths[cellIndex] }} />
          )}
        </TableCell>
      ))}
    </TableRow>
  ));
}

function StateBlock({ icon: Icon, title, description, children, tone = "muted" }) {
  const tones = {
    muted: "text-muted-foreground/40",
    danger: "text-red-500/60",
  };

  return (
    <div className="flex flex-col items-center justify-center gap-3 px-6 py-20 text-center">
      <Icon className={`h-14 w-14 ${tones[tone]}`} />
      <div>
        <p className="text-sm font-semibold text-foreground">{title}</p>
        <p className="mx-auto mt-1 max-w-sm text-xs text-muted-foreground">
          {description}
        </p>
      </div>
      {children}
    </div>
  );
}

function PageBtn({ onClick, disabled, label, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-card text-muted-foreground shadow-sm transition-all hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-40"
    >
      {children}
    </button>
  );
}

// ─── Main component ───────────────────────────────────────────────────────────

export default function ProductManagement() {
  const router = useRouter();

  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [totalItems, setTotalItems] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [currentPage, setCurrentPage] = useState(1);

  const [isInitialLoad, setIsInitialLoad] = useState(true);
  const [isRefetching, setIsRefetching] = useState(false);
  const [loadError, setLoadError] = useState(null);
  const [reloadToken, setReloadToken] = useState(0);

  const [search, setSearch] = useState("");
  const [flags, setFlags] = useState(DEFAULT_FLAGS);
  const [categoryId, setCategoryId] = useState("all");
  const [sortBy, setSortBy] = useState("newest");

  const [deletingProductId, setDeletingProductId] = useState(null);

  // A request per keystroke went out before. 400ms is short enough to feel
  // immediate and long enough to collapse a typed word into one query.
  const debouncedSearch = useDebounce(search, 400);

  const activeFlagCount = Object.values(flags).filter((v) => v !== "all").length;
  const hasActiveFilters =
    Boolean(debouncedSearch) || categoryId !== "all" || activeFlagCount > 0;

  const clearAllFilters = useCallback(() => {
    setSearch("");
    setFlags(DEFAULT_FLAGS);
    setCategoryId("all");
  }, []);

  useEffect(() => {
    const controller = new AbortController();

    async function fetchCategories() {
      try {
        const res = await fetch("/api/admin/categories", {
          signal: controller.signal,
        });
        if (!res.ok) throw new Error("Failed to fetch categories");

        const data = await res.json();
        if (Array.isArray(data?.categories)) setCategories(data.categories);
      } catch (error) {
        if (error.name === "AbortError") return;
        console.error("Error fetching categories:", error);
        toast.error("Failed to load categories");
      }
    }

    fetchCategories();
    return () => controller.abort();
  }, []);

  // Narrowing the result set while on a later page asked the API for a page
  // that no longer exists, and the empty response read as "no products".
  useEffect(() => {
    setCurrentPage(1);
  }, [debouncedSearch, flags, categoryId, sortBy]);

  const hasRows = products.length > 0;

  useEffect(() => {
    const controller = new AbortController();

    async function fetchProducts() {
      setLoadError(null);
      if (hasRows) setIsRefetching(true);
      else setIsInitialLoad(true);

      try {
        const params = new URLSearchParams();
        if (debouncedSearch) params.set("search", debouncedSearch);
        if (categoryId !== "all") params.set("categoryId", categoryId);

        for (const { key } of FLAG_FILTERS) {
          if (flags[key] !== "all") params.set(key, flags[key]);
        }

        params.set("sortBy", sortBy);
        params.set("page", String(currentPage));
        params.set("limit", String(PAGE_SIZE));

        const res = await fetch(`/api/admin/product?${params}`, {
          signal: controller.signal,
        });

        if (!res.ok) {
          const body = await res.json().catch(() => ({}));
          throw new Error(body.error || `Request failed (${res.status})`);
        }

        const data = await res.json();

        setProducts(Array.isArray(data.products) ? data.products : []);
        setTotalItems(Number(data.total) || 0);
        setTotalPages(Math.max(Number(data.totalPages) || 1, 1));
      } catch (error) {
        if (error.name === "AbortError") return;
        // Reported as a failure rather than as an empty catalogue. The old code
        // toasted and left the table showing "No products found", which is a
        // different problem with a different fix.
        setLoadError(error.message || "Something went wrong.");
        setProducts([]);
        setTotalItems(0);
      } finally {
        if (!controller.signal.aborted) {
          setIsInitialLoad(false);
          setIsRefetching(false);
        }
      }
    }

    fetchProducts();
    return () => controller.abort();
    // `hasRows` only chooses skeleton-vs-dim and must not retrigger the fetch.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedSearch, categoryId, flags, sortBy, currentPage, reloadToken]);

  const handleDeleteProduct = useCallback(
    async (productId) => {
      setDeletingProductId(productId);

      try {
        const res = await fetch("/api/admin/product", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: productId }),
        });

        if (!res.ok) {
          const body = await res.json().catch(() => ({}));
          throw new Error(body.error || "Failed to delete product");
        }

        toast.success("Product deleted");

        // Refetched instead of spliced out of local state: removing a row from
        // a paginated view leaves the page short and the totals stale.
        setReloadToken((token) => token + 1);
      } catch (error) {
        console.error("Error deleting product:", error);
        toast.error(error.message || "Failed to delete product");
      } finally {
        setDeletingProductId(null);
      }
    },
    []
  );

  /**
   * A windowed page list.
   *
   * The pager rendered one button per page from `Array.from({length:
   * totalPages})`, so a catalogue of 600 products produced 60 buttons and blew
   * the layout apart. This keeps at most seven, with ellipses.
   */
  const pageNumbers = useMemo(() => {
    const windowSize = 7;
    if (totalPages <= windowSize) {
      return Array.from({ length: totalPages }, (_, index) => index + 1);
    }

    const pages = new Set([1, totalPages, currentPage]);
    pages.add(Math.max(1, currentPage - 1));
    pages.add(Math.min(totalPages, currentPage + 1));

    const sorted = [...pages].sort((a, b) => a - b);
    const withGaps = [];

    sorted.forEach((page, index) => {
      if (index > 0 && page - sorted[index - 1] > 1) withGaps.push("gap");
      withGaps.push(page);
    });

    return withGaps;
  }, [currentPage, totalPages]);

  const rangeStart = totalItems === 0 ? 0 : (currentPage - 1) * PAGE_SIZE + 1;
  const rangeEnd = Math.min(currentPage * PAGE_SIZE, totalItems);
  const isBusy = isInitialLoad || isRefetching;

  const selectCls =
    "h-10 rounded-xl border-border bg-card text-sm text-foreground shadow-sm";

  const emptyState = hasActiveFilters ? (
    <StateBlock
      icon={Search}
      title="No products match these filters"
      description="Try a different category, clear a flag, or search for something else."
    >
      <button
        type="button"
        onClick={clearAllFilters}
        className="mt-1 inline-flex items-center gap-2 rounded-xl border border-border bg-card px-4 py-2 text-xs font-semibold text-foreground shadow-sm transition-all hover:bg-muted"
      >
        <RotateCcw className="h-3 w-3" />
        Clear all filters
      </button>
    </StateBlock>
  ) : (
    <StateBlock
      icon={PackageX}
      title="No products yet"
      description="Add your first product and it will show up here."
    >
      <Button
        onClick={() => router.push("/dashboard/product/add")}
        className="mt-1 bg-indigo-600 text-white hover:bg-indigo-700"
      >
        <Plus className="mr-2 h-4 w-4" />
        Add product
      </Button>
    </StateBlock>
  );

  return (
    <div className="min-h-screen bg-background p-4 sm:p-6">
      <div className="mx-auto max-w-[1500px] space-y-5">
        {/* ── Header ── */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600 shadow-md">
              <Package className="h-5 w-5 text-white" />
            </span>
            <div>
              <h1 className="text-xl font-bold tracking-tight text-foreground">
                Product Management
              </h1>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {isInitialLoad
                  ? "Loading products…"
                  : `${totalItems.toLocaleString("en-BD")} ${
                      totalItems === 1 ? "product" : "products"
                    }${hasActiveFilters ? " matching filters" : ""}`}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setReloadToken((token) => token + 1)}
              disabled={isBusy}
              className="inline-flex items-center gap-2 rounded-xl border border-border bg-card px-4 py-2 text-xs font-semibold text-foreground shadow-sm transition-all hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${isBusy ? "animate-spin" : ""}`}
              />
              Refresh
            </button>
            <Button
              onClick={() => router.push("/dashboard/product/add")}
              className="rounded-xl bg-indigo-600 px-5 font-semibold text-white shadow-md hover:bg-indigo-700"
            >
              <Plus className="mr-2 h-4 w-4" />
              Add product
            </Button>
          </div>
        </div>

        {/* ── Filters ── */}
        <div className="space-y-4 rounded-2xl border border-border bg-card p-4 shadow-sm">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <div className="relative xl:col-span-2">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Search products by name…"
                aria-label="Search products"
                className="h-10 rounded-xl border-border bg-card pl-9 text-sm text-foreground shadow-sm"
              />
            </div>

            <div>
              <Label htmlFor="category-filter" className="sr-only">
                Category
              </Label>
              <Select value={categoryId} onValueChange={setCategoryId}>
                <SelectTrigger id="category-filter" className={`w-full ${selectCls}`}>
                  <SelectValue placeholder="All categories" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All categories</SelectItem>
                  {categories.map((category) => (
                    <SelectItem key={category.id} value={category.id}>
                      {category.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div>
              <Label htmlFor="sort-by" className="sr-only">
                Sort by
              </Label>
              <Select value={sortBy} onValueChange={setSortBy}>
                <SelectTrigger id="sort-by" className={`w-full ${selectCls}`}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {SORT_OPTIONS.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="flex flex-wrap items-end gap-3 border-t border-border pt-3">
            {FLAG_FILTERS.map(({ key, label }) => (
              <div key={key} className="w-[calc(50%-0.375rem)] sm:w-36">
                <Label
                  htmlFor={`flag-${key}`}
                  className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-muted-foreground"
                >
                  {label}
                </Label>
                <Select
                  value={flags[key]}
                  onValueChange={(value) =>
                    setFlags((previous) => ({ ...previous, [key]: value }))
                  }
                >
                  <SelectTrigger id={`flag-${key}`} className={`w-full ${selectCls}`}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Any</SelectItem>
                    <SelectItem value="true">Yes</SelectItem>
                    <SelectItem value="false">No</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            ))}

            {hasActiveFilters ? (
              <button
                type="button"
                onClick={clearAllFilters}
                className="ml-auto inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-semibold text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <RotateCcw className="h-3 w-3" />
                Clear all
              </button>
            ) : null}
          </div>
        </div>

        {/* ── Results ── */}
        <div className="relative overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
          {isRefetching ? (
            <div
              role="status"
              aria-label="Refreshing products"
              className="absolute inset-x-0 top-0 z-10 h-0.5 animate-pulse bg-indigo-500"
            />
          ) : null}

          {loadError ? (
            <StateBlock
              icon={WifiOff}
              tone="danger"
              title="Could not load products"
              description={loadError}
            >
              <button
                type="button"
                onClick={() => setReloadToken((token) => token + 1)}
                className="mt-1 inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-sm transition-all hover:bg-indigo-700"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                Try again
              </button>
            </StateBlock>
          ) : (
            <>
              <div
                className={`overflow-x-auto ${
                  isRefetching ? "opacity-60 transition-opacity" : ""
                }`}
                aria-busy={isBusy}
              >
                <Table>
                  <TableHeader>
                    <TableRow className="border-b border-border bg-muted/60 hover:bg-muted/60">
                      {TABLE_COLUMNS.map((column) => (
                        <TableHead
                          key={column}
                          className={`whitespace-nowrap px-4 py-3 text-[11px] font-semibold uppercase tracking-widest text-muted-foreground ${
                            column === "Actions" ? "text-right" : "text-left"
                          }`}
                        >
                          {column}
                        </TableHead>
                      ))}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {isInitialLoad ? (
                      <TableSkeleton />
                    ) : products.length > 0 ? (
                      products.map((product) => (
                        <TableRow
                          key={product.id}
                          className="border-b border-border transition-colors last:border-0 hover:bg-accent/50"
                        >
                          <TableCell className="px-4 py-3">
                            <Avatar className="h-10 w-10 rounded-lg shadow-sm">
                              {product.mainImage ? (
                                <AvatarImage
                                  src={product.mainImage}
                                  alt={product.name}
                                  className="object-cover"
                                />
                              ) : null}
                              <AvatarFallback className="rounded-lg bg-muted text-xs font-semibold text-muted-foreground">
                                {product.name?.charAt(0)?.toUpperCase() ?? "?"}
                              </AvatarFallback>
                            </Avatar>
                          </TableCell>

                          <TableCell className="max-w-[260px] px-4 py-3">
                            <p className="truncate font-semibold text-foreground">
                              {product.name}
                            </p>
                            <p className="truncate font-mono text-[11px] text-muted-foreground">
                              {product.slug}
                            </p>
                          </TableCell>

                          <TableCell className="whitespace-nowrap px-4 py-3">
                            <span className="font-bold tabular-nums text-foreground">
                              {formatBdt(product.price)}
                            </span>
                            {product.oldPrice ? (
                              <span className="ml-1.5 text-xs text-muted-foreground line-through">
                                {formatBdt(product.oldPrice)}
                              </span>
                            ) : null}
                          </TableCell>

                          <TableCell className="whitespace-nowrap px-4 py-3 text-sm tabular-nums text-muted-foreground">
                            {/* 0 means no cost has been recorded, which is what
                                every product held before the forms captured it. */}
                            {product.buyingPrice > 0 ? (
                              formatBdt(product.buyingPrice)
                            ) : (
                              <span
                                className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400"
                                title="No cost recorded — profit reports will read this product as pure margin"
                              >
                                <AlertTriangle className="h-3 w-3" />
                                Not set
                              </span>
                            )}
                          </TableCell>

                          <TableCell className="px-4 py-3">
                            <MarginCell
                              price={product.price}
                              buyingPrice={product.buyingPrice}
                            />
                          </TableCell>

                          <TableCell className="px-4 py-3">
                            <span
                              className={`text-sm font-semibold tabular-nums ${
                                product.stockAmount === 0
                                  ? "text-red-600 dark:text-red-400"
                                  : product.stockAmount <= 5
                                    ? "text-amber-600 dark:text-amber-400"
                                    : "text-foreground"
                              }`}
                            >
                              {product.stockAmount}
                            </span>
                          </TableCell>

                          <TableCell className="whitespace-nowrap px-4 py-3 text-sm text-muted-foreground">
                            {product.category?.name || "—"}
                          </TableCell>

                          <TableCell className="px-4 py-3 text-sm tabular-nums text-muted-foreground">
                            {product.views ?? 0}
                          </TableCell>

                          <TableCell className="px-4 py-3 text-sm tabular-nums text-muted-foreground">
                            {product.totalSales ?? 0}
                          </TableCell>

                          <TableCell className="whitespace-nowrap px-4 py-3 text-sm text-muted-foreground">
                            {/* The API sends the string "N/A" when a product has
                                no reviews, which used to render as "N/A ★". */}
                            {product.rating && product.rating !== "N/A" ? (
                              <>{product.rating} ★</>
                            ) : (
                              "—"
                            )}
                          </TableCell>

                          <TableCell className="px-4 py-3">
                            <StatusBadge isActive={product.isActive} />
                          </TableCell>

                          <TableCell className="px-4 py-3">
                            <div className="flex items-center justify-end gap-2">
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() =>
                                  router.push(
                                    `/dashboard/product/edit/${product.id}`
                                  )
                                }
                                disabled={deletingProductId === product.id}
                                className="rounded-lg border-border bg-card font-medium text-muted-foreground shadow-sm hover:bg-muted"
                              >
                                <Edit className="mr-1 h-3.5 w-3.5" />
                                Edit
                              </Button>

                              <AlertDialog>
                                <AlertDialogTrigger asChild>
                                  <Button
                                    variant="outline"
                                    size="sm"
                                    disabled={deletingProductId === product.id}
                                    aria-label={`Delete ${product.name}`}
                                    className="rounded-lg border-red-300 bg-card font-medium text-red-600 shadow-sm hover:bg-red-50 dark:border-red-400/30 dark:hover:bg-red-400/10 dark:hover:text-red-300"
                                  >
                                    {deletingProductId === product.id ? (
                                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                    ) : (
                                      <>
                                        <Trash2 className="mr-1 h-3.5 w-3.5" />
                                        Delete
                                      </>
                                    )}
                                  </Button>
                                </AlertDialogTrigger>
                                <AlertDialogContent className="z-[1000] rounded-2xl border-border bg-card text-foreground">
                                  <AlertDialogHeader>
                                    <AlertDialogTitle className="text-lg font-bold">
                                      Delete this product?
                                    </AlertDialogTitle>
                                    <AlertDialogDescription className="text-muted-foreground">
                                      <strong className="text-foreground">
                                        {product.name}
                                      </strong>{" "}
                                      will be removed permanently. This cannot be
                                      undone. Products that already appear on an
                                      order cannot be deleted — hide them instead
                                      by turning off Active.
                                    </AlertDialogDescription>
                                  </AlertDialogHeader>
                                  <AlertDialogFooter>
                                    <AlertDialogCancel className="rounded-xl border-border hover:bg-muted">
                                      Cancel
                                    </AlertDialogCancel>
                                    <AlertDialogAction
                                      onClick={() =>
                                        handleDeleteProduct(product.id)
                                      }
                                      className="rounded-xl bg-red-600 font-medium text-white hover:bg-red-700"
                                    >
                                      Delete permanently
                                    </AlertDialogAction>
                                  </AlertDialogFooter>
                                </AlertDialogContent>
                              </AlertDialog>
                            </div>
                          </TableCell>
                        </TableRow>
                      ))
                    ) : (
                      <TableRow className="hover:bg-transparent">
                        <TableCell
                          colSpan={TABLE_COLUMNS.length}
                          className="p-0"
                        >
                          {emptyState}
                        </TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
              </div>

              {/* ── Pagination ── */}
              {products.length > 0 || isInitialLoad ? (
                <div className="flex flex-col gap-3 border-t border-border bg-muted/40 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between">
                  <div className="text-xs text-muted-foreground">
                    {isInitialLoad ? (
                      <Skeleton className="h-3 w-44" />
                    ) : (
                      <p>
                        Showing{" "}
                        <span className="font-semibold tabular-nums text-foreground">
                          {rangeStart}–{rangeEnd}
                        </span>{" "}
                        of{" "}
                        <span className="font-semibold tabular-nums text-foreground">
                          {totalItems.toLocaleString("en-BD")}
                        </span>{" "}
                        products
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    <PageBtn
                      onClick={() => setCurrentPage(1)}
                      disabled={currentPage === 1 || isBusy}
                      label="First page"
                    >
                      <ChevronsLeft className="h-3.5 w-3.5" />
                    </PageBtn>
                    <PageBtn
                      onClick={() =>
                        setCurrentPage((page) => Math.max(1, page - 1))
                      }
                      disabled={currentPage === 1 || isBusy}
                      label="Previous page"
                    >
                      <ChevronLeft className="h-3.5 w-3.5" />
                    </PageBtn>

                    {pageNumbers.map((page, index) =>
                      page === "gap" ? (
                        <span
                          key={`gap-${index}`}
                          aria-hidden="true"
                          className="px-1 text-xs text-muted-foreground"
                        >
                          …
                        </span>
                      ) : (
                        <button
                          key={page}
                          type="button"
                          onClick={() => setCurrentPage(page)}
                          disabled={isBusy}
                          aria-current={page === currentPage ? "page" : undefined}
                          className={`inline-flex h-8 min-w-8 items-center justify-center rounded-lg border px-2 text-xs font-semibold tabular-nums shadow-sm transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 ${
                            page === currentPage
                              ? "border-indigo-600 bg-indigo-600 text-white"
                              : "border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground"
                          }`}
                        >
                          {page}
                        </button>
                      )
                    )}

                    <PageBtn
                      onClick={() =>
                        setCurrentPage((page) => Math.min(totalPages, page + 1))
                      }
                      disabled={currentPage >= totalPages || isBusy}
                      label="Next page"
                    >
                      <ChevronRight className="h-3.5 w-3.5" />
                    </PageBtn>
                    <PageBtn
                      onClick={() => setCurrentPage(totalPages)}
                      disabled={currentPage >= totalPages || isBusy}
                      label="Last page"
                    >
                      <ChevronsRight className="h-3.5 w-3.5" />
                    </PageBtn>
                  </div>
                </div>
              ) : null}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
