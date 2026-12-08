"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { AlertTriangle, Banknote, Clock, Crown, Package, ShoppingBag, Users } from "lucide-react";

import { Card, CardContent, CardHeader } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import AdminPageHeader from "@/components/Admin/Dashboard/AdminPageHeader";
import { OrderStatusBadge } from "@/components/others/Allorders";
import { formatBDT, formatDate, orderNumber } from "@/lib/format";
import SummarySkeleton from "./SummarySkeleton";
import DashboardSection from "./DashboardSection";

const PERIODS = [
  { value: "all-time", label: "All time" },
  { value: "7days", label: "Last 7 days" },
  { value: "15days", label: "Last 15 days" },
  { value: "1month", label: "Last 30 days" },
];

const LOW_STOCK_AT = 5;

/* ── One number at the top of the dashboard ──────────────────── */
function Metric({ label, icon: Icon, value, sub }) {
  return (
    <Card className="border-gray-200 dark:border-gray-700 shadow-none">
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
        <p className="text-sm text-gray-500 dark:text-gray-400">{label}</p>
        <Icon className="size-4 text-gray-400 dark:text-gray-500" aria-hidden="true" />
      </CardHeader>
      <CardContent>
        <p className="text-2xl font-semibold tabular-nums text-gray-900 dark:text-gray-100">{value}</p>
        {sub && <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">{sub}</p>}
      </CardContent>
    </Card>
  );
}

export default function Summary() {
  const [loading, setLoading] = useState(true);
  const [period, setPeriod] = useState("all-time");
  const [data, setData] = useState(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetch(`/api/admin/dashboard/summary?period=${period}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("Could not load the dashboard"))))
      .then((d) => active && setData(d))
      .catch((e) => console.error("Failed to fetch dashboard data:", e))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [period]);

  const metrics = data?.metrics || {};
  const recentOrders = data?.orders?.slice(0, 5) || [];
  const topProduct = data?.topSellingProduct;
  // The worst five, so a long list of thin stock does not crowd out a card
  // meant for a glance, not an audit — the full list lives on Products.
  const lowStock = (data?.lowStockProducts || []).slice(0, 5);

  return (
    <div className="space-y-6">
      <AdminPageHeader
        title="Dashboard"
        description="How the shop is doing right now"
        actions={
          <Select value={period} onValueChange={setPeriod} disabled={loading}>
            <SelectTrigger className="w-40">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {PERIODS.map((item) => (
                <SelectItem key={item.value} value={item.value}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        }
      />

      {loading ? (
        <SummarySkeleton />
      ) : (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Metric
              label="Revenue received"
              icon={Banknote}
              value={formatBDT(metrics.totalRevenue)}
              sub={[
                metrics.emiRevenue > 0 ? `${formatBDT(metrics.emiRevenue)} from EMI` : null,
                metrics.pendingRevenue > 0 ? `${formatBDT(metrics.pendingRevenue)} awaiting payment` : null,
              ]
                .filter(Boolean)
                .join(" · ") || "No orders in this period"}
            />
            <Metric label="Orders" icon={ShoppingBag} value={metrics.totalOrders ?? 0} />
            <Metric label="Products" icon={Package} value={metrics.totalProducts ?? 0} />
            <Metric label="Customers" icon={Users} value={metrics.totalUsers ?? 0} />
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <DashboardSection title="Best seller" icon={Crown}>
              <div className="p-5">
                {topProduct ? (
                  <div className="flex items-center gap-4">
                    <div className="relative size-16 shrink-0 overflow-hidden rounded-md border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/60">
                      <Image
                        src={topProduct.image?.url || "/placeholder.png"}
                        alt={topProduct.name}
                        fill
                        sizes="64px"
                        className="object-contain p-1.5"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium text-gray-900 dark:text-gray-100">{topProduct.name}</p>
                      <p className="mt-0.5 text-sm tabular-nums text-gray-500 dark:text-gray-400">
                        {topProduct.quantitySold} sold in this period
                      </p>
                    </div>
                  </div>
                ) : (
                  <p className="text-sm text-gray-500 dark:text-gray-400">No orders in this period</p>
                )}
              </div>
            </DashboardSection>

            <DashboardSection title="Low stock" icon={AlertTriangle}>
              {lowStock.length === 0 ? (
                <p className="px-5 py-6 text-sm text-gray-500 dark:text-gray-400">
                  Every product has enough stock
                </p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow className="bg-gray-50 dark:bg-gray-800/60 hover:bg-gray-50 hover:dark:bg-gray-800/60">
                      <TableHead>Product</TableHead>
                      <TableHead className="text-right">Stock</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {lowStock.map((product) => (
                      <TableRow key={product.id} className="hover:bg-gray-50/70 hover:dark:bg-gray-800/70">
                        <TableCell className="min-w-0">
                          <Link
                            href={`/dashboard/product/edit/${product.id}`}
                            className="block truncate font-medium text-gray-900 dark:text-gray-100 hover:text-primary"
                          >
                            {product.name}
                          </Link>
                        </TableCell>
                        <TableCell
                          className={`text-right tabular-nums ${
                            product.stockAmount === 0
                              ? "font-medium text-red-600"
                              : product.stockAmount <= LOW_STOCK_AT
                              ? "font-medium text-amber-700"
                              : "text-gray-500 dark:text-gray-400"
                          }`}
                        >
                          {product.stockAmount}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </DashboardSection>
          </div>

          <DashboardSection
            title="Recent orders"
            icon={Clock}
            action={
              <Link href="/dashboard/order/manage" className="text-sm text-primary hover:underline">
                View all
              </Link>
            }
          >
            {recentOrders.length === 0 ? (
              <p className="px-5 py-6 text-sm text-gray-500 dark:text-gray-400">No orders in this period</p>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-gray-50 dark:bg-gray-800/60 hover:bg-gray-50 hover:dark:bg-gray-800/60">
                      <TableHead>Order</TableHead>
                      <TableHead>Customer</TableHead>
                      <TableHead>Placed</TableHead>
                      <TableHead className="text-right">Total</TableHead>
                      <TableHead>Status</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {recentOrders.map((order) => (
                      <TableRow key={order.id} className="hover:bg-gray-50/70 hover:dark:bg-gray-800/70">
                        <TableCell>
                          <Link
                            href={`/dashboard/order/${order.id}`}
                            className="font-medium text-primary hover:underline"
                          >
                            {orderNumber(order.id)}
                          </Link>
                        </TableCell>
                        <TableCell className="text-gray-900 dark:text-gray-100">
                          {order.user?.name || "—"}
                        </TableCell>
                        <TableCell className="whitespace-nowrap text-sm tabular-nums text-gray-500 dark:text-gray-400">
                          {formatDate(order.createdAt, { withTime: true })}
                        </TableCell>
                        <TableCell className="text-right font-medium tabular-nums text-gray-900 dark:text-gray-100">
                          {formatBDT(order.orderTotal)}
                        </TableCell>
                        <TableCell>
                          <OrderStatusBadge status={order.status} />
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </DashboardSection>
        </>
      )}
    </div>
  );
}
