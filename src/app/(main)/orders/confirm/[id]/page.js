"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  AlertCircle,
  BadgeCheck,
  Ban,
  CheckCircle,
  Clock4,
  CreditCard,
  MapPin,
  Package,
  RefreshCw,
  TruckIcon,
} from "lucide-react";
import { formatBdt } from "@/lib/format";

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

function StatusPill({ status }) {
  const meta = STATUS_META[status] ?? STATUS_META.PENDING;
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ring-1 ring-inset ${meta.cls}`}
    >
      <meta.Icon className="h-3 w-3" />
      {meta.label}
    </span>
  );
}

function formatDate(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "—"
    : date.toLocaleDateString("en-GB", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      });
}

function InfoCard({ icon: Icon, title, children }) {
  return (
    <div className="rounded-2xl border border-border bg-card p-5 shadow-sm">
      <div className="mb-3 flex items-center gap-2">
        <span className="flex h-7 w-7 items-center justify-center rounded-lg border border-border bg-muted/60">
          <Icon className="h-3.5 w-3.5 text-muted-foreground" />
        </span>
        <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          {title}
        </h2>
      </div>
      {children}
    </div>
  );
}

function ConfirmationSkeleton() {
  return (
    <div className="min-h-screen bg-background px-4 py-12 sm:px-6">
      <div className="mx-auto max-w-3xl space-y-6">
        <div className="flex flex-col items-center gap-3">
          <Skeleton className="h-16 w-16 rounded-full" />
          <Skeleton className="h-8 w-56" />
          <Skeleton className="h-4 w-72" />
        </div>
        <div className="space-y-4 rounded-2xl border border-border bg-card p-6">
          <Skeleton className="h-5 w-48" />
          {[0, 1].map((index) => (
            <div key={index} className="flex items-center justify-between">
              <div className="space-y-2">
                <Skeleton className="h-4 w-40" />
                <Skeleton className="h-3 w-24" />
              </div>
              <Skeleton className="h-4 w-20" />
            </div>
          ))}
          <Skeleton className="h-px w-full" />
          <div className="flex justify-between">
            <Skeleton className="h-5 w-16" />
            <Skeleton className="h-5 w-24" />
          </div>
        </div>
      </div>
    </div>
  );
}

function PageState({ icon: Icon, tone = "muted", title, description, children }) {
  const tones = {
    muted: "text-muted-foreground/40",
    danger: "text-red-500",
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-background px-6 text-center">
      <Icon className={`h-12 w-12 ${tones[tone]}`} />
      <div>
        <h1 className="text-2xl font-bold text-foreground">{title}</h1>
        {description ? (
          <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
            {description}
          </p>
        ) : null}
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-center gap-3">
        {children}
      </div>
    </div>
  );
}

export default function OrderConfirmationPage() {
  const { id } = useParams();

  const [order, setOrder] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);
  const [reloadToken, setReloadToken] = useState(0);

  useEffect(() => {
    if (!id) {
      setError("No order reference was provided.");
      setIsLoading(false);
      return;
    }

    const controller = new AbortController();

    async function fetchOrder() {
      setIsLoading(true);
      setError(null);

      try {
        const res = await fetch(`/api/admin/orders/${id}`, {
          signal: controller.signal,
        });

        if (!res.ok) {
          const body = await res.json().catch(() => ({}));
          throw new Error(body.error || "We could not load your order.");
        }

        const data = await res.json();
        setOrder(data.order ?? null);
      } catch (err) {
        if (err.name === "AbortError") return;
        // No toast here. The failure already owns the whole page, and firing a
        // toast as well reported the same problem twice.
        setError(err.message);
        setOrder(null);
      } finally {
        if (!controller.signal.aborted) setIsLoading(false);
      }
    }

    fetchOrder();
    return () => controller.abort();
  }, [id, reloadToken]);

  if (isLoading) return <ConfirmationSkeleton />;

  if (error) {
    return (
      <PageState
        icon={AlertCircle}
        tone="danger"
        title="We could not load your order"
        description={`${error} Your order may still have been placed — check "My orders" before ordering again.`}
      >
        <Button onClick={() => setReloadToken((token) => token + 1)}>
          <RefreshCw className="mr-2 h-3.5 w-3.5" />
          Try again
        </Button>
        <Link href="/orders">
          <Button variant="outline">View my orders</Button>
        </Link>
      </PageState>
    );
  }

  if (!order) {
    return (
      <PageState
        icon={Package}
        title="Order not found"
        description="This order could not be found. It may belong to a different account."
      >
        <Link href="/orders">
          <Button variant="outline">View my orders</Button>
        </Link>
        <Link href="/">
          <Button>Continue shopping</Button>
        </Link>
      </PageState>
    );
  }

  const items = Array.isArray(order.items) ? order.items : [];

  // Figures come from the order as the server recorded them.
  //
  // The total used to be recomputed here as sum(product.price × quantity) from
  // the *live* catalogue, which was wrong twice over: it left the delivery fee
  // out entirely, and any later price change rewrote the total on an order that
  // had already been charged. `orderTotal` is the amount actually taken.
  const orderTotal = Number(order.orderTotal) || 0;
  const deliveryFee = Number(order.deliveryFee) || 0;
  const subtotal = orderTotal - deliveryFee;
  const address = order.shippingAddress;

  return (
    <div className="min-h-screen bg-background px-4 py-12 sm:px-6 lg:py-16">
      <div className="mx-auto max-w-3xl">
        {/* ── Confirmation banner ── */}
        <div className="mb-10 text-center">
          <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-emerald-50 ring-1 ring-emerald-200 dark:bg-emerald-400/10 dark:ring-emerald-400/25">
            <CheckCircle className="h-8 w-8 text-emerald-600 dark:text-emerald-400" />
          </div>
          <h1 className="text-3xl font-extrabold tracking-tight text-foreground sm:text-4xl">
            Thank you!
          </h1>
          <p className="mt-2 text-base text-muted-foreground">
            Your order has been placed successfully. A confirmation email is on
            its way.
          </p>
        </div>

        {/* ── Order header ── */}
        <div className="mb-6 rounded-2xl border border-border bg-card shadow-sm">
          <div className="flex flex-col gap-3 border-b border-border px-6 py-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <p className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
                Order reference
              </p>
              <p className="mt-1 truncate font-mono text-sm font-semibold text-foreground">
                {order.transactionNumber || order.id}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <StatusPill status={order.status} />
              <span className="text-xs text-muted-foreground">
                {formatDate(order.createdAt)}
              </span>
            </div>
          </div>

          {/* ── Items ── */}
          <div className="px-6 py-5">
            <h2 className="mb-4 text-sm font-semibold text-foreground">
              {items.length} item{items.length === 1 ? "" : "s"} ordered
            </h2>

            {items.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                No line items are recorded for this order.
              </p>
            ) : (
              <ul className="divide-y divide-border">
                {items.map((item, index) => {
                  // The snapshot describes the product as it was bought, and
                  // `pricePaid` is the price actually charged. Reading
                  // `product.name` / `product.price` showed the current
                  // catalogue instead, so a later rename or repricing changed
                  // what this receipt claimed the customer had paid.
                  const snapshot = item.productSnapshot ?? {};
                  const name =
                    snapshot.name || item.product?.name || "Unknown product";
                  const quantity = Number(item.quantity) || 0;
                  const unitPrice = Number(item.pricePaid) || 0;

                  return (
                    <li
                      key={item.id ?? index}
                      className="flex items-start justify-between gap-4 py-4 first:pt-0 last:pb-0"
                    >
                      <div className="min-w-0">
                        <p className="font-medium text-foreground">{name}</p>
                        <p className="mt-1 text-sm text-muted-foreground">
                          {quantity} × {formatBdt(unitPrice)}
                        </p>
                        {snapshot.selectedSize || snapshot.selectedColor ? (
                          <p className="mt-1 text-xs text-muted-foreground">
                            {[snapshot.selectedSize, snapshot.selectedColor]
                              .filter(Boolean)
                              .join(" · ")}
                          </p>
                        ) : null}
                      </div>
                      <p className="shrink-0 font-semibold tabular-nums text-foreground">
                        {formatBdt(unitPrice * quantity)}
                      </p>
                    </li>
                  );
                })}
              </ul>
            )}

            {/* ── Totals ── */}
            <dl className="mt-6 space-y-2 border-t border-border pt-4 text-sm">
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Subtotal</dt>
                <dd className="tabular-nums text-foreground">
                  {formatBdt(subtotal)}
                </dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Delivery</dt>
                <dd className="tabular-nums text-foreground">
                  {deliveryFee > 0 ? formatBdt(deliveryFee) : "Free"}
                </dd>
              </div>
              <div className="flex justify-between border-t border-border pt-2.5 text-base font-extrabold">
                <dt className="text-foreground">Total paid</dt>
                <dd className="tabular-nums text-foreground">
                  {formatBdt(orderTotal)}
                </dd>
              </div>
            </dl>
          </div>
        </div>

        {/* ── Delivery + payment ── */}
        <div className="mb-8 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <InfoCard icon={MapPin} title="Delivering to">
            {address ? (
              <address className="space-y-1 text-sm not-italic">
                <p className="font-medium text-foreground">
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
                  <p className="text-muted-foreground">
                    {address.phoneNumber}
                  </p>
                ) : null}
              </address>
            ) : (
              <p className="text-sm text-muted-foreground">
                No address on record.
              </p>
            )}
          </InfoCard>

          <InfoCard icon={CreditCard} title="Payment">
            <p className="text-sm font-medium text-foreground">
              {order.paymentMethod?.name || "—"}
            </p>
            <p className="mt-1 text-sm text-muted-foreground">
              {order.isPaid ? "Payment received" : "Awaiting confirmation"}
            </p>
            {order.transactionNumber ? (
              <p className="mt-2 break-all font-mono text-xs text-muted-foreground">
                {order.transactionNumber}
              </p>
            ) : null}
          </InfoCard>
        </div>

        <div className="flex flex-col justify-center gap-3 sm:flex-row">
          <Link href="/orders" className="sm:w-auto">
            <Button variant="outline" className="w-full">
              View my orders
            </Button>
          </Link>
          <Link href="/" className="sm:w-auto">
            <Button className="w-full px-8 font-semibold">
              Continue shopping
            </Button>
          </Link>
        </div>
      </div>
    </div>
  );
}
