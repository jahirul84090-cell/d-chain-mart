"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useParams } from "next/navigation";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Loader2,
  CheckCircle2,
  Clock4,
  FileText,
  User2,
  Package,
  ArrowLeft,
  CreditCard,
  MapPin,
  ReceiptText,
  AlertCircle,
  AlertTriangle,
  BadgeCheck,
  Ban,
  TruckIcon,
  RefreshCw,
  Download,
  Phone,
  Mail,
  Banknote,
  Lock,
  WifiOff,
} from "lucide-react";
import { toast } from "react-toastify";
import { formatBdt } from "@/lib/format";

// ─────────────────────────────────────────────────────────────────────────────
// Constants
// ─────────────────────────────────────────────────────────────────────────────

// Each palette carries a dark counterpart. The light-only 50/700/200 ramp used
// before rendered as pale-on-pale once the dashboard theme toggle was switched.
const STATUS_META = {
  PENDING: {
    label: "Pending",
    Icon: Clock4,
    cls: "bg-amber-50 text-amber-700 ring-amber-200 dark:bg-amber-400/10 dark:text-amber-300 dark:ring-amber-400/25",
  },
  PROCESSING: {
    label: "Processing",
    Icon: RefreshCw,
    cls: "bg-sky-50 text-sky-700 ring-sky-200 dark:bg-sky-400/10 dark:text-sky-300 dark:ring-sky-400/25",
  },
  SHIPPED: {
    label: "Shipped",
    Icon: TruckIcon,
    cls: "bg-violet-50 text-violet-700 ring-violet-200 dark:bg-violet-400/10 dark:text-violet-300 dark:ring-violet-400/25",
  },
  DELIVERED: {
    label: "Delivered",
    Icon: BadgeCheck,
    cls: "bg-emerald-50 text-emerald-700 ring-emerald-200 dark:bg-emerald-400/10 dark:text-emerald-300 dark:ring-emerald-400/25",
  },
  CANCELLED: {
    label: "Cancelled",
    Icon: Ban,
    cls: "bg-red-50 text-red-700 ring-red-200 dark:bg-red-400/10 dark:text-red-300 dark:ring-red-400/25",
  },
};

/**
 * Statuses the API refuses to move away from.
 *
 * Mirrors TERMINAL_STATUSES in lib/ordershelper/orderhelper.js, where the rule
 * is enforced. Cancelling returns items to stock, so re-opening a cancelled
 * order would credit the stock and keep the order live — it oversells. The UI
 * previously offered every status unconditionally, so the only way to discover
 * the rule was to pick one and read the error toast.
 */
const TERMINAL_STATUSES = ["DELIVERED", "CANCELLED"];

const ORDERS_LIST_PATH = "/dashboard/order/manage";

const DATE_TIME_FORMAT = {
  day: "2-digit",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
};

/** Locale is pinned so a date does not read differently per browser. */
function formatDateTime(value) {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "—"
    : date.toLocaleString("en-GB", DATE_TIME_FORMAT);
}

// ─────────────────────────────────────────────────────────────────────────────
// Sub-components
// ─────────────────────────────────────────────────────────────────────────────

/** Status pill */
function StatusPill({ status }) {
  const meta = STATUS_META[status] || STATUS_META.PENDING;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ring-1 ring-inset ${meta.cls}`}
    >
      <meta.Icon className="h-3 w-3" />
      {meta.label}
    </span>
  );
}

function PaidPill({ isPaid, icon: Icon = Banknote, paidLabel, unpaidLabel }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ring-1 ring-inset ${
        isPaid
          ? "bg-emerald-50 text-emerald-700 ring-emerald-200 dark:bg-emerald-400/10 dark:text-emerald-300 dark:ring-emerald-400/25"
          : "bg-red-50 text-red-700 ring-red-200 dark:bg-red-400/10 dark:text-red-300 dark:ring-red-400/25"
      }`}
    >
      <Icon className="h-3 w-3" />
      {isPaid ? paidLabel ?? "Paid" : unpaidLabel ?? "Unpaid"}
    </span>
  );
}

/** Section card with accent left border */
function Card({ icon: Icon, title, accent = "indigo", children, topRight }) {
  const accents = {
    indigo: "border-indigo-500",
    emerald: "border-emerald-500",
    amber: "border-amber-400",
    rose: "border-rose-400",
  };

  return (
    <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
      <div className={`border-l-[3px] ${accents[accent]}`}>
        <div className="flex items-center justify-between gap-3 border-b border-border bg-muted/60 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-border bg-card shadow-sm">
              <Icon className="h-3.5 w-3.5 text-muted-foreground" />
            </span>
            <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              {title}
            </h2>
          </div>
          {topRight}
        </div>
        <div className="px-5 py-5">{children}</div>
      </div>
    </div>
  );
}

/** Label + value */
function Field({ label, value, mono = false, highlight = "" }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
        {label}
      </span>
      <span
        className={`text-sm ${
          mono
            ? "inline-block rounded-lg border border-border bg-muted px-2 py-1 font-mono"
            : ""
        } ${highlight || "text-foreground"}`}
      >
        {value}
      </span>
    </div>
  );
}

/** Bottom-bar action button with built-in spinner */
function ActionBtn({
  onClick,
  disabled,
  loading,
  loadingText,
  icon: Icon,
  label,
  variant = "primary",
}) {
  const variants = {
    primary: "bg-indigo-600 text-white shadow-lg hover:bg-indigo-700",
    emerald: "bg-emerald-600 text-white shadow-lg hover:bg-emerald-700",
  };

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled || loading}
      className={`inline-flex flex-1 items-center justify-center gap-2.5 rounded-xl px-6 py-3.5 text-sm font-semibold transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60 ${variants[variant]}`}
    >
      {loading ? (
        <>
          <Loader2 className="h-4 w-4 animate-spin" />
          {loadingText}
        </>
      ) : (
        <>
          <Icon className="h-4 w-4" />
          {label}
        </>
      )}
    </button>
  );
}

/**
 * Confirmation for an action that cannot be walked back.
 *
 * Status changes and the payment toggle used to fire on the first click. Moving
 * an order to DELIVERED or CANCELLED is irreversible at the API, and marking a
 * paid order unpaid after an invoice exists contradicts a document already sent
 * to the customer — both deserve a deliberate second step.
 */
function ConfirmDialog({
  title,
  description,
  confirmLabel,
  tone = "danger",
  isWorking,
  onConfirm,
  onCancel,
}) {
  const cancelRef = useRef(null);

  useEffect(() => {
    cancelRef.current?.focus();
  }, []);

  useEffect(() => {
    function onKeyDown(event) {
      if (event.key === "Escape" && !isWorking) onCancel();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [isWorking, onCancel]);

  const tones = {
    danger: {
      bar: "from-red-400 to-rose-500",
      chip: "bg-red-50 ring-red-100 dark:bg-red-400/10 dark:ring-red-400/20",
      icon: "text-red-500",
      button:
        "bg-red-600 hover:bg-red-700 focus-visible:ring-red-400 text-white",
    },
    warning: {
      bar: "from-amber-400 to-orange-500",
      chip: "bg-amber-50 ring-amber-100 dark:bg-amber-400/10 dark:ring-amber-400/20",
      icon: "text-amber-500",
      button:
        "bg-amber-600 hover:bg-amber-700 focus-visible:ring-amber-400 text-white",
    },
  };
  const palette = tones[tone] ?? tones.danger;

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
      <div
        className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm dark:bg-black/70"
        onClick={() => !isWorking && onCancel()}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="confirm-title"
        className="animate-in fade-in zoom-in-95 relative w-full max-w-md overflow-hidden rounded-2xl border border-border bg-card shadow-2xl duration-200"
      >
        <div className={`h-1 w-full bg-gradient-to-r ${palette.bar}`} />
        <div className="p-6">
          <div className="flex items-start gap-4">
            <div
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ring-1 ${palette.chip}`}
            >
              <AlertTriangle className={`h-5 w-5 ${palette.icon}`} />
            </div>
            <div>
              <h2
                id="confirm-title"
                className="text-base font-bold text-foreground"
              >
                {title}
              </h2>
              <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                {description}
              </p>
            </div>
          </div>

          <div className="mt-5 flex justify-end gap-3">
            <button
              ref={cancelRef}
              type="button"
              onClick={onCancel}
              disabled={isWorking}
              className="rounded-xl border border-border bg-card px-5 py-2 text-sm font-semibold text-foreground transition-all hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={onConfirm}
              disabled={isWorking}
              className={`inline-flex items-center gap-2 rounded-xl px-5 py-2 text-sm font-semibold shadow-md transition-all focus-visible:outline-none focus-visible:ring-2 disabled:opacity-60 ${palette.button}`}
            >
              {isWorking ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              {isWorking ? "Working…" : confirmLabel}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * Blocking overlay, reserved for the invoice run.
 *
 * Generating an invoice writes the record, advances the status and then emails
 * a PDF — several requests that must not be interrupted halfway. Every other
 * action reports progress inline instead: a full-screen backdrop reading "do
 * not close this page" over a single-field status PATCH was disproportionate,
 * and it hid the page while duplicating the spinner already in the button.
 */
function BlockingOverlay({ message }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed inset-0 z-[60] flex flex-col items-center justify-center bg-slate-900/40 backdrop-blur-sm dark:bg-black/60"
    >
      <div className="flex flex-col items-center gap-4 rounded-2xl border border-border bg-card px-12 py-10 shadow-2xl">
        <Loader2 className="h-10 w-10 animate-spin text-indigo-600" />
        <div className="text-center">
          <p className="text-sm font-bold text-foreground">{message}</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Please do not close this page
          </p>
        </div>
      </div>
    </div>
  );
}

/** Loading placeholder shaped like the page it precedes. */
function DetailsSkeleton() {
  return (
    <div className="min-h-screen bg-background">
      <div className="border-b border-border bg-card px-6 py-3.5">
        <div className="mx-auto flex max-w-6xl items-center justify-between">
          <div className="space-y-2">
            <Skeleton className="h-4 w-32" />
            <Skeleton className="h-3 w-56" />
          </div>
          <div className="flex gap-2">
            <Skeleton className="h-6 w-24 rounded-full" />
            <Skeleton className="h-6 w-20 rounded-full" />
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-6xl space-y-5 px-6 py-6">
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          <div className="space-y-5 lg:col-span-2">
            {[0, 1].map((index) => (
              <div
                key={index}
                className="space-y-4 rounded-2xl border border-border bg-card p-5"
              >
                <Skeleton className="h-3 w-32" />
                <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
                  {Array.from({ length: 6 }).map((_, cell) => (
                    <div key={cell} className="space-y-2">
                      <Skeleton className="h-2.5 w-16" />
                      <Skeleton className="h-4 w-24" />
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
          <div className="space-y-5">
            {[0, 1, 2].map((index) => (
              <div
                key={index}
                className="space-y-3 rounded-2xl border border-border bg-card p-5"
              >
                <Skeleton className="h-3 w-24" />
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-2/3" />
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

/** Full-page terminal state (load failure, missing order). */
function PageState({ icon: Icon, title, description, children }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-background px-6 text-center">
      <Icon className="h-12 w-12 text-muted-foreground/40" />
      <div>
        <p className="text-sm font-semibold text-foreground">{title}</p>
        {description ? (
          <p className="mx-auto mt-1 max-w-sm text-xs text-muted-foreground">
            {description}
          </p>
        ) : null}
      </div>
      <div className="flex flex-wrap items-center justify-center gap-3">
        {children}
      </div>
    </div>
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Main Page
// ─────────────────────────────────────────────────────────────────────────────

export default function AdminOrderDetailsPage() {
  const router = useRouter();
  const { id: orderId } = useParams();

  const [order, setOrder] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [reloadToken, setReloadToken] = useState(0);

  // Per-action flags, so feedback lands on the control that was used.
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [updatingPay, setUpdatingPay] = useState(false);
  const [generatingInvoice, setGeneratingInvoice] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [invoiceStage, setInvoiceStage] = useState("");

  // Pending confirmation, or null. Shape: { kind, title, description,
  // confirmLabel, tone, run }.
  const [confirmation, setConfirmation] = useState(null);

  const anyBusy =
    updatingStatus || updatingPay || generatingInvoice || downloading;

  // ── Fetch order ────────────────────────────────────────────────────────────
  useEffect(() => {
    if (!orderId) return;

    const controller = new AbortController();

    async function fetchOrder() {
      setIsLoading(true);
      setLoadError(null);

      try {
        const res = await fetch(`/api/admin/orders/${orderId}`, {
          signal: controller.signal,
        });

        if (!res.ok) {
          const body = await res.json().catch(() => ({}));
          throw new Error(body.error || `Request failed (${res.status})`);
        }

        const data = await res.json();
        setOrder(data.order ?? null);
      } catch (error) {
        if (error.name === "AbortError") return;

        // The page now reports the failure and offers a retry. It used to toast
        // and immediately `router.push("/admin/orders")` — a path that does not
        // exist in this app (the list lives at /dashboard/order/manage), so a
        // transient network error dropped the admin on a 404.
        setLoadError(error.message || "Something went wrong.");
        setOrder(null);
      } finally {
        if (!controller.signal.aborted) setIsLoading(false);
      }
    }

    fetchOrder();
    return () => controller.abort();
  }, [orderId, reloadToken]);

  // ── Generic PATCH ──────────────────────────────────────────────────────────
  const patch = useCallback(
    async (updates, successMsg) => {
      const res = await fetch(`/api/admin/orders/${orderId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(updates),
      });

      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || "Request failed");
      }

      const data = await res.json();
      setOrder(data.order);
      toast.success(successMsg);
      return data.order;
    },
    [orderId]
  );

  // ── Status change ──────────────────────────────────────────────────────────
  const applyStatusChange = useCallback(
    async (newStatus) => {
      setUpdatingStatus(true);
      try {
        await patch(
          { status: newStatus },
          `Status updated to ${STATUS_META[newStatus]?.label ?? newStatus}.`
        );
      } catch (error) {
        toast.error(error.message);
      } finally {
        setUpdatingStatus(false);
        setConfirmation(null);
      }
    },
    [patch]
  );

  const handleStatusChange = useCallback(
    (newStatus) => {
      // Re-selecting the current value used to fire a pointless PATCH.
      if (!order || newStatus === order.status) return;

      if (TERMINAL_STATUSES.includes(newStatus)) {
        setConfirmation({
          kind: "status",
          tone: newStatus === "CANCELLED" ? "danger" : "warning",
          title: `Mark this order as ${STATUS_META[newStatus]?.label}?`,
          description:
            newStatus === "CANCELLED"
              ? "Cancelling returns every item to stock and cannot be undone — the order cannot be re-opened afterwards."
              : "Delivered is a final state. The order cannot be moved to another status afterwards.",
          confirmLabel: `Yes, mark ${STATUS_META[newStatus]?.label}`,
          run: () => applyStatusChange(newStatus),
        });
        return;
      }

      applyStatusChange(newStatus);
    },
    [order, applyStatusChange]
  );

  // ── Payment toggle ─────────────────────────────────────────────────────────
  const applyPaymentToggle = useCallback(
    async (nextPaid) => {
      setUpdatingPay(true);
      try {
        await patch(
          { isPaid: nextPaid },
          nextPaid ? "Order marked as paid." : "Order marked as unpaid."
        );
      } catch (error) {
        toast.error(error.message);
      } finally {
        setUpdatingPay(false);
        setConfirmation(null);
      }
    },
    [patch]
  );

  const handlePaymentToggle = useCallback(() => {
    if (!order) return;
    const nextPaid = !order.isPaid;

    // Reversing payment on an invoiced order contradicts a document the
    // customer has already been sent, so that direction asks first.
    if (!nextPaid && order.isInvoiceGenerated) {
      setConfirmation({
        kind: "payment",
        tone: "warning",
        title: "Mark an invoiced order as unpaid?",
        description:
          "An invoice has already been generated and emailed for this order. Marking it unpaid will disagree with the document the customer holds.",
        confirmLabel: "Yes, mark unpaid",
        run: () => applyPaymentToggle(false),
      });
      return;
    }

    applyPaymentToggle(nextPaid);
  }, [order, applyPaymentToggle]);

  // ── Generate invoice ───────────────────────────────────────────────────────
  const handleGenerateInvoice = useCallback(async () => {
    if (!order?.isPaid) {
      toast.warn("Mark the order as paid before generating an invoice.");
      return;
    }

    setGeneratingInvoice(true);
    setInvoiceStage("Generating invoice…");

    try {
      const updated = await patch(
        {
          generateInvoice: true,
          // Auto-advance PENDING → PROCESSING when an invoice is created.
          ...(order.status === "PENDING" ? { status: "PROCESSING" } : {}),
        },
        "Invoice generated successfully."
      );

      if (updated?.isInvoiceGenerated && updated?.invoice?.id) {
        setInvoiceStage("Emailing the invoice to the customer…");

        const emailRes = await fetch(
          `/api/admin/invoices/${updated.invoice.id}/pdf`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
          }
        );

        if (!emailRes.ok) {
          const body = await emailRes.json().catch(() => ({}));
          // The invoice itself exists at this point, so this is a partial
          // success and is reported as one rather than as a failed generation.
          toast.error(
            body.error ||
              "The invoice was created but the email could not be sent."
          );
        } else {
          toast.success("Invoice emailed to the customer.");
        }
      }
    } catch (error) {
      toast.error(error.message || "Failed to generate the invoice.");
    } finally {
      setGeneratingInvoice(false);
      setInvoiceStage("");
    }
  }, [order, patch]);

  // ── Download invoice PDF ───────────────────────────────────────────────────
  const handleDownloadInvoice = useCallback(async () => {
    if (!order?.invoice?.id) return;

    setDownloading(true);
    let objectUrl;

    try {
      const res = await fetch(`/api/admin/invoices/${order.invoice.id}/pdf`);
      if (!res.ok) throw new Error("The server could not produce the PDF.");

      const blob = await res.blob();
      objectUrl = window.URL.createObjectURL(blob);

      const link = Object.assign(document.createElement("a"), {
        href: objectUrl,
        download: `invoice-${order.invoice.invoiceNumber || order.id}.pdf`,
      });
      document.body.appendChild(link);
      link.click();
      link.remove();

      toast.success("Invoice downloaded.");
    } catch (error) {
      toast.error(`Download failed: ${error.message}`);
    } finally {
      // Revoked in `finally` so an early failure does not leak the object URL.
      if (objectUrl) window.URL.revokeObjectURL(objectUrl);
      setDownloading(false);
    }
  }, [order]);

  // ─────────────────────────────────────────────────────────────────────────
  // Loading / error screens
  // ─────────────────────────────────────────────────────────────────────────

  if (isLoading) return <DetailsSkeleton />;

  if (loadError) {
    return (
      <PageState
        icon={WifiOff}
        title="Could not load this order"
        description={loadError}
      >
        <button
          type="button"
          onClick={() => setReloadToken((token) => token + 1)}
          className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2 text-sm font-semibold text-white shadow-sm transition-all hover:bg-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Try again
        </button>
        <button
          type="button"
          onClick={() => router.push(ORDERS_LIST_PATH)}
          className="rounded-xl border border-border bg-card px-5 py-2 text-sm font-medium text-foreground transition-all hover:bg-muted"
        >
          Back to orders
        </button>
      </PageState>
    );
  }

  if (!order) {
    return (
      <PageState
        icon={AlertCircle}
        title="Order not found"
        description="It may have been deleted, or the link may be out of date."
      >
        <button
          type="button"
          onClick={() => router.push(ORDERS_LIST_PATH)}
          className="rounded-xl border border-border bg-card px-5 py-2 text-sm font-medium text-foreground transition-all hover:bg-muted"
        >
          ← Back to orders
        </button>
      </PageState>
    );
  }

  // ── Derived values ─────────────────────────────────────────────────────────
  const hasInvoice = Boolean(order.isInvoiceGenerated && order.invoice?.id);
  const canGenerate = !order.isInvoiceGenerated && order.isPaid;
  const invoiceBlocked = !order.isInvoiceGenerated && !order.isPaid;
  const isTerminal = TERMINAL_STATUSES.includes(order.status);

  const orderTotal = Number(order.orderTotal) || 0;
  const deliveryFee = Number(order.deliveryFee) || 0;
  const subtotal = orderTotal - deliveryFee;
  const items = Array.isArray(order.items) ? order.items : [];

  // An order whose customer row or address was removed must still render.
  const customerName = order.user?.name?.trim();
  const customerEmail = order.user?.email?.trim();
  const customerInitial =
    (customerName || customerEmail || "?").charAt(0).toUpperCase() || "?";
  const address = order.shippingAddress;

  return (
    <>
      {generatingInvoice ? <BlockingOverlay message={invoiceStage} /> : null}

      {confirmation ? (
        <ConfirmDialog
          title={confirmation.title}
          description={confirmation.description}
          confirmLabel={confirmation.confirmLabel}
          tone={confirmation.tone}
          isWorking={updatingStatus || updatingPay}
          onConfirm={confirmation.run}
          onCancel={() => setConfirmation(null)}
        />
      ) : null}

      <div className="min-h-screen bg-background">
        {/* ── Sticky top bar ──────────────────────────────────────────────── */}
        <div className="sticky top-0 z-40 border-b border-border bg-card/90 shadow-sm backdrop-blur-md">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
            <div className="flex min-w-0 items-center gap-3">
              <button
                type="button"
                onClick={() => router.push(ORDERS_LIST_PATH)}
                className="inline-flex shrink-0 items-center gap-1.5 rounded text-xs font-medium text-muted-foreground transition-colors hover:text-indigo-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring dark:hover:text-indigo-400"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Orders
              </button>
              <span className="text-muted-foreground/40">/</span>
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-foreground">
                  Order Details
                </p>
                <p className="mt-0.5 truncate font-mono text-[10px] leading-none text-muted-foreground">
                  {order.id}
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <StatusPill status={order.status} />
              <PaidPill isPaid={order.isPaid} />
              {hasInvoice && order.invoice.invoiceNumber ? (
                <span className="hidden items-center gap-1.5 rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700 ring-1 ring-inset ring-indigo-200 sm:inline-flex dark:bg-indigo-400/10 dark:text-indigo-300 dark:ring-indigo-400/25">
                  <ReceiptText className="h-3 w-3" />
                  {order.invoice.invoiceNumber}
                </span>
              ) : null}
            </div>
          </div>
        </div>

        <div className="mx-auto max-w-6xl space-y-5 px-4 py-6 sm:px-6">
          {/* ── Invoice blocked warning ─────────────────────────────────── */}
          {invoiceBlocked ? (
            <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-4 dark:border-amber-400/25 dark:bg-amber-400/10">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
              <div>
                <p className="text-sm font-bold text-amber-800 dark:text-amber-200">
                  Invoice cannot be generated yet
                </p>
                <p className="mt-0.5 text-xs leading-relaxed text-amber-700 dark:text-amber-300/90">
                  You must mark this order as <strong>Paid</strong> before
                  generating an invoice. Invoices are legal documents and should
                  only be issued after payment is confirmed.
                </p>
              </div>
            </div>
          ) : null}

          {/* ── Main content grid ───────────────────────────────────────── */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
            {/* ══ LEFT ══════════════════════════════════════════════════ */}
            <div className="space-y-5 lg:col-span-2">
              <Card icon={CheckCircle2} title="Order Summary" accent="indigo">
                <div className="grid grid-cols-2 gap-x-8 gap-y-5 sm:grid-cols-3">
                  <Field label="Subtotal" value={formatBdt(subtotal)} />
                  <Field label="Delivery Fee" value={formatBdt(deliveryFee)} />
                  <Field
                    label="Grand Total"
                    value={formatBdt(orderTotal)}
                    highlight="text-base font-bold text-indigo-600 dark:text-indigo-400"
                  />
                  <Field
                    label="Transaction No."
                    value={order.transactionNumber || "N/A"}
                    mono
                  />
                  <Field
                    label="Created At"
                    value={formatDateTime(order.createdAt)}
                  />
                  <Field
                    label="Last Updated"
                    value={formatDateTime(order.updatedAt)}
                  />
                </div>

                {/* Payment toggle */}
                <div className="mt-5 flex flex-col gap-3 border-t border-border pt-5 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <p className="mb-2 text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
                      Payment Status
                    </p>
                    <PaidPill
                      isPaid={order.isPaid}
                      icon={order.isPaid ? BadgeCheck : AlertCircle}
                      paidLabel="Payment Received"
                      unpaidLabel="Awaiting Payment"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={handlePaymentToggle}
                    disabled={anyBusy}
                    className={`inline-flex items-center justify-center gap-2 rounded-xl border px-5 py-2.5 text-sm font-semibold transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 ${
                      order.isPaid
                        ? "border-border bg-card text-muted-foreground hover:border-red-300 hover:bg-red-50 hover:text-red-700 dark:hover:bg-red-400/10 dark:hover:text-red-300"
                        : "border-emerald-600 bg-emerald-600 text-white shadow-md hover:bg-emerald-700"
                    }`}
                  >
                    {updatingPay ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Banknote className="h-3.5 w-3.5" />
                    )}
                    {updatingPay
                      ? order.isPaid
                        ? "Marking unpaid…"
                        : "Marking paid…"
                      : order.isPaid
                        ? "Mark as Unpaid"
                        : "Mark as Paid"}
                  </button>
                </div>
              </Card>

              {/* Order Items */}
              <Card
                icon={Package}
                title={`Order Items · ${items.length} item${
                  items.length === 1 ? "" : "s"
                }`}
                accent="emerald"
              >
                {items.length === 0 ? (
                  <p className="py-6 text-center text-sm text-muted-foreground">
                    This order has no line items.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {items.map((item, index) => {
                      // productSnapshot is a JSON column; a legacy or partial row
                      // must not take the page down.
                      const snapshot = item.productSnapshot ?? {};
                      const unitPrice = Number(item.pricePaid) || 0;
                      const quantity = Number(item.quantity) || 0;

                      return (
                        <div
                          key={item.id ?? index}
                          className="flex items-center gap-4 rounded-xl border border-border bg-muted/50 px-4 py-3 transition-all duration-150 hover:bg-card hover:shadow-sm"
                        >
                          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-indigo-100 bg-indigo-50 text-xs font-bold text-indigo-500 dark:border-indigo-400/20 dark:bg-indigo-400/10 dark:text-indigo-300">
                            {index + 1}
                          </div>

                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-semibold text-foreground">
                              {snapshot.name ||
                                item.product?.name ||
                                "Unknown product"}
                            </p>
                            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                              <span className="rounded-md border border-border bg-card px-2 py-0.5 text-xs text-muted-foreground">
                                Qty:{" "}
                                <strong className="text-foreground">
                                  {quantity}
                                </strong>
                              </span>
                              <span className="rounded-md border border-border bg-card px-2 py-0.5 text-xs text-muted-foreground">
                                Unit:{" "}
                                <strong className="text-foreground">
                                  {formatBdt(unitPrice)}
                                </strong>
                              </span>
                              {snapshot.selectedSize ? (
                                <span className="rounded-md border border-violet-100 bg-violet-50 px-2 py-0.5 text-xs font-medium text-violet-700 dark:border-violet-400/20 dark:bg-violet-400/10 dark:text-violet-300">
                                  {snapshot.selectedSize}
                                </span>
                              ) : null}
                              {snapshot.selectedColor ? (
                                <span className="rounded-md border border-pink-100 bg-pink-50 px-2 py-0.5 text-xs font-medium text-pink-700 dark:border-pink-400/20 dark:bg-pink-400/10 dark:text-pink-300">
                                  {snapshot.selectedColor}
                                </span>
                              ) : null}
                            </div>
                          </div>

                          <div className="shrink-0 text-right">
                            <p className="text-sm font-bold tabular-nums text-foreground">
                              {formatBdt(unitPrice * quantity)}
                            </p>
                            <p className="mt-0.5 text-[10px] uppercase tracking-wide text-muted-foreground">
                              line total
                            </p>
                          </div>
                        </div>
                      );
                    })}

                    <div className="mt-1 flex items-center justify-between rounded-xl border border-indigo-100 bg-indigo-50 px-4 py-3.5 dark:border-indigo-400/20 dark:bg-indigo-400/10">
                      <span className="text-xs font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-300">
                        Grand Total
                      </span>
                      <span className="text-base font-bold tabular-nums text-indigo-700 dark:text-indigo-200">
                        {formatBdt(orderTotal)}
                      </span>
                    </div>
                  </div>
                )}
              </Card>
            </div>

            {/* ══ RIGHT ═════════════════════════════════════════════════ */}
            <div className="space-y-5 lg:col-span-1">
              {/* Status */}
              <Card icon={Clock4} title="Order Status" accent="amber">
                <div className="space-y-3">
                  <StatusPill status={order.status} />

                  <Select
                    value={order.status}
                    onValueChange={handleStatusChange}
                    disabled={anyBusy || isTerminal}
                  >
                    <SelectTrigger
                      className="h-10 w-full rounded-xl border-border bg-card text-sm"
                      aria-label="Change order status"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {Object.entries(STATUS_META).map(([value, meta]) => (
                        <SelectItem key={value} value={value}>
                          <div className="flex items-center gap-2">
                            <meta.Icon className="h-3.5 w-3.5" />
                            {meta.label}
                          </div>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>

                  {/* The API refuses to move away from a terminal status, so the
                      control is disabled with the reason shown rather than
                      failing on submit. */}
                  {isTerminal ? (
                    <div className="flex items-start gap-2 rounded-lg border border-border bg-muted/60 px-3 py-2 text-xs text-muted-foreground">
                      <Lock className="mt-0.5 h-3 w-3 shrink-0" />
                      <span>
                        <strong className="text-foreground">
                          {STATUS_META[order.status]?.label}
                        </strong>{" "}
                        is a final state — this order&apos;s status can no longer
                        be changed.
                      </span>
                    </div>
                  ) : null}

                  {updatingStatus ? (
                    <div
                      role="status"
                      className="flex items-center gap-2 rounded-lg border border-amber-100 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-700 dark:border-amber-400/20 dark:bg-amber-400/10 dark:text-amber-300"
                    >
                      <Loader2 className="h-3 w-3 shrink-0 animate-spin" />
                      Updating status…
                    </div>
                  ) : null}
                </div>
              </Card>

              {/* Customer */}
              <Card icon={User2} title="Customer" accent="indigo">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-sm font-bold text-indigo-600 dark:bg-indigo-400/15 dark:text-indigo-300">
                    {customerInitial}
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-foreground">
                      {customerName || "—"}
                    </p>
                    <p className="mt-0.5 flex items-center gap-1 truncate text-xs text-muted-foreground">
                      <Mail className="h-3 w-3 shrink-0" />
                      {customerEmail || "No email on record"}
                    </p>
                  </div>
                </div>
              </Card>

              {/* Shipping */}
              <Card icon={MapPin} title="Shipping Address" accent="emerald">
                {address ? (
                  <address className="space-y-1.5 text-sm not-italic text-foreground">
                    <p className="font-semibold text-foreground">
                      {address.street || "—"}
                    </p>
                    <p className="text-muted-foreground">
                      {[address.city, address.state, address.zipCode]
                        .filter(Boolean)
                        .join(", ") || "—"}
                    </p>
                    {address.country ? (
                      <p className="text-muted-foreground">{address.country}</p>
                    ) : null}
                    {address.phoneNumber ? (
                      <p className="flex items-center gap-1.5 pt-1 text-muted-foreground">
                        <Phone className="h-3 w-3 shrink-0" />
                        {address.phoneNumber}
                      </p>
                    ) : null}
                  </address>
                ) : (
                  <p className="text-sm text-muted-foreground">
                    No shipping address is attached to this order.
                  </p>
                )}
              </Card>

              {/* Payment Method */}
              {order.paymentMethod ? (
                <Card icon={CreditCard} title="Payment Method" accent="rose">
                  <div className="space-y-3">
                    <Field label="Method" value={order.paymentMethod.name} />
                    {order.paymentMethod.accountNumber ? (
                      <Field
                        label="Account"
                        value={order.paymentMethod.accountNumber}
                        mono
                      />
                    ) : null}
                    {order.paymentMethod.instructions ? (
                      <Field
                        label="Instructions"
                        value={order.paymentMethod.instructions}
                      />
                    ) : null}
                  </div>
                </Card>
              ) : null}
            </div>
          </div>

          {/* ── Action Bar ──────────────────────────────────────────────── */}
          <div className="rounded-2xl border border-border bg-card px-4 py-5 shadow-sm sm:px-6">
            <p className="mb-4 text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
              Actions
            </p>

            <div className="flex flex-col gap-3 sm:flex-row">
              {canGenerate ? (
                <ActionBtn
                  onClick={handleGenerateInvoice}
                  disabled={anyBusy}
                  loading={generatingInvoice}
                  loadingText="Generating invoice…"
                  icon={ReceiptText}
                  label={
                    order.status === "PENDING"
                      ? "Confirm & Generate Invoice"
                      : "Generate Invoice"
                  }
                  variant="primary"
                />
              ) : null}

              {/* A real disabled button rather than a styled div, so it is
                  reachable and announced as disabled. */}
              {invoiceBlocked ? (
                <button
                  type="button"
                  disabled
                  className="inline-flex flex-1 cursor-not-allowed select-none items-center justify-center gap-2.5 rounded-xl border border-border bg-muted px-6 py-3.5 text-sm font-semibold text-muted-foreground"
                >
                  <AlertCircle className="h-4 w-4" />
                  Mark as Paid to Generate Invoice
                </button>
              ) : null}

              {hasInvoice ? (
                <ActionBtn
                  onClick={handleDownloadInvoice}
                  disabled={anyBusy}
                  loading={downloading}
                  loadingText="Preparing PDF…"
                  icon={Download}
                  label="Download Invoice PDF"
                  variant="emerald"
                />
              ) : null}

              {hasInvoice && order.invoice.invoiceNumber ? (
                <div className="inline-flex items-center justify-center gap-2 rounded-xl border border-indigo-100 bg-indigo-50 px-4 py-3.5 text-xs font-bold text-indigo-700 sm:flex-none dark:border-indigo-400/20 dark:bg-indigo-400/10 dark:text-indigo-300">
                  <FileText className="h-3.5 w-3.5 shrink-0" />
                  {order.invoice.invoiceNumber}
                </div>
              ) : null}
            </div>

            {downloading ? (
              <div
                role="status"
                className="mt-3 flex flex-wrap items-center gap-2.5 rounded-xl border border-emerald-100 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-700 dark:border-emerald-400/20 dark:bg-emerald-400/10 dark:text-emerald-300"
              >
                <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
                <span className="font-semibold">Fetching the PDF…</span>
                <span className="hidden text-emerald-500 sm:inline dark:text-emerald-400/80">
                  The download will start automatically.
                </span>
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </>
  );
}
