"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  flexRender,
  getCoreRowModel,
  useReactTable,
} from "@tanstack/react-table";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { toast } from "react-toastify";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  BadgeCheck,
  Ban,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Clock4,
  Download,
  Eye,
  FileText,
  Loader2,
  PackageX,
  RefreshCw,
  RotateCcw,
  Search,
  ShoppingBag,
  Trash2,
  TruckIcon,
  WifiOff,
  X,
} from "lucide-react";
import { useDebounce } from "@/lib/useDebounce";
import { formatBdt } from "@/lib/format";

const PAGE_SIZE = 10;

// ─── Status metadata ──────────────────────────────────────────────────────────
//
// Every palette carries a dark-mode counterpart. This previously used only the
// light 50/700/200 ramp, which rendered as near-invisible pale text on the dark
// surface — the dashboard ships a theme toggle, so both themes are real.
const STATUS_META = {
  PENDING: {
    label: "Pending",
    icon: Clock4,
    pill: "bg-amber-50 text-amber-700 ring-amber-200 dark:bg-amber-400/10 dark:text-amber-300 dark:ring-amber-400/25",
    dot: "bg-amber-500",
  },
  PROCESSING: {
    label: "Processing",
    icon: RefreshCw,
    pill: "bg-sky-50 text-sky-700 ring-sky-200 dark:bg-sky-400/10 dark:text-sky-300 dark:ring-sky-400/25",
    dot: "bg-sky-500",
  },
  SHIPPED: {
    label: "Shipped",
    icon: TruckIcon,
    pill: "bg-violet-50 text-violet-700 ring-violet-200 dark:bg-violet-400/10 dark:text-violet-300 dark:ring-violet-400/25",
    dot: "bg-violet-500",
  },
  DELIVERED: {
    label: "Delivered",
    icon: BadgeCheck,
    pill: "bg-emerald-50 text-emerald-700 ring-emerald-200 dark:bg-emerald-400/10 dark:text-emerald-300 dark:ring-emerald-400/25",
    dot: "bg-emerald-500",
  },
  CANCELLED: {
    label: "Cancelled",
    icon: Ban,
    pill: "bg-red-50 text-red-700 ring-red-200 dark:bg-red-400/10 dark:text-red-300 dark:ring-red-400/25",
    dot: "bg-red-500",
  },
};

const PILL_BASE =
  "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ring-1 ring-inset whitespace-nowrap";

function StatusPill({ status }) {
  const meta = STATUS_META[status] ?? STATUS_META.PENDING;
  return (
    <span className={`${PILL_BASE} ${meta.pill}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${meta.dot}`} />
      {meta.label}
    </span>
  );
}

function PaidPill({ isPaid }) {
  return (
    <span
      className={`${PILL_BASE} ${
        isPaid
          ? "bg-emerald-50 text-emerald-700 ring-emerald-200 dark:bg-emerald-400/10 dark:text-emerald-300 dark:ring-emerald-400/25"
          : "bg-red-50 text-red-700 ring-red-200 dark:bg-red-400/10 dark:text-red-300 dark:ring-red-400/25"
      }`}
    >
      {isPaid ? "Paid" : "Unpaid"}
    </span>
  );
}

// ─── Header cells ─────────────────────────────────────────────────────────────
function ColHead({ children, className = "" }) {
  return (
    <span
      className={`text-[11px] font-semibold uppercase tracking-widest text-muted-foreground ${className}`}
    >
      {children}
    </span>
  );
}

/**
 * Sortable column header.
 *
 * The arrow reflects the active direction. It was a static ArrowUpDown before,
 * so the table gave no indication of what it was sorted by — and since sorting
 * is applied by the API, the header is the only available cue.
 */
function SortHead({ column, label }) {
  const sorted = column.getIsSorted();
  const Icon =
    sorted === "asc" ? ArrowUp : sorted === "desc" ? ArrowDown : ArrowUpDown;

  return (
    <button
      type="button"
      onClick={() => column.toggleSorting(sorted === "asc")}
      aria-label={`Sort by ${label}`}
      className={`group inline-flex items-center gap-1 rounded text-[11px] font-semibold uppercase tracking-widest transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
        sorted
          ? "text-foreground"
          : "text-muted-foreground hover:text-foreground"
      }`}
    >
      {label}
      <Icon className="h-3 w-3" />
    </button>
  );
}

// ─── Icon action button ───────────────────────────────────────────────────────
//
// `aria-label` carries the same text as the tooltip: a tooltip is a pointer
// affordance and is not announced by a screen reader, so an icon-only control
// without a label is unusable without sight.
function IconBtn({ onClick, disabled, label, variant = "default", children }) {
  const variants = {
    default:
      "hover:border-teal-400 hover:bg-teal-50 hover:text-teal-600 dark:hover:bg-teal-400/10 dark:hover:text-teal-300",
    blue: "hover:border-blue-400 hover:bg-blue-50 hover:text-blue-600 dark:hover:bg-blue-400/10 dark:hover:text-blue-300",
    red: "hover:border-red-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-400/10 dark:hover:text-red-300",
  };

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          onClick={onClick}
          disabled={disabled}
          aria-label={label}
          className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-card text-muted-foreground shadow-sm transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 ${variants[variant]}`}
        >
          {children}
        </button>
      </TooltipTrigger>
      <TooltipContent side="top" className="text-xs">
        {label}
      </TooltipContent>
    </Tooltip>
  );
}

// ─── Loading skeletons ────────────────────────────────────────────────────────
//
// Shaped like the rows they stand in for, so arriving data does not shift the
// layout. The previous spinner sat in a fixed h-64 box, which meant the panel
// resized every time a filter changed.
const SKELETON_WIDTHS = ["30%", "80%", "85%", "60%", "50%", "70%", "55%", "65%", "70%", "40%"];

function SkeletonRows({ columnCount }) {
  return Array.from({ length: PAGE_SIZE }).map((_, rowIndex) => (
    <TableRow key={rowIndex} className="border-b border-border">
      {Array.from({ length: columnCount }).map((__, cellIndex) => (
        <TableCell key={cellIndex} className="px-4 py-3.5">
          <Skeleton
            className="h-4"
            style={{ width: SKELETON_WIDTHS[cellIndex % SKELETON_WIDTHS.length] }}
          />
        </TableCell>
      ))}
    </TableRow>
  ));
}

function SkeletonCards() {
  return (
    <div className="space-y-3 p-3">
      {Array.from({ length: 4 }).map((_, index) => (
        <div
          key={index}
          className="space-y-3 rounded-xl border border-border p-4"
        >
          <div className="flex items-center justify-between">
            <Skeleton className="h-4 w-32" />
            <Skeleton className="h-5 w-20 rounded-full" />
          </div>
          <Skeleton className="h-4 w-2/3" />
          <div className="flex gap-2">
            <Skeleton className="h-4 w-20" />
            <Skeleton className="h-4 w-16" />
          </div>
        </div>
      ))}
    </div>
  );
}

// ─── Terminal states ──────────────────────────────────────────────────────────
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

// ─── Delete confirmation ──────────────────────────────────────────────────────
//
// A real dialog: labelled, modal to assistive tech, dismissable with Escape,
// and focused on open so the controls are reachable from the keyboard. It also
// names the order by customer and total — the previous copy showed the first
// eight characters of a UUID, which tells an operator nothing about what they
// are about to delete irreversibly.
function DeleteDialog({ order, isDeleting, onConfirm, onCancel }) {
  const cancelRef = useRef(null);

  useEffect(() => {
    cancelRef.current?.focus();
  }, []);

  useEffect(() => {
    function onKeyDown(event) {
      if (event.key === "Escape" && !isDeleting) onCancel();
    }

    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [isDeleting, onCancel]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm dark:bg-black/70"
        onClick={() => !isDeleting && onCancel()}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="delete-order-title"
        className="animate-in fade-in zoom-in-95 relative w-full max-w-md overflow-hidden rounded-2xl border border-border bg-card shadow-2xl duration-200"
      >
        <div className="h-1 w-full bg-gradient-to-r from-red-400 to-rose-500" />
        <div className="p-6">
          <div className="mb-4 flex items-start gap-4">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-red-50 ring-1 ring-red-100 dark:bg-red-400/10 dark:ring-red-400/20">
              <AlertTriangle className="h-5 w-5 text-red-500" />
            </div>
            <div>
              <h2
                id="delete-order-title"
                className="text-base font-bold text-foreground"
              >
                Delete this order?
              </h2>
              <p className="mt-0.5 text-sm text-muted-foreground">
                This cannot be undone.
              </p>
            </div>
          </div>

          <dl className="space-y-1.5 rounded-xl border border-border bg-muted/50 px-4 py-3 text-sm">
            <div className="flex justify-between gap-4">
              <dt className="text-muted-foreground">Customer</dt>
              <dd className="truncate font-medium text-foreground">
                {order.user?.email ?? "Unknown"}
              </dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-muted-foreground">Total</dt>
              <dd className="font-semibold text-foreground">
                {formatBdt(order.orderTotal)}
              </dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt className="text-muted-foreground">Reference</dt>
              <dd className="truncate font-mono text-xs text-foreground">
                {order.transactionNumber || "N/A"}
              </dd>
            </div>
          </dl>

          <div className="mt-5 flex justify-end gap-3">
            <button
              ref={cancelRef}
              type="button"
              onClick={onCancel}
              disabled={isDeleting}
              className="rounded-xl border border-border bg-card px-5 py-2 text-sm font-semibold text-foreground transition-all hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={onConfirm}
              disabled={isDeleting}
              className="inline-flex items-center gap-2 rounded-xl bg-red-600 px-5 py-2 text-sm font-semibold text-white shadow-md transition-all hover:bg-red-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400 disabled:opacity-60"
            >
              {isDeleting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Trash2 className="h-4 w-4" />
              )}
              {isDeleting ? "Deleting…" : "Delete permanently"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Active filter chip ───────────────────────────────────────────────────────
function FilterChip({ label, value, onClear }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-muted/60 py-1 pl-2.5 pr-1 text-xs text-foreground">
      <span className="text-muted-foreground">{label}:</span>
      <span className="max-w-[160px] truncate font-medium">{value}</span>
      <button
        type="button"
        onClick={onClear}
        aria-label={`Clear ${label} filter`}
        className="ml-0.5 rounded-full p-0.5 text-muted-foreground transition-colors hover:bg-background hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <X className="h-3 w-3" />
      </button>
    </span>
  );
}

// ─── Mobile card ──────────────────────────────────────────────────────────────
//
// Ten columns in a horizontally scrolling table is not usable on a phone. Below
// `md` the same rows render as cards instead.
function OrderCard({ order, onView, onDelete, onDownload, isDownloading }) {
  return (
    <div className="rounded-xl border border-border bg-card p-4 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-foreground">
            {order.user?.email ?? "Unknown customer"}
          </p>
          <p className="mt-0.5 truncate font-mono text-[11px] text-muted-foreground">
            {order.transactionNumber || "No reference"}
          </p>
        </div>
        <StatusPill status={order.status} />
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-muted-foreground">
        <span className="text-sm font-bold text-foreground">
          {formatBdt(order.orderTotal)}
        </span>
        <PaidPill isPaid={order.isPaid} />
        <span>{order.paymentMethod?.name || "No method"}</span>
        <span className="tabular-nums">
          {new Date(order.createdAt).toLocaleDateString("en-GB", {
            day: "2-digit",
            month: "short",
            year: "numeric",
          })}
        </span>
      </div>

      <div className="mt-3 flex items-center gap-1.5 border-t border-border pt-3">
        <IconBtn onClick={onView} label="View details">
          <Eye className="h-3.5 w-3.5" />
        </IconBtn>

        {order.isInvoiceGenerated && order.invoice ? (
          <IconBtn
            onClick={onDownload}
            disabled={isDownloading}
            label={isDownloading ? "Downloading invoice…" : "Download invoice"}
            variant="blue"
          >
            {isDownloading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Download className="h-3.5 w-3.5" />
            )}
          </IconBtn>
        ) : null}

        {order.isInvoiceGenerated ? (
          <IconBtn
            disabled
            label="Invoiced orders cannot be deleted"
            variant="red"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </IconBtn>
        ) : (
          <IconBtn onClick={onDelete} label="Delete order" variant="red">
            <Trash2 className="h-3.5 w-3.5" />
          </IconBtn>
        )}
      </div>
    </div>
  );
}

// ─── Pagination button ────────────────────────────────────────────────────────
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
export default function OrderManagement() {
  const router = useRouter();

  const [orders, setOrders] = useState([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [currentPage, setCurrentPage] = useState(1);

  // Three distinct conditions, previously collapsed into one `loading` flag:
  // the first load (skeleton), a refetch over rows already on screen (keep them
  // visible, dim them), and a failure (say why, offer a retry).
  const [isInitialLoad, setIsInitialLoad] = useState(true);
  const [isRefetching, setIsRefetching] = useState(false);
  const [loadError, setLoadError] = useState(null);

  const [statusFilter, setStatusFilter] = useState("all");
  const [isPaidFilter, setIsPaidFilter] = useState("all");
  const [paymentMethodFilter, setPaymentMethodFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [paymentMethods, setPaymentMethods] = useState([]);
  const [sorting, setSorting] = useState([{ id: "createdAt", desc: true }]);

  const [orderToDelete, setOrderToDelete] = useState(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [downloadingOrderId, setDownloadingOrderId] = useState(null);
  const [reloadToken, setReloadToken] = useState(0);

  const debouncedSearch = useDebounce(search, 600);

  // An inverted range returns nothing from the API, which reads as "no orders"
  // rather than as the input mistake it is. Caught here and surfaced inline.
  const isDateRangeInvalid = Boolean(fromDate && toDate && fromDate > toDate);

  const hasActiveFilters =
    statusFilter !== "all" ||
    isPaidFilter !== "all" ||
    paymentMethodFilter !== "all" ||
    Boolean(debouncedSearch) ||
    Boolean(fromDate) ||
    Boolean(toDate);

  const clearAllFilters = useCallback(() => {
    setStatusFilter("all");
    setIsPaidFilter("all");
    setPaymentMethodFilter("all");
    setSearch("");
    setFromDate("");
    setToDate("");
  }, []);

  // Narrowing the result set while sitting on page 4 left the request asking for
  // a page that no longer exists, so the table came back empty for no visible
  // reason. Any change to the query resets the offset.
  useEffect(() => {
    setCurrentPage(1);
  }, [
    statusFilter,
    isPaidFilter,
    paymentMethodFilter,
    debouncedSearch,
    fromDate,
    toDate,
  ]);

  const hasRows = orders.length > 0;

  useEffect(() => {
    if (isDateRangeInvalid) return;

    // Filters change faster than requests come back — typing in the search box
    // is enough. Without this, a slow earlier response can land after a fast
    // later one and repopulate the table with stale rows.
    const controller = new AbortController();

    async function fetchOrders() {
      setLoadError(null);
      if (hasRows) setIsRefetching(true);
      else setIsInitialLoad(true);

      try {
        const params = new URLSearchParams();
        params.set("page", String(currentPage));
        params.set("limit", String(PAGE_SIZE));
        if (statusFilter !== "all") params.set("status", statusFilter);
        if (isPaidFilter !== "all") params.set("isPaid", isPaidFilter);
        if (paymentMethodFilter !== "all") {
          params.set("paymentMethodId", paymentMethodFilter);
        }
        if (debouncedSearch) params.set("search", debouncedSearch);
        if (fromDate) params.set("fromDate", fromDate);
        if (toDate) params.set("toDate", toDate);
        params.set("sortBy", sorting[0]?.id || "createdAt");
        params.set("sortOrder", sorting[0]?.desc ? "desc" : "asc");

        const res = await fetch(`/api/admin/orders?${params}`, {
          signal: controller.signal,
        });

        if (!res.ok) {
          const body = await res.json().catch(() => ({}));
          throw new Error(body.error || `Request failed (${res.status})`);
        }

        const data = await res.json();

        setOrders(Array.isArray(data.orders) ? data.orders : []);
        setTotal(Number(data.total) || 0);
        setTotalPages(Math.max(Number(data.totalPages) || 1, 1));
      } catch (error) {
        if (error.name === "AbortError") return;
        setLoadError(error.message || "Something went wrong.");
        setOrders([]);
        setTotal(0);
      } finally {
        if (!controller.signal.aborted) {
          setIsInitialLoad(false);
          setIsRefetching(false);
        }
      }
    }

    fetchOrders();
    return () => controller.abort();
    // `hasRows` only picks the skeleton-vs-dim presentation and must not
    // retrigger the request.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    currentPage,
    statusFilter,
    isPaidFilter,
    paymentMethodFilter,
    debouncedSearch,
    fromDate,
    toDate,
    sorting,
    isDateRangeInvalid,
    reloadToken,
  ]);

  useEffect(() => {
    // The body is validated before it reaches state. An unauthorised or expired
    // session answers with a JSON error object, and destructuring
    // `paymentMethods` out of that yields undefined — which would then break the
    // .length and .map below.
    fetch("/api/admin/payment-methods")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (Array.isArray(data?.paymentMethods)) {
          setPaymentMethods(data.paymentMethods);
        }
      })
      .catch(() => {});
  }, []);

  const handleInvoiceDownload = useCallback(async (invoiceId, orderId) => {
    if (!invoiceId) {
      toast.error("This order has no invoice to download.");
      return;
    }

    setDownloadingOrderId(orderId);
    let objectUrl;

    try {
      const res = await fetch(`/api/admin/invoices/${invoiceId}/pdf`);
      if (!res.ok) throw new Error("The invoice could not be generated.");

      const blob = await res.blob();
      objectUrl = window.URL.createObjectURL(blob);

      const link = Object.assign(document.createElement("a"), {
        href: objectUrl,
        download: `invoice-${orderId}.pdf`,
      });
      document.body.appendChild(link);
      link.click();
      link.remove();

      toast.success("Invoice downloaded");
    } catch (error) {
      toast.error(`Download failed: ${error.message}`);
    } finally {
      // Revoked in `finally` so an early failure does not leak the object URL.
      if (objectUrl) window.URL.revokeObjectURL(objectUrl);
      setDownloadingOrderId(null);
    }
  }, []);

  const confirmDelete = useCallback(async () => {
    if (!orderToDelete) return;
    setIsDeleting(true);

    try {
      const res = await fetch("/api/admin/orders", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: orderToDelete.id }),
      });

      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || "Delete failed");
      }

      toast.success("Order deleted");

      // Refetched rather than spliced out of local state: dropping a row from a
      // paginated view leaves the page one short and the totals wrong.
      setReloadToken((token) => token + 1);
    } catch (error) {
      toast.error(`Delete failed: ${error.message}`);
    } finally {
      setIsDeleting(false);
      setOrderToDelete(null);
    }
  }, [orderToDelete]);

  const columns = useMemo(
    () => [
      {
        id: "sn",
        header: () => <ColHead>#</ColHead>,
        cell: ({ row }) => (
          <span className="text-xs tabular-nums text-muted-foreground">
            {(currentPage - 1) * PAGE_SIZE + row.index + 1}
          </span>
        ),
      },
      {
        accessorKey: "transactionNumber",
        header: () => <ColHead>Reference</ColHead>,
        cell: ({ row }) => {
          const reference = row.original.transactionNumber;

          if (!reference) {
            return (
              <span className="text-xs italic text-muted-foreground">N/A</span>
            );
          }

          return (
            <Tooltip>
              <TooltipTrigger asChild>
                <span className="cursor-default rounded-md bg-muted px-2 py-0.5 font-mono text-xs font-semibold text-muted-foreground">
                  {reference.length > 12
                    ? `${reference.slice(0, 12)}…`
                    : reference}
                </span>
              </TooltipTrigger>
              <TooltipContent side="top" className="font-mono text-xs">
                {reference}
              </TooltipContent>
            </Tooltip>
          );
        },
      },
      {
        accessorKey: "user.email",
        header: () => <ColHead>Customer</ColHead>,
        cell: ({ row }) => {
          // An order with no joined user must not take the page down with it.
          const email = row.original.user?.email;

          return (
            <div className="flex items-center gap-2">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-[10px] font-bold text-indigo-600 dark:bg-indigo-400/15 dark:text-indigo-300">
                {email?.[0]?.toUpperCase() ?? "?"}
              </span>
              <span className="max-w-[180px] truncate text-sm font-medium text-foreground">
                {email ?? <span className="italic text-muted-foreground">Unknown</span>}
              </span>
            </div>
          );
        },
      },
      {
        accessorKey: "orderTotal",
        header: ({ column }) => <SortHead column={column} label="Total" />,
        cell: ({ row }) => (
          <span className="text-sm font-bold tabular-nums text-foreground">
            {formatBdt(row.original.orderTotal)}
          </span>
        ),
      },
      {
        accessorKey: "deliveryFee",
        header: ({ column }) => <SortHead column={column} label="Delivery" />,
        cell: ({ row }) => (
          <span className="text-sm tabular-nums text-muted-foreground">
            {formatBdt(row.original.deliveryFee)}
          </span>
        ),
      },
      {
        accessorKey: "status",
        header: () => <ColHead>Status</ColHead>,
        cell: ({ row }) => <StatusPill status={row.original.status} />,
      },
      {
        accessorKey: "isPaid",
        header: () => <ColHead>Payment</ColHead>,
        cell: ({ row }) => <PaidPill isPaid={row.original.isPaid} />,
      },
      {
        accessorKey: "paymentMethod",
        header: () => <ColHead>Method</ColHead>,
        cell: ({ row }) => (
          <span className="text-sm text-muted-foreground">
            {row.original.paymentMethod?.name || <span className="italic">N/A</span>}
          </span>
        ),
      },
      {
        accessorKey: "createdAt",
        header: ({ column }) => <SortHead column={column} label="Date" />,
        cell: ({ row }) => (
          <span className="whitespace-nowrap text-xs tabular-nums text-muted-foreground">
            {new Date(row.original.createdAt).toLocaleDateString("en-GB", {
              day: "2-digit",
              month: "short",
              year: "numeric",
            })}
          </span>
        ),
      },
      {
        id: "actions",
        header: () => <ColHead className="sr-only">Actions</ColHead>,
        cell: ({ row }) => {
          const order = row.original;
          const isDownloading = downloadingOrderId === order.id;

          return (
            <div className="flex items-center justify-end gap-1.5">
              <IconBtn
                onClick={() => router.push(`/dashboard/order/${order.id}`)}
                label="View details"
              >
                <Eye className="h-3.5 w-3.5" />
              </IconBtn>

              {order.isInvoiceGenerated && order.invoice ? (
                <IconBtn
                  onClick={() =>
                    handleInvoiceDownload(order.invoice.id, order.id)
                  }
                  disabled={isDownloading}
                  label={
                    isDownloading ? "Downloading invoice…" : "Download invoice"
                  }
                  variant="blue"
                >
                  {isDownloading ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Download className="h-3.5 w-3.5" />
                  )}
                </IconBtn>
              ) : null}

              {/* Shown disabled rather than omitted: a missing button reads as a
                  rendering fault, where a disabled one with a reason explains
                  that invoiced orders are kept for the financial record. */}
              {order.isInvoiceGenerated ? (
                <IconBtn
                  disabled
                  label="Invoiced orders cannot be deleted"
                  variant="red"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </IconBtn>
              ) : (
                <IconBtn
                  onClick={() => setOrderToDelete(order)}
                  label="Delete order"
                  variant="red"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </IconBtn>
              )}
            </div>
          );
        },
      },
    ],
    [currentPage, downloadingOrderId, handleInvoiceDownload, router]
  );

  const table = useReactTable({
    data: orders,
    columns,
    getCoreRowModel: getCoreRowModel(),
    state: { sorting },
    onSortingChange: setSorting,
    // The API sorts and paginates. `getSortedRowModel` was also enabled, so the
    // ten rows on screen were re-sorted locally on top of the server's ordering
    // — which silently disagreed with it whenever the two differed.
    manualSorting: true,
    manualPagination: true,
    pageCount: totalPages,
  });

  const rows = table.getRowModel().rows;
  const rangeStart = total === 0 ? 0 : (currentPage - 1) * PAGE_SIZE + 1;
  const rangeEnd = Math.min(currentPage * PAGE_SIZE, total);
  const isBusy = isInitialLoad || isRefetching;

  const inputCls =
    "h-10 rounded-xl border-border bg-card text-sm text-foreground shadow-sm";
  const selectCls =
    "h-10 w-full rounded-xl border-border bg-card text-sm text-foreground shadow-sm";

  const emptyState = hasActiveFilters ? (
    <StateBlock
      icon={Search}
      title="No orders match these filters"
      description="Try widening the date range or clearing a filter."
    >
      <button
        type="button"
        onClick={clearAllFilters}
        className="mt-1 inline-flex items-center gap-2 rounded-xl border border-border bg-card px-4 py-2 text-xs font-semibold text-foreground shadow-sm transition-all hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        <RotateCcw className="h-3 w-3" />
        Clear all filters
      </button>
    </StateBlock>
  ) : (
    <StateBlock
      icon={PackageX}
      title="No orders yet"
      description="Orders placed by customers will appear here as soon as they check out."
    />
  );

  return (
    <TooltipProvider delayDuration={200}>
      <div className="min-h-screen bg-background p-4 sm:p-6">
        <div className="mx-auto max-w-[1400px] space-y-5">
          {/* ── Header ── */}
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600 shadow-md">
                <ShoppingBag className="h-5 w-5 text-white" />
              </span>
              <div>
                <h1 className="text-xl font-bold tracking-tight text-foreground">
                  Order Management
                </h1>
                {/* The API already returns `total`; it was never displayed, so
                    the only count on the page was "page 1 of 5". */}
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {isInitialLoad
                    ? "Loading orders…"
                    : `${total.toLocaleString("en-BD")} ${
                        total === 1 ? "order" : "orders"
                      }${hasActiveFilters ? " matching filters" : ""}`}
                </p>
              </div>
            </div>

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
          </div>

          {/* ── Filters ── */}
          <div className="space-y-3 rounded-2xl border border-border bg-card p-4 shadow-sm">
            <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-2 xl:grid-cols-6">
              <div className="relative xl:col-span-2">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search email, reference or order id…"
                  aria-label="Search orders"
                  className={`${inputCls} pl-9 pr-9`}
                />
                {search ? (
                  <button
                    type="button"
                    onClick={() => setSearch("")}
                    aria-label="Clear search"
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground transition-colors hover:text-foreground"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                ) : null}
              </div>

              <div>
                <label
                  htmlFor="orders-from-date"
                  className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-muted-foreground"
                >
                  From
                </label>
                <Input
                  id="orders-from-date"
                  type="date"
                  value={fromDate}
                  max={toDate || undefined}
                  onChange={(event) => setFromDate(event.target.value)}
                  className={inputCls}
                />
              </div>

              <div>
                <label
                  htmlFor="orders-to-date"
                  className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-muted-foreground"
                >
                  To
                </label>
                <Input
                  id="orders-to-date"
                  type="date"
                  value={toDate}
                  min={fromDate || undefined}
                  onChange={(event) => setToDate(event.target.value)}
                  className={inputCls}
                />
              </div>

              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger className={selectCls} aria-label="Filter by status">
                  <SelectValue placeholder="All statuses" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All statuses</SelectItem>
                  {Object.entries(STATUS_META).map(([value, meta]) => (
                    <SelectItem key={value} value={value}>
                      {meta.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Select value={isPaidFilter} onValueChange={setIsPaidFilter}>
                <SelectTrigger
                  className={selectCls}
                  aria-label="Filter by payment state"
                >
                  <SelectValue placeholder="All payments" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All payments</SelectItem>
                  <SelectItem value="true">Paid</SelectItem>
                  <SelectItem value="false">Unpaid</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {paymentMethods.length > 0 ? (
              <div className="w-full sm:w-64">
                <Select
                  value={paymentMethodFilter}
                  onValueChange={setPaymentMethodFilter}
                >
                  <SelectTrigger
                    className={selectCls}
                    aria-label="Filter by payment method"
                  >
                    <SelectValue placeholder="All payment methods" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All payment methods</SelectItem>
                    {paymentMethods.map((method) => (
                      <SelectItem key={method.id} value={method.id}>
                        {method.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            ) : null}

            {isDateRangeInvalid ? (
              <p
                role="alert"
                className="flex items-center gap-1.5 text-xs font-medium text-red-600 dark:text-red-400"
              >
                <AlertTriangle className="h-3.5 w-3.5" />
                The start date is after the end date — no orders can match.
              </p>
            ) : null}

            {/* Six controls with no summary made it easy to forget a filter was
                set and read an empty table as "no orders". */}
            {hasActiveFilters ? (
              <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Active
                </span>

                {debouncedSearch ? (
                  <FilterChip
                    label="Search"
                    value={debouncedSearch}
                    onClear={() => setSearch("")}
                  />
                ) : null}
                {statusFilter !== "all" ? (
                  <FilterChip
                    label="Status"
                    value={STATUS_META[statusFilter]?.label ?? statusFilter}
                    onClear={() => setStatusFilter("all")}
                  />
                ) : null}
                {isPaidFilter !== "all" ? (
                  <FilterChip
                    label="Payment"
                    value={isPaidFilter === "true" ? "Paid" : "Unpaid"}
                    onClear={() => setIsPaidFilter("all")}
                  />
                ) : null}
                {paymentMethodFilter !== "all" ? (
                  <FilterChip
                    label="Method"
                    value={
                      paymentMethods.find(
                        (method) => method.id === paymentMethodFilter
                      )?.name ?? "Selected"
                    }
                    onClear={() => setPaymentMethodFilter("all")}
                  />
                ) : null}
                {fromDate ? (
                  <FilterChip
                    label="From"
                    value={fromDate}
                    onClear={() => setFromDate("")}
                  />
                ) : null}
                {toDate ? (
                  <FilterChip
                    label="To"
                    value={toDate}
                    onClear={() => setToDate("")}
                  />
                ) : null}

                <button
                  type="button"
                  onClick={clearAllFilters}
                  className="ml-auto inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-semibold text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <RotateCcw className="h-3 w-3" />
                  Clear all
                </button>
              </div>
            ) : null}
          </div>

          {/* ── Results ── */}
          <div className="relative overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
            {/* A refetch keeps the previous rows in place under a progress strip
                instead of blanking the panel out to a spinner. */}
            {isRefetching ? (
              <div
                role="status"
                aria-label="Refreshing orders"
                className="absolute inset-x-0 top-0 z-10 h-0.5 animate-pulse bg-indigo-500"
              />
            ) : null}

            {loadError ? (
              <StateBlock
                icon={WifiOff}
                tone="danger"
                title="Could not load orders"
                description={loadError}
              >
                <button
                  type="button"
                  onClick={() => setReloadToken((token) => token + 1)}
                  className="mt-1 inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white shadow-sm transition-all hover:bg-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Try again
                </button>
              </StateBlock>
            ) : isDateRangeInvalid ? (
              <StateBlock
                icon={AlertTriangle}
                title="Check the date range"
                description="The start date falls after the end date, so the filter can never match an order."
              >
                <button
                  type="button"
                  onClick={() => {
                    setFromDate("");
                    setToDate("");
                  }}
                  className="mt-1 rounded-xl border border-border bg-card px-4 py-2 text-xs font-semibold text-foreground shadow-sm transition-all hover:bg-muted"
                >
                  Reset dates
                </button>
              </StateBlock>
            ) : (
              <>
                {/* Desktop table */}
                <div
                  className={`hidden overflow-x-auto md:block ${
                    isRefetching ? "opacity-60 transition-opacity" : ""
                  }`}
                  aria-busy={isBusy}
                >
                  <Table>
                    <TableHeader>
                      {table.getHeaderGroups().map((headerGroup) => (
                        <TableRow
                          key={headerGroup.id}
                          className="border-b border-border bg-muted/60 hover:bg-muted/60"
                        >
                          {headerGroup.headers.map((header) => (
                            <TableHead
                              key={header.id}
                              className={`whitespace-nowrap px-4 py-3 ${
                                header.column.id === "actions"
                                  ? "text-right"
                                  : "text-left"
                              }`}
                            >
                              {flexRender(
                                header.column.columnDef.header,
                                header.getContext()
                              )}
                            </TableHead>
                          ))}
                        </TableRow>
                      ))}
                    </TableHeader>
                    <TableBody>
                      {isInitialLoad ? (
                        <SkeletonRows columnCount={columns.length} />
                      ) : rows.length > 0 ? (
                        rows.map((row) => (
                          <TableRow
                            key={row.id}
                            className="border-b border-border transition-colors last:border-0 hover:bg-accent/50"
                          >
                            {row.getVisibleCells().map((cell) => (
                              <TableCell
                                key={cell.id}
                                className={`whitespace-nowrap px-4 py-3 ${
                                  cell.column.id === "actions"
                                    ? "text-right"
                                    : ""
                                }`}
                              >
                                {flexRender(
                                  cell.column.columnDef.cell,
                                  cell.getContext()
                                )}
                              </TableCell>
                            ))}
                          </TableRow>
                        ))
                      ) : (
                        <TableRow className="hover:bg-transparent">
                          <TableCell colSpan={columns.length} className="p-0">
                            {emptyState}
                          </TableCell>
                        </TableRow>
                      )}
                    </TableBody>
                  </Table>
                </div>

                {/* Mobile cards */}
                <div
                  className={`md:hidden ${isRefetching ? "opacity-60" : ""}`}
                  aria-busy={isBusy}
                >
                  {isInitialLoad ? (
                    <SkeletonCards />
                  ) : rows.length > 0 ? (
                    <div className="space-y-3 p-3">
                      {rows.map((row) => (
                        <OrderCard
                          key={row.id}
                          order={row.original}
                          isDownloading={downloadingOrderId === row.original.id}
                          onView={() =>
                            router.push(`/dashboard/order/${row.original.id}`)
                          }
                          onDelete={() => setOrderToDelete(row.original)}
                          onDownload={() =>
                            handleInvoiceDownload(
                              row.original.invoice?.id,
                              row.original.id
                            )
                          }
                        />
                      ))}
                    </div>
                  ) : (
                    emptyState
                  )}
                </div>

                {/* ── Pagination ── */}
                {rows.length > 0 || isInitialLoad ? (
                  <div className="flex flex-col gap-3 border-t border-border bg-muted/40 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between">
                    <div className="text-xs text-muted-foreground">
                      {isInitialLoad ? (
                        <Skeleton className="h-3 w-40" />
                      ) : (
                        <p>
                          Showing{" "}
                          <span className="font-semibold tabular-nums text-foreground">
                            {rangeStart}–{rangeEnd}
                          </span>{" "}
                          of{" "}
                          <span className="font-semibold tabular-nums text-foreground">
                            {total.toLocaleString("en-BD")}
                          </span>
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

                      <span className="px-2 text-xs tabular-nums text-muted-foreground">
                        Page{" "}
                        <span className="font-semibold text-foreground">
                          {currentPage}
                        </span>{" "}
                        of{" "}
                        <span className="font-semibold text-foreground">
                          {totalPages}
                        </span>
                      </span>

                      <PageBtn
                        onClick={() =>
                          setCurrentPage((page) =>
                            Math.min(totalPages, page + 1)
                          )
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

        {orderToDelete ? (
          <DeleteDialog
            order={orderToDelete}
            isDeleting={isDeleting}
            onConfirm={confirmDelete}
            onCancel={() => setOrderToDelete(null)}
          />
        ) : null}

        {/* Non-blocking status chip. The previous version was a large fixed card
            that duplicated the spinner already turning inside the row button. */}
        {downloadingOrderId ? (
          <div
            role="status"
            className="animate-in slide-in-from-bottom-4 fixed bottom-6 right-6 z-50 flex items-center gap-2.5 rounded-full border border-border bg-card px-4 py-2.5 shadow-xl"
          >
            <Loader2 className="h-4 w-4 animate-spin text-indigo-500" />
            <span className="text-xs font-semibold text-foreground">
              Preparing invoice PDF…
            </span>
            <FileText className="h-3.5 w-3.5 text-muted-foreground" />
          </div>
        ) : null}
      </div>
    </TooltipProvider>
  );
}
