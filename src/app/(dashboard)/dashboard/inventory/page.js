"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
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
  Package,
  Plus,
  Pencil,
  Trash2,
  Loader2,
  AlertCircle,
  BarChart3,
  ShoppingCart,
  RefreshCw,
  Search,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import AdminPageHeader from "@/components/Admin/Dashboard/AdminPageHeader";
import ExportMenu from "@/components/Admin/Dashboard/ExportMenu";
import { ConfirmDialog, ListPagination } from "@/components/Admin/Dashboard/AdminListParts";
import { formatDate } from "@/lib/format";
import { useDebounce } from "@/lib/useDebounce";

const tk = (n) =>
  "৳" + Number(n || 0).toLocaleString("en-BD", { maximumFractionDigits: 0 });

const pct = (n) =>
  (isNaN(n) || !isFinite(n) ? "0" : Number(n).toFixed(1)) + "%";

// Stock is only worth colouring when it needs attention. A healthy line is
// grey like everything else, so a low or empty one is the thing you see.
const LOW_STOCK_AT = 3;

const PAGE_SIZE = 20;

function stockState(stock) {
  if (stock === 0) return { label: "Out of stock", dot: "bg-red-500", text: "text-red-600" };
  if (stock < LOW_STOCK_AT) return { label: "Low stock", dot: "bg-amber-500", text: "text-amber-700" };
  return { label: "In stock", dot: "bg-gray-300 dark:bg-gray-600", text: "text-gray-500 dark:text-gray-400" };
}

// Margin is the one figure a shopkeeper reads first, so it is the one number
// on this screen that carries colour.
function marginTone(margin) {
  if (margin >= 20) return "text-emerald-600";
  if (margin >= 10) return "text-amber-700";
  return "text-red-600";
}

function StockStatus({ stock }) {
  const s = stockState(stock);
  return (
    <span className={`inline-flex items-center gap-2 whitespace-nowrap text-sm ${s.text}`}>
      <span className={`size-1.5 shrink-0 rounded-full ${s.dot}`} aria-hidden="true" />
      {s.label}
    </span>
  );
}

/* ── A total from the stock book ─────────────────────────────── */
function Total({ label, value, sub }) {
  return (
    <div className="rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 p-4">
      <p className="truncate text-sm text-gray-500 dark:text-gray-400">{label}</p>
      <p className="mt-1 text-xl font-semibold tabular-nums text-gray-900 dark:text-gray-100">{value}</p>
      {sub && <p className="mt-1 text-xs tabular-nums text-gray-500 dark:text-gray-400">{sub}</p>}
    </div>
  );
}

/* ── Mobile product card ─────────────────────────────────────── */
function ProductCard({ p, onEdit, onDelete, deleting }) {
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
              <p className="truncate font-medium text-gray-900 dark:text-gray-100">{p.brandName}</p>
              <p className="truncate text-sm text-gray-500 dark:text-gray-400">
                {p.model}
                {p.variant ? ` · ${p.variant}` : ""}
              </p>
            </div>
            {open ? (
              <ChevronUp className="size-4 shrink-0 text-gray-400 dark:text-gray-500" aria-hidden="true" />
            ) : (
              <ChevronDown className="size-4 shrink-0 text-gray-400 dark:text-gray-500" aria-hidden="true" />
            )}
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
            <span className="tabular-nums text-gray-500 dark:text-gray-400">
              Sell <span className="font-medium text-gray-900 dark:text-gray-100">{tk(p.sellPrice)}</span>
            </span>
            <span className={`tabular-nums font-medium ${marginTone(p.margin)}`}>
              {pct(p.margin)}
            </span>
            <span className="tabular-nums text-gray-500 dark:text-gray-400">
              {p.stock} in stock
            </span>
          </div>
          <div className="mt-2">
            <StockStatus stock={p.stock} />
          </div>
        </div>
      </button>

      {open && (
        <div className="border-t border-gray-100 dark:border-gray-800 px-4 pb-4">
          <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-4 text-sm">
            <div>
              <dt className="text-gray-500 dark:text-gray-400">Buy price</dt>
              <dd className="mt-1 font-medium tabular-nums text-gray-900 dark:text-gray-100">{tk(p.buyPrice)}</dd>
            </div>
            <div>
              <dt className="text-gray-500 dark:text-gray-400">Stock value</dt>
              <dd className="mt-1 font-medium tabular-nums text-gray-900 dark:text-gray-100">{tk(p.stockValue)}</dd>
            </div>
            <div>
              <dt className="text-gray-500 dark:text-gray-400">Units sold</dt>
              <dd className="mt-1 font-medium tabular-nums text-gray-900 dark:text-gray-100">{p.totalUnitsSold}</dd>
            </div>
            <div>
              <dt className="text-gray-500 dark:text-gray-400">Profit earned</dt>
              <dd className="mt-1 font-medium tabular-nums text-gray-900 dark:text-gray-100">{tk(p.totalProfit)}</dd>
            </div>
            <div className="col-span-2">
              <dt className="text-gray-500 dark:text-gray-400">Added</dt>
              <dd className="mt-1 font-medium tabular-nums text-gray-900 dark:text-gray-100">
                {formatDate(p.createdAt, { withTime: true })}
              </dd>
            </div>
          </dl>

          <div className="mt-4 flex gap-2">
            <Button variant="outline" size="sm" className="flex-1 gap-2" onClick={() => onEdit(p)}>
              <Pencil className="size-4" aria-hidden="true" />
              Edit
            </Button>
            <Button
              variant="outline"
              size="sm"
              className="flex-1 gap-2 text-red-600 hover:text-red-700"
              onClick={() => onDelete(p)}
              disabled={deleting === p.id}
            >
              {deleting === p.id ? (
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <Trash2 className="size-4" aria-hidden="true" />
              )}
              Remove
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

const EMPTY_FORM = {
  brandName: "",
  model: "",
  variant: "",
  buyPrice: "",
  sellPrice: "",
  stock: "1",
};

export default function InventoryPage() {
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [showAdd, setShowAdd] = useState(false);
  const [editItem, setEditItem] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [formErr, setFormErr] = useState("");
  const [toRemove, setToRemove] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [page, setPage] = useState(1);
  const [pageInfo, setPageInfo] = useState({ total: 0, totalPages: 1 });
  const [totals, setTotals] = useState({});

  // The list is paged, so searching has to happen on the server — a filter
  // over the rows on screen would only ever find what is already visible.
  const debouncedSearch = useDebounce(search.trim(), 400);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const query = new URLSearchParams({
        page: String(page),
        limit: String(PAGE_SIZE),
      });
      if (debouncedSearch) query.set("search", debouncedSearch);

      const res = await fetch(`/api/admin/inventory/products?${query}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not load the stock list");
      setProducts(data.products || []);
      setTotals(data.totals || {});
      setPageInfo({ total: data.total || 0, totalPages: data.totalPages || 1 });
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [page, debouncedSearch]);

  useEffect(() => {
    load();
  }, [load]);

  const openAdd = () => {
    setForm(EMPTY_FORM);
    setFormErr("");
    setShowAdd(true);
    setEditItem(null);
  };

  const openEdit = (p) => {
    setForm({
      brandName: p.brandName,
      model: p.model,
      variant: p.variant || "",
      buyPrice: String(p.buyPrice),
      sellPrice: String(p.sellPrice),
      stock: String(p.stock),
    });
    setFormErr("");
    setEditItem(p);
    setShowAdd(true);
  };

  const handleSave = async () => {
    setFormErr("");
    setSaving(true);
    try {
      const body = {
        brandName: form.brandName.trim(),
        model: form.model.trim(),
        variant: form.variant.trim(),
        buyPrice: parseFloat(form.buyPrice),
        sellPrice: parseFloat(form.sellPrice),
        stock: parseInt(form.stock, 10) || 0,
      };

      if (!body.brandName || !body.model) {
        setFormErr("Enter the brand and the model");
        return;
      }
      if (!body.buyPrice || body.buyPrice <= 0) {
        setFormErr("Buy price must be more than 0");
        return;
      }
      if (!body.sellPrice || body.sellPrice <= 0) {
        setFormErr("Sell price must be more than 0");
        return;
      }

      const url = editItem
        ? `/api/admin/inventory/products/${editItem.id}`
        : "/api/admin/inventory/products";
      const method = editItem ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not save the product");

      setShowAdd(false);
      load();
    } catch (e) {
      setFormErr(e.message);
    } finally {
      setSaving(false);
    }
  };

  const confirmRemove = async () => {
    setDeleting(toRemove.id);
    try {
      await fetch(`/api/admin/inventory/products/${toRemove.id}`, { method: "DELETE" });
      setToRemove(null);
      load();
    } finally {
      setDeleting(null);
    }
  };

  // Each figure covers the whole catalogue the search matches, not the page.
  const filtered = products;
  const totalStock = totals.units || 0;
  const totalBuyVal = totals.stockAtCost || 0;
  const totalSellVal = totals.stockAtRetail || 0;
  const totalSaleProfit = totals.profitFromSales || 0;

  // Buy price on the shelf against what it will fetch: the number the four
  // totals are really about.
  const heldMargin = totalBuyVal > 0 ? ((totalSellVal - totalBuyVal) / totalBuyVal) * 100 : 0;

  const unitWord = (n) => `${n} ${n === 1 ? "unit" : "units"}`;
  const profitPerUnit =
    (parseFloat(form.sellPrice) || 0) - (parseFloat(form.buyPrice) || 0);
  const formMargin =
    parseFloat(form.buyPrice) > 0
      ? (profitPerUnit / parseFloat(form.buyPrice)) * 100
      : 0;

  return (
    <div className="space-y-6 p-4 sm:p-6">
      <AdminPageHeader
        title="Inventory"
        description={`${pageInfo.total} products · ${unitWord(totalStock)} on the shelf`}
        actions={
          <>
            <Button variant="outline" asChild className="gap-2">
              <Link href="/dashboard/inventory-sales">
                <ShoppingCart className="size-4" aria-hidden="true" />
                Sales
              </Link>
            </Button>
            <Button variant="outline" asChild className="gap-2">
              <Link href="/dashboard/inventory-reports">
                <BarChart3 className="size-4" aria-hidden="true" />
                Reports
              </Link>
            </Button>
            <ExportMenu
              endpoint="/api/admin/inventory/products/export"
              params={debouncedSearch ? { search: debouncedSearch } : {}}
              dateLabel="Date added"
              disabled={loading || pageInfo.total === 0}
            />
            <Button
              variant="outline"
              size="icon"
              onClick={load}
              disabled={loading}
              aria-label="Reload the stock list"
            >
              <RefreshCw
                className={`size-4 ${loading ? "animate-spin" : ""}`}
                aria-hidden="true"
              />
            </Button>
            <Button className="gap-2" onClick={openAdd}>
              <Plus className="size-4" aria-hidden="true" />
              Add product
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

      {/* Four totals from the stock book */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Total
          label="Products"
          value={pageInfo.total}
          sub={`${unitWord(totalStock)} on the shelf`}
        />
        <Total
          label="Stock at cost"
          value={tk(totalBuyVal)}
          sub="what the shelf cost to buy"
        />
        <Total
          label="Stock at retail"
          value={tk(totalSellVal)}
          sub={`${pct(heldMargin)} above cost`}
        />
        <Total
          label="Profit from sales"
          value={tk(totalSaleProfit)}
          sub="earned on every sale so far"
        />
      </div>

      <div className="rounded-2xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900">
        <div className="border-b border-gray-100 dark:border-gray-800 p-4">
          <div className="relative max-w-md">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-gray-400 dark:text-gray-500"
              aria-hidden="true"
            />
            <Input
              placeholder="Brand, model or variant"
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(1); }}
              aria-label="Search the stock list"
              className="pl-9"
            />
          </div>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="size-6 animate-spin text-gray-400 dark:text-gray-500" aria-hidden="true" />
          </div>
        ) : filtered.length === 0 ? (
          <div className="px-4 py-20 text-center">
            <Package className="mx-auto size-6 text-gray-400 dark:text-gray-500" aria-hidden="true" />
            <p className="mt-3 text-sm text-gray-900 dark:text-gray-100">
              {search ? "Nothing matches that search" : "No products yet"}
            </p>
            {!search && (
              <Button className="mt-4 gap-2" onClick={openAdd}>
                <Plus className="size-4" aria-hidden="true" />
                Add the first product
              </Button>
            )}
          </div>
        ) : (
          <>
            {/* Phone: one card per product */}
            <div className="space-y-3 p-4 md:hidden">
              {filtered.map((p) => (
                <ProductCard
                  key={p.id}
                  p={p}
                  onEdit={openEdit}
                  onDelete={setToRemove}
                  deleting={deleting}
                />
              ))}
            </div>

            {/* Desktop: the stock book itself */}
            <div className="hidden overflow-x-auto md:block">
              <Table>
                <TableHeader>
                  <TableRow className="bg-gray-50 dark:bg-gray-800/60 hover:bg-gray-50 hover:dark:bg-gray-800/60">
                    <TableHead>Brand / model</TableHead>
                    <TableHead>Variant</TableHead>
                    <TableHead className="text-right">Buy</TableHead>
                    <TableHead className="text-right">Sell</TableHead>
                    <TableHead className="text-right">Margin</TableHead>
                    <TableHead className="text-right">Stock</TableHead>
                    <TableHead className="text-right">Stock value</TableHead>
                    <TableHead className="text-right">Units sold</TableHead>
                    <TableHead className="text-right">Profit earned</TableHead>
                    <TableHead>Added</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>
                      <span className="sr-only">Actions</span>
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filtered.map((p) => (
                    <TableRow key={p.id} className="hover:bg-gray-50/70 hover:dark:bg-gray-800/70">
                      <TableCell>
                        <div className="font-medium text-gray-900 dark:text-gray-100">{p.brandName}</div>
                        <div className="text-sm text-gray-500 dark:text-gray-400">{p.model}</div>
                      </TableCell>
                      <TableCell className="text-sm text-gray-500 dark:text-gray-400">
                        {p.variant || "—"}
                      </TableCell>
                      <TableCell className="text-right tabular-nums text-gray-500 dark:text-gray-400">
                        {tk(p.buyPrice)}
                      </TableCell>
                      <TableCell className="text-right font-medium tabular-nums text-gray-900 dark:text-gray-100">
                        {tk(p.sellPrice)}
                      </TableCell>
                      <TableCell
                        className={`text-right font-medium tabular-nums ${marginTone(p.margin)}`}
                      >
                        {pct(p.margin)}
                      </TableCell>
                      <TableCell className="text-right font-medium tabular-nums text-gray-900 dark:text-gray-100">
                        {p.stock}
                      </TableCell>
                      <TableCell className="text-right tabular-nums text-gray-500 dark:text-gray-400">
                        {tk(p.stockValue)}
                      </TableCell>
                      <TableCell className="text-right tabular-nums text-gray-500 dark:text-gray-400">
                        {p.totalUnitsSold}
                      </TableCell>
                      <TableCell className="text-right font-medium tabular-nums text-gray-900 dark:text-gray-100">
                        {tk(p.totalProfit)}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-sm tabular-nums text-gray-500 dark:text-gray-400">
                        {formatDate(p.createdAt, { withTime: true })}
                      </TableCell>
                      <TableCell>
                        <StockStatus stock={p.stock} />
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center justify-end gap-1">
                          <Button
                            size="icon"
                            variant="ghost"
                            className="size-8 text-gray-500 dark:text-gray-400 hover:text-gray-900 hover:dark:text-gray-100"
                            onClick={() => openEdit(p)}
                            aria-label={`Edit ${p.brandName} ${p.model}`}
                          >
                            <Pencil className="size-4" aria-hidden="true" />
                          </Button>
                          <Button
                            size="icon"
                            variant="ghost"
                            className="size-8 text-gray-500 dark:text-gray-400 hover:text-red-600"
                            onClick={() => setToRemove(p)}
                            disabled={deleting === p.id}
                            aria-label={`Remove ${p.brandName} ${p.model}`}
                          >
                            {deleting === p.id ? (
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
              noun="products"
            />
          </>
        )}
      </div>

      {/* Add / edit */}
      <Dialog open={showAdd} onOpenChange={setShowAdd}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>{editItem ? "Edit product" : "Add product"}</DialogTitle>
          </DialogHeader>

          <div className="space-y-4">
            {formErr && (
              <Alert variant="destructive">
                <AlertCircle className="size-4" aria-hidden="true" />
                <AlertDescription>{formErr}</AlertDescription>
              </Alert>
            )}

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="brand">Brand</Label>
                <Input
                  id="brand"
                  value={form.brandName}
                  onChange={(e) => setForm((f) => ({ ...f, brandName: e.target.value }))}
                  placeholder="Samsung"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="model">Model</Label>
                <Input
                  id="model"
                  value={form.model}
                  onChange={(e) => setForm((f) => ({ ...f, model: e.target.value }))}
                  placeholder="Galaxy A55"
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label htmlFor="variant" className="flex items-baseline gap-2">
                Variant
                <span className="text-xs font-normal text-gray-500 dark:text-gray-400">optional</span>
              </Label>
              <Input
                id="variant"
                value={form.variant}
                onChange={(e) => setForm((f) => ({ ...f, variant: e.target.value }))}
                placeholder="8/128GB"
              />
            </div>

            <div className="grid grid-cols-3 gap-4">
              <div className="space-y-2">
                <Label htmlFor="buy">Buy ৳</Label>
                <Input
                  id="buy"
                  type="number"
                  inputMode="numeric"
                  value={form.buyPrice}
                  onChange={(e) => setForm((f) => ({ ...f, buyPrice: e.target.value }))}
                  placeholder="0"
                  min="0"
                  className="tabular-nums"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="sell">Sell ৳</Label>
                <Input
                  id="sell"
                  type="number"
                  inputMode="numeric"
                  value={form.sellPrice}
                  onChange={(e) => setForm((f) => ({ ...f, sellPrice: e.target.value }))}
                  placeholder="0"
                  min="0"
                  className="tabular-nums"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="qty">Quantity</Label>
                <Input
                  id="qty"
                  type="number"
                  inputMode="numeric"
                  value={form.stock}
                  onChange={(e) => setForm((f) => ({ ...f, stock: e.target.value }))}
                  placeholder="0"
                  min="0"
                  className="tabular-nums"
                />
              </div>
            </div>

            {/* What this line earns, worked out as you type */}
            {form.buyPrice && form.sellPrice && (
              <div className="rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/60 p-4">
                <div className="flex items-baseline justify-between gap-4 text-sm">
                  <span className="text-gray-500 dark:text-gray-400">Profit per unit</span>
                  <span className="font-medium tabular-nums text-gray-900 dark:text-gray-100">
                    {tk(profitPerUnit)}
                  </span>
                </div>
                <div className="mt-2 flex items-baseline justify-between gap-4 text-sm">
                  <span className="text-gray-500 dark:text-gray-400">Margin</span>
                  <span className={`font-medium tabular-nums ${marginTone(formMargin)}`}>
                    {pct(formMargin)}
                  </span>
                </div>
              </div>
            )}
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setShowAdd(false)} disabled={saving}>
              Cancel
            </Button>
            <Button onClick={handleSave} disabled={saving} className="gap-2">
              {saving && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
              {editItem ? "Save changes" : "Add product"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={!!toRemove}
        title="Remove this product?"
        description={
          toRemove
            ? `${toRemove.brandName} ${toRemove.model} comes off the stock list. Its past sales and profit stay in the reports.`
            : ""
        }
        confirmLabel="Remove"
        busy={!!deleting}
        onConfirm={confirmRemove}
        onCancel={() => setToRemove(null)}
      />
    </div>
  );
}
