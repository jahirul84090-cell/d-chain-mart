"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { CreditCard, Loader2 } from "lucide-react";
import PendingReviewsList from "./PendingReviewList";
import { OrderCard } from "./Allorders";

/**
 * A stat is a label and a figure. No icon, no tile: on this page the order
 * list carries the pictures, so the numbers only have to be readable.
 */
function Stat({ label, value, href }) {
  return (
    <Link
      href={href}
      className="flex flex-col justify-center p-4 transition-colors hover:bg-muted/50 sm:p-5"
    >
      <span className="text-2xl font-medium leading-none tabular-nums text-foreground">
        {value}
      </span>
      <span className="mt-2 text-[13px] text-muted-foreground">{label}</span>
    </Link>
  );
}

export default function UserDashboard() {
  const [stats, setStats] = useState(null);
  const [recentOrders, setRecentOrders] = useState([]);
  const [error, setError] = useState(null);

  useEffect(() => {
    Promise.all([
      fetch("/api/users/dashboard").then((r) => (r.ok ? r.json() : Promise.reject())),
      fetch("/api/orders?page=1&pageSize=3").then((r) => (r.ok ? r.json() : Promise.reject())),
    ])
      .then(([s, o]) => {
        setStats(s);
        setRecentOrders(o.data);
      })
      .catch(() => setError("We could not load your account overview, please refresh the page"));
  }, []);

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-medium tracking-[-0.01em] sm:text-[28px]">
          My account
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Track orders, manage your wishlist, EMI and addresses
        </p>
      </div>

      {error ? (
        <p role="alert" className="rounded-md border border-border p-4 text-sm text-destructive">
          {error}
        </p>
      ) : !stats ? (
        <div className="flex justify-center py-16" role="status">
          <Loader2 className="size-5 animate-spin text-muted-foreground" aria-hidden="true" />
          <span className="sr-only">Loading</span>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 divide-y divide-border overflow-hidden rounded-xl border border-border sm:divide-y-0 lg:grid-cols-4">
            <div className="border-border [&:nth-child(2)]:border-l lg:[&:not(:first-child)]:border-l">
              <Stat label="Total orders" value={stats.totalOrders} href="/orders" />
            </div>
            <div className="border-l border-border">
              <Stat label="On the way" value={stats.pendingOrders} href="/orders" />
            </div>
            <div className="border-border lg:border-l">
              <Stat label="Delivered" value={stats.completedOrders} href="/orders" />
            </div>
            <div className="border-l border-border">
              <Stat label="Wishlist" value={stats.wishlistItems} href="/wishlist" />
            </div>
          </div>

          {stats.activeLoans > 0 && (
            <Link
              href="/loans/details"
              className="flex items-center justify-between gap-3 rounded-md border border-border p-4 text-sm transition-colors hover:bg-muted/50"
            >
              <span className="flex items-center gap-3">
                <CreditCard className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                <span className="tabular-nums">
                  You have {stats.activeLoans} active EMI plan
                  {stats.activeLoans === 1 ? "" : "s"}
                </span>
              </span>
              <span className="text-muted-foreground">View</span>
            </Link>
          )}

          <PendingReviewsList />

          <section aria-labelledby="recent-orders">
            <div className="mb-4 flex items-center justify-between">
              <h2 id="recent-orders" className="text-base font-medium">
                Recent orders
              </h2>
              {recentOrders.length > 0 && (
                <Link
                  href="/orders"
                  className="text-sm text-muted-foreground transition-colors hover:text-foreground"
                >
                  View all
                </Link>
              )}
            </div>

            {recentOrders.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border p-10 text-center text-sm text-muted-foreground">
                No orders yet.{" "}
                <Link
                  href="/allproducts"
                  className="text-foreground underline underline-offset-2"
                >
                  Browse products
                </Link>
              </div>
            ) : (
              <div className="space-y-4">
                {recentOrders.map((order) => (
                  <OrderCard key={order.id} order={order} />
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
