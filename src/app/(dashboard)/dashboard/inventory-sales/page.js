"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Check,
  ChevronsUpDown,
  ShoppingCart,
  Plus,
  Trash2,
  Loader2,
  AlertCircle,
  BarChart3,
  RefreshCw,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import AdminPageHeader from "@/components/Admin/Dashboard/AdminPageHeader";
import ExportMenu from "@/components/Admin/Dashboard/ExportMenu";
import { ConfirmDialog, ListPagination } from "@/components/Admin/Dashboard/AdminListParts";
import { BD_TIME_ZONE, formatDate } from "@/lib/format";

const tk = (n) =>
  "৳" + Number(n || 0).toLocaleString("en-BD", { maximumFractionDigits: 0 });

const pct = (n) =>
  (isNaN(n) || !isFinite(n) ? "0" : Number(n).toFixed(1)) + "%";

const MONTHS = [
  { v: 1, l: "January" },
  { v: 2, l: "February" },
  { v: 3, l: "March" },
  { v: 4, l: "April" },
  { v: 5, l: "May" },
  { v: 6, l: "June" },
  { v: 7, l: "July" },
  { v: 8, l: "August" },
  { v: 9, l: "September" },
  { v: 10, l: "October" },
  { v: 11, l: "November" },
  { v: 12, l: "December" },
];

const NOW = new Date();

const PAGE_SIZE = 20;

// "Nov 2026" — the month a sale is counted in for the reports.
const monthYear = (sale) =>
  `${MONTHS.find((m) => m.v === sale.month)?.l?.slice(0, 3) ?? ""} ${sale.year}`;

// True when the sale is counted in the same month it was recorded, which is
// the normal case. Compared in Bangladesh time, like every date on the site.
const isSameMonth = (sale) => {
  if (!sale?.createdAt) return true;
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: BD_TIME_ZONE,
    month: "numeric",
    year: "numeric",
  }).formatToParts(new Date(sale.createdAt));
  const read = (type) => Number(parts.find((p) => p.type === type)?.value);
  return read("month") === sale.month && read("year") === sale.year;
};

// Margin is the one figure to read first, so it is the only number on this
// page that carries colour. Matches the inventory list.
function marginTone(margin) {
  if (margin >= 20) return "text-emerald-600";
  if (margin >= 10) return "text-amber-700";
  return "text-red-600";
}

/* ── One figure from the period ──────────────────────────────── */
function Total({ label, value, sub }) {
  return (
    <div className="rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 p-4">
      <p className="truncate text-sm text-gray-500 dark:text-gray-400">{label}</p>
      <p className="mt-1 text-xl font-semibold tabular-nums text-gray-900 dark:text-gray-100">{value}</p>
      {sub && <p className="mt-1 text-xs tabular-nums text-gray-500 dark:text-gray-400">{sub}</p>}
    </div>
  );
}

/* ── Product picker ──────────────────────────────────────────────
   A shop can carry hundreds of lines, so the sale starts by finding
   one. Typing matches the brand, the model and the variant, and each
   row shows what is left on the shelf.                              */
function ProductPicker({ products, value, onChange }) {
  const [open, setOpen] = useState(false);
  const selected = products.find((p) => p.id === value);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          id="sale-product"
          variant="outline"
          role="combobox"
          aria-expanded={open}
          disabled={products.length === 0}
          className="w-full justify-between px-3 font-normal"
        >
          {selected ? (
            <span className="truncate">
              {selected.brandName} {selected.model}
              {selected.variant && (
                <span className="text-gray-500 dark:text-gray-400"> · {selected.variant}</span>
              )}
            </span>
          ) : (
            <span className="text-gray-500 dark:text-gray-400">
              {products.length ? "Search a product" : "Nothing in stock"}
            </span>
          )}
          <ChevronsUpDown className="ml-2 size-4 shrink-0 text-gray-400 dark:text-gray-500" aria-hidden="true" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-[var(--radix-popover-trigger-width)] p-0"
      >
        <Command
          filter={(itemValue, search) =>
            itemValue.toLowerCase().includes(search.toLowerCase()) ? 1 : 0
          }
        >
          <CommandInput placeholder="Brand, model or variant" />
          <CommandList>
            <CommandEmpty className="py-6 text-center text-sm text-gray-500 dark:text-gray-400">
              Nothing matches that
            </CommandEmpty>
            <CommandGroup>
              {products.map((p) => (
                <CommandItem
                  key={p.id}
                  // Searched against, so typing a variant finds the line too.
                  value={`${p.brandName} ${p.model} ${p.variant || ""}`}
                  onSelect={() => {
                    onChange(p.id);
                    setOpen(false);
                  }}
                  className="gap-3"
                >
                  <Check
                    className={`size-4 shrink-0 ${value === p.id ? "opacity-100" : "opacity-0"}`}
                    aria-hidden="true"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-gray-900 dark:text-gray-100">
                      {p.brandName} {p.model}
                    </span>
                    {p.variant && (
                      <span className="block truncate text-xs text-gray-500 dark:text-gray-400">
                        {p.variant}
                      </span>
                    )}
                  </span>
                  <span className="shrink-0 text-xs tabular-nums text-gray-500 dark:text-gray-400">
                    {p.stock} left
                  </span>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

/* ── Mobile sale card ────────────────────────────────────────── */
function SaleCard({ sale, onDelete, deleting }) {
  const [open, setOpen] = useState(false);

  return (
    <div className="rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900">
      <button
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex w-full items-start gap-3 p-4 text-left"
      >
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="truncate font-medium text-gray-900 dark:text-gray-100">
                {sale.product?.brandName} {sale.product?.model}
              </p>
              {sale.product?.variant && (
                <p className="truncate text-sm text-gray-500 dark:text-gray-400">{sale.product.variant}</p>
              )}
            </div>
            {open ? (
              <ChevronUp className="size-4 shrink-0 text-gray-400 dark:text-gray-500" aria-hidden="true" />
            ) : (
              <ChevronDown className="size-4 shrink-0 text-gray-400 dark:text-gray-500" aria-hidden="true" />
            )}
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
            <span className="tabular-nums text-gray-500 dark:text-gray-400">
              {sale.qty} × <span className="text-gray-900 dark:text-gray-100">{tk(sale.sellPrice)}</span>
            </span>
            <span className={`tabular-nums font-medium ${marginTone(sale.margin)}`}>
              {pct(sale.margin)}
            </span>
            <span className="tabular-nums text-gray-500 dark:text-gray-400">
              {tk(sale.profit)} profit
            </span>
          </div>
          <p className="mt-2 text-sm tabular-nums text-gray-500 dark:text-gray-400">
            {formatDate(sale.createdAt, { withTime: true })}
          </p>
        </div>
      </button>

      {open && (
        <div className="border-t border-gray-100 dark:border-gray-800 px-4 pb-4">
          <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-4 text-sm">
            <div>
              <dt className="text-gray-500 dark:text-gray-400">Revenue</dt>
              <dd className="mt-1 font-medium tabular-nums text-gray-900 dark:text-gray-100">
                {tk(sale.revenue)}
              </dd>
            </div>
            <div>
              <dt className="text-gray-500 dark:text-gray-400">Buy cost</dt>
              <dd className="mt-1 font-medium tabular-nums text-gray-900 dark:text-gray-100">{tk(sale.cost)}</dd>
            </div>
            <div>
              <dt className="text-gray-500 dark:text-gray-400">Buy price</dt>
              <dd className="mt-1 tabular-nums text-gray-900 dark:text-gray-100">{tk(sale.buyPrice)}</dd>
            </div>
            <div>
              <dt className="text-gray-500 dark:text-gray-400">Counted in</dt>
              <dd className="mt-1 tabular-nums text-gray-900 dark:text-gray-100">{monthYear(sale)}</dd>
            </div>
            {sale.note && (
              <div className="col-span-2">
                <dt className="text-gray-500 dark:text-gray-400">Note</dt>
                <dd className="mt-1 text-gray-900 dark:text-gray-100">{sale.note}</dd>
              </div>
            )}
          </dl>

          <Button
            variant="outline"
            size="sm"
            className="mt-4 w-full gap-2 text-red-600 hover:text-red-700"
            onClick={() => onDelete(sale)}
            disabled={deleting === sale.id}
          >
            {deleting === sale.id ? (
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <Trash2 className="size-4" aria-hidden="true" />
            )}
            Undo this sale
          </Button>
        </div>
      )}
    </div>
  );
}

// The current year and the four before it, so the list never goes stale.
const YEAR_OPTIONS = Array.from({ length: 5 }, (_, i) => new Date().getFullYear() - 4 + i);

export default function SalesPage() {
  const [products, setProducts] = useState([]);
  const [sales, setSales] = useState([]);
  const [totals, setTotals] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formErr, setFormErr] = useState("");
  const [toRemove, setToRemove] = useState(null);
  const [deleting, setDeleting] = useState(null);

  const [filterMonth, setFilterMonth] = useState("all");
  const [filterYear, setFilterYear] = useState(String(NOW.getFullYear()));
  const [page, setPage] = useState(1);
  const [pageInfo, setPageInfo] = useState({ total: 0, totalPages: 1 });

  const [fProduct, setFProduct] = useState("");
  const [fQty, setFQty] = useState("1");
  const [fPrice, setFPrice] = useState("");
  const [fMonth, setFMonth] = useState(String(NOW.getMonth() + 1));
  const [fYear, setFYear] = useState(String(NOW.getFullYear()));
  const [fNote, setFNote] = useState("");

  const selectedProduct = products.find((p) => p.id === fProduct);
  const previewQty = parseInt(fQty, 10) || 0;
  const previewPrice = parseFloat(fPrice) || 0;
  const previewRevenue = previewPrice * previewQty;
  const previewCost = selectedProduct ? selectedProduct.buyPrice * previewQty : 0;
  const previewProfit = previewRevenue - previewCost;
  const previewMargin = previewCost > 0 ? (previewProfit / previewCost) * 100 : 0;

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const query = new URLSearchParams({ page: String(page), limit: String(PAGE_SIZE) });
      if (filterYear) query.set("year", filterYear);
      if (filterMonth !== "all") query.set("month", filterMonth);

      const [pRes, sRes] = await Promise.all([
        fetch("/api/admin/inventory/products"),
        fetch(`/api/admin/inventory/sales?${query}`),
      ]);
      const [pData, sData] = await Promise.all([pRes.json(), sRes.json()]);
      if (!pRes.ok) throw new Error(pData.error || "Could not load the stock list");
      if (!sRes.ok) throw new Error(sData.error || "Could not load the sales");
      setProducts(pData.products || []);
      setSales(sData.sales || []);
      setTotals(sData.totals || {});
      setPageInfo({
        total: sData.total || 0,
        totalPages: sData.totalPages || 1,
      });
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [filterMonth, filterYear, page]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const openForm = () => {
    setFProduct("");
    setFQty("1");
    setFPrice("");
    setFNote("");
    setFMonth(String(NOW.getMonth() + 1));
    setFYear(String(NOW.getFullYear()));
    setFormErr("");
    setShowForm(true);
  };

  const onProductChange = (id) => {
    setFProduct(id);
    const product = products.find((item) => item.id === id);
    if (product) setFPrice(String(product.sellPrice));
  };

  const handleSave = async () => {
    setFormErr("");
    setSaving(true);
    try {
      if (!fProduct) {
        setFormErr("Choose a product");
        return;
      }
      if (!fQty || parseInt(fQty, 10) <= 0) {
        setFormErr("Quantity must be at least 1");
        return;
      }
      if (!fPrice || parseFloat(fPrice) <= 0) {
        setFormErr("Sell price must be more than 0");
        return;
      }

      const res = await fetch("/api/admin/inventory/sales", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productId: fProduct,
          qty: parseInt(fQty, 10),
          sellPrice: parseFloat(fPrice),
          month: parseInt(fMonth, 10),
          year: parseInt(fYear, 10),
          note: fNote,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not record the sale");
      setShowForm(false);
      // The newest sale is at the top of the first page, so show it there.
      if (page === 1) loadAll();
      else setPage(1);
    } catch (e) {
      setFormErr(e.message);
    } finally {
      setSaving(false);
    }
  };

  const confirmRemove = async () => {
    setDeleting(toRemove.id);
    try {
      await fetch(`/api/admin/inventory/sales/${toRemove.id}`, { method: "DELETE" });
      setToRemove(null);
      // Undoing the only row on the last page would leave it empty.
      if (sales.length === 1 && page > 1) setPage(page - 1);
      else loadAll();
    } finally {
      setDeleting(null);
    }
  };

  const inStock = products.filter((p) => p.stock > 0);
  const saleWord = (n) => `${n} ${n === 1 ? "sale" : "sales"}`;
  const period =
    filterMonth === "all"
      ? filterYear
      : `${MONTHS.find((m) => m.v === Number(filterMonth))?.l} ${filterYear}`;

  return (
    <div className="space-y-6 p-4 sm:p-6">
      <AdminPageHeader
        title="Sales"
        description={`${saleWord(pageInfo.total)} in ${period}`}
        actions={
          <>
            <Button variant="outline" asChild className="gap-2">
              <Link href="/dashboard/inventory-reports">
                <BarChart3 className="size-4" aria-hidden="true" />
                Reports
              </Link>
            </Button>
            <ExportMenu
              endpoint="/api/admin/inventory/sales/export"
              params={{
                year: filterYear,
                ...(filterMonth !== "all" ? { month: filterMonth } : {}),
              }}
              dateLabel="Date recorded"
              disabled={loading || pageInfo.total === 0}
            />
            <Button
              variant="outline"
              size="icon"
              onClick={loadAll}
              disabled={loading}
              aria-label="Reload the sales"
            >
              <RefreshCw
                className={`size-4 ${loading ? "animate-spin" : ""}`}
                aria-hidden="true"
              />
            </Button>
            <Button className="gap-2" onClick={openForm}>
              <Plus className="size-4" aria-hidden="true" />
              Record a sale
            </Button>
          </>
        }
      />

      {error && (
        <Alert variant="destructive">
          <AlertCircle className="size-4" aria-hidden="true" />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Total label="Revenue" value={tk(totals.revenue)} sub={`in ${period}`} />
        <Total label="Buy cost" value={tk(totals.cost)} sub="what the stock cost" />
        <Total
          label="Profit"
          value={tk(totals.profit)}
          sub={
            totals.cost > 0
              ? `${pct((totals.profit / totals.cost) * 100)} on cost`
              : "no cost recorded"
          }
        />
        <Total
          label="Units sold"
          value={totals.units || 0}
          sub={`across ${saleWord(totals.count || 0)}`}
        />
      </div>

      <div className="rounded-2xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900">
        <div className="flex flex-wrap items-center gap-3 border-b border-gray-100 dark:border-gray-800 p-4">
          <Select value={filterMonth} onValueChange={(v) => { setFilterMonth(v); setPage(1); }}>
            <SelectTrigger className="w-40" aria-label="Filter by month">
              <SelectValue placeholder="Month" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Every month</SelectItem>
              {MONTHS.map((m) => (
                <SelectItem key={m.v} value={String(m.v)}>
                  {m.l}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select value={filterYear} onValueChange={(v) => { setFilterYear(v); setPage(1); }}>
            <SelectTrigger className="w-28" aria-label="Filter by year">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {YEAR_OPTIONS.map((y) => (
                <SelectItem key={y} value={String(y)}>
                  {y}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="size-6 animate-spin text-gray-400 dark:text-gray-500" aria-hidden="true" />
          </div>
        ) : sales.length === 0 ? (
          <div className="px-4 py-20 text-center">
            <ShoppingCart className="mx-auto size-6 text-gray-400 dark:text-gray-500" aria-hidden="true" />
            <p className="mt-3 text-sm text-gray-900 dark:text-gray-100">No sales in {period}</p>
            <Button className="mt-4 gap-2" onClick={openForm}>
              <Plus className="size-4" aria-hidden="true" />
              Record a sale
            </Button>
          </div>
        ) : (
          <>
            {/* Phone: one card per sale */}
            <div className="space-y-3 p-4 md:hidden">
              {sales.map((sale) => (
                <SaleCard
                  key={sale.id}
                  sale={sale}
                  onDelete={setToRemove}
                  deleting={deleting}
                />
              ))}
            </div>

            {/* Desktop: the day book */}
            <div className="hidden overflow-x-auto md:block">
              <Table>
                <TableHeader>
                  <TableRow className="bg-gray-50 dark:bg-gray-800/60 hover:bg-gray-50 hover:dark:bg-gray-800/60">
                    <TableHead>Product</TableHead>
                    <TableHead className="text-right">Qty</TableHead>
                    <TableHead className="text-right">Buy</TableHead>
                    <TableHead className="text-right">Sell</TableHead>
                    <TableHead className="text-right">Profit</TableHead>
                    <TableHead className="text-right">Margin</TableHead>
                    <TableHead>Date</TableHead>
                    <TableHead>Note</TableHead>
                    <TableHead>
                      <span className="sr-only">Actions</span>
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {sales.map((sale) => (
                    <TableRow key={sale.id} className="hover:bg-gray-50/70 hover:dark:bg-gray-800/70">
                      <TableCell>
                        <div className="font-medium text-gray-900 dark:text-gray-100">
                          {sale.product?.brandName} {sale.product?.model}
                        </div>
                        {sale.product?.variant && (
                          <div className="text-sm text-gray-500 dark:text-gray-400">{sale.product.variant}</div>
                        )}
                      </TableCell>
                      <TableCell className="text-right tabular-nums text-gray-900 dark:text-gray-100">
                        {sale.qty}
                      </TableCell>
                      <TableCell className="text-right tabular-nums text-gray-500 dark:text-gray-400">
                        {tk(sale.buyPrice)}
                      </TableCell>
                      <TableCell className="text-right font-medium tabular-nums text-gray-900 dark:text-gray-100">
                        {tk(sale.sellPrice)}
                      </TableCell>
                      <TableCell className="text-right font-medium tabular-nums text-gray-900 dark:text-gray-100">
                        {tk(sale.profit)}
                      </TableCell>
                      <TableCell
                        className={`text-right font-medium tabular-nums ${marginTone(sale.margin)}`}
                      >
                        {pct(sale.margin)}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-sm">
                        <div className="tabular-nums text-gray-900 dark:text-gray-100">
                          {formatDate(sale.createdAt, { withTime: true })}
                        </div>
                        {/* The month a sale is counted in is chosen when it is
                            recorded, so it can differ from the day it was
                            entered. Only show it when it actually does. */}
                        {!isSameMonth(sale) && (
                          <div className="text-xs text-gray-500 dark:text-gray-400">
                            Counted in {monthYear(sale)}
                          </div>
                        )}
                      </TableCell>
                      <TableCell className="max-w-[12rem] truncate text-sm text-gray-500 dark:text-gray-400">
                        {sale.note || "—"}
                      </TableCell>
                      <TableCell>
                        <div className="flex justify-end">
                          <Button
                            size="icon"
                            variant="ghost"
                            className="size-8 text-gray-500 dark:text-gray-400 hover:text-red-600"
                            onClick={() => setToRemove(sale)}
                            disabled={deleting === sale.id}
                            aria-label={`Undo the sale of ${sale.product?.brandName} ${sale.product?.model}`}
                          >
                            {deleting === sale.id ? (
                              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                            ) : (
                              <Trash2 className="size-4" aria-hidden="true" />
                            )}
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>

            <ListPagination
              page={page}
              totalPages={pageInfo.totalPages}
              total={pageInfo.total}
              pageSize={PAGE_SIZE}
              onPage={setPage}
              noun="sales"
            />
          </>
        )}
      </div>

      {/* Record a sale */}
      <Dialog open={showForm} onOpenChange={setShowForm}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Record a sale</DialogTitle>
          </DialogHeader>

          <div className="space-y-4">
            {formErr && (
              <Alert variant="destructive">
                <AlertCircle className="size-4" aria-hidden="true" />
                <AlertDescription>{formErr}</AlertDescription>
              </Alert>
            )}

            <div className="space-y-2">
              <Label htmlFor="sale-product">Product</Label>
              <ProductPicker
                products={inStock}
                value={fProduct}
                onChange={onProductChange}
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="sale-qty">Quantity</Label>
                <Input
                  id="sale-qty"
                  type="number"
                  inputMode="numeric"
                  value={fQty}
                  onChange={(e) => setFQty(e.target.value)}
                  min="1"
                  max={selectedProduct?.stock}
                  className="tabular-nums"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="sale-price">Sell ৳</Label>
                <Input
                  id="sale-price"
                  type="number"
                  inputMode="numeric"
                  value={fPrice}
                  onChange={(e) => setFPrice(e.target.value)}
                  min="0"
                  className="tabular-nums"
                />
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-baseline gap-2">
                <Label htmlFor="sale-month">Counted in</Label>
                <span className="text-xs text-gray-500 dark:text-gray-400">which month the reports count it</span>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <Select value={fMonth} onValueChange={setFMonth}>
                  <SelectTrigger id="sale-month">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {MONTHS.map((m) => (
                      <SelectItem key={m.v} value={String(m.v)}>
                        {m.l}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Input
                  type="number"
                  inputMode="numeric"
                  value={fYear}
                  onChange={(e) => setFYear(e.target.value)}
                  min="2020"
                  max="2099"
                  aria-label="Year"
                  className="tabular-nums"
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="sale-note" className="flex items-baseline gap-2">
                Note
                <span className="text-xs font-normal text-gray-500 dark:text-gray-400">optional</span>
              </Label>
              <Input
                id="sale-note"
                value={fNote}
                onChange={(e) => setFNote(e.target.value)}
                placeholder="Walk-in customer"
              />
            </div>

            {/* What this sale earns, worked out as you type */}
            {selectedProduct && previewQty > 0 && previewPrice > 0 && (
              <div className="rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/60 p-4">
                <div className="flex items-baseline justify-between gap-4 text-sm">
                  <span className="text-gray-500 dark:text-gray-400">Revenue</span>
                  <span className="font-medium tabular-nums text-gray-900 dark:text-gray-100">
                    {tk(previewRevenue)}
                  </span>
                </div>
                <div className="mt-2 flex items-baseline justify-between gap-4 text-sm">
                  <span className="text-gray-500 dark:text-gray-400">Buy cost</span>
                  <span className="font-medium tabular-nums text-gray-900 dark:text-gray-100">
                    {tk(previewCost)}
                  </span>
                </div>
                <div className="mt-3 flex items-baseline justify-between gap-4 border-t border-gray-200 dark:border-gray-700 pt-3 text-sm">
                  <span className="text-gray-900 dark:text-gray-100">Profit</span>
                  <span className="font-medium tabular-nums text-gray-900 dark:text-gray-100">
                    {tk(previewProfit)}
                  </span>
                </div>
                <div className="mt-2 flex items-baseline justify-between gap-4 text-sm">
                  <span className="text-gray-500 dark:text-gray-400">Margin</span>
                  <span className={`font-medium tabular-nums ${marginTone(previewMargin)}`}>
                    {pct(previewMargin)}
                  </span>
                </div>
              </div>
            )}
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setShowForm(false)} disabled={saving}>
              Cancel
            </Button>
            <Button onClick={handleSave} disabled={saving} className="gap-2">
              {saving && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
              Record sale
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={!!toRemove}
        title="Undo this sale?"
        description={
          toRemove
            ? `${toRemove.qty} × ${toRemove.product?.brandName} ${toRemove.product?.model} goes back on the shelf, and ${tk(toRemove.profit)} comes off the profit for ${monthYear(toRemove)}.`
            : ""
        }
        confirmLabel="Undo sale"
        busy={!!deleting}
        onConfirm={confirmRemove}
        onCancel={() => setToRemove(null)}
      />
    </div>
  );
}
