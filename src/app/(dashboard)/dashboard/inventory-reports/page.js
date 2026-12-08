"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  BarChart3,
  Loader2,
  AlertCircle,
  TrendingUp,
  ShoppingCart,
  RefreshCw,
} from "lucide-react";
import AdminPageHeader from "@/components/Admin/Dashboard/AdminPageHeader";

const tk = (n) =>
  "৳" + Number(n || 0).toLocaleString("en-BD", { maximumFractionDigits: 0 });

const pct = (n) =>
  (isNaN(n) || !isFinite(n) ? "0" : Number(n).toFixed(1)) + "%";

const NOW = new Date();

// The current year and the four before it, so the list never goes stale.
const YEAR_OPTIONS = Array.from({ length: 5 }, (_, i) => new Date().getFullYear() - 4 + i);

const TABS = [
  ["monthly", "Monthly"],
  ["interest", "EMI profit"],
];

/* ── One figure from the year ────────────────────────────────── */
function Total({ label, value, sub }) {
  return (
    <div className="rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 p-4">
      <p className="truncate text-sm text-gray-500 dark:text-gray-400">{label}</p>
      <p className="mt-1 text-xl font-semibold tabular-nums text-gray-900 dark:text-gray-100">{value}</p>
      {sub && <p className="mt-1 text-xs tabular-nums text-gray-500 dark:text-gray-400">{sub}</p>}
    </div>
  );
}

/* ── A line of the EMI comparison ────────────────────────────── */
function Line({ label, value, strong, gain }) {
  return (
    <div className="flex items-baseline justify-between gap-4 text-sm">
      <span className={strong ? "text-gray-900 dark:text-gray-100" : "text-gray-500 dark:text-gray-400"}>{label}</span>
      <span
        className={`tabular-nums ${
          gain ? "font-medium text-emerald-600" : strong ? "font-medium text-gray-900 dark:text-gray-100" : "text-gray-900 dark:text-gray-100"
        }`}
      >
        {value}
      </span>
    </div>
  );
}

export default function ReportsPage() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [year, setYear] = useState(String(NOW.getFullYear()));
  const [tenure, setTenure] = useState("6");
  const [activeTab, setActiveTab] = useState("monthly");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch(`/api/admin/inventory/reports/monthly?year=${year}`);
      const result = await res.json();
      if (!res.ok) throw new Error(result.error || "Could not load the report");
      setData(result);
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [year]);

  useEffect(() => {
    load();
  }, [load]);

  const months = data?.months || [];
  const totals = data?.totals || {};
  const interest = data?.interestScenarios || [];
  const maxProfit = Math.max(...months.map((m) => m.profit), 1);

  // The month the accent goes to, and the only coloured bar in the chart.
  const bestMonth = months.reduce(
    (best, m) => (!best || m.profit > best.profit ? m : best),
    null
  );
  const monthLabel = (m) => `${m.monthName?.slice(0, 3)} ${m.year}`;

  const filteredInterest = interest
    .filter((product) => product.scenarios.some((s) => s.tenure === parseInt(tenure)))
    .map((product) => ({
      ...product,
      scenario10: product.scenarios.find(
        (s) => s.rate === 10 && s.tenure === parseInt(tenure)
      ),
      scenario20: product.scenarios.find(
        (s) => s.rate === 20 && s.tenure === parseInt(tenure)
      ),
    }));

  // Every EMI figure on this page is judged against the cash sale, so the
  // totals row is worked out the same way as each product card.
  const sumScenario = (key) =>
    filteredInterest.reduce(
      (sum, p) => sum + (p[key]?.profitPerUnit || 0) * p.unitsSold,
      0
    );
  const sumGain = (key) =>
    filteredInterest.reduce((sum, p) => {
      if (!p[key]) return sum;
      const base = p.unitsSold > 0 ? p.baseProfit / p.unitsSold : 0;
      return sum + (p[key].profitPerUnit - base) * p.unitsSold;
    }, 0);

  const monthWord = (n) => `${n || 0} ${n === 1 ? "month" : "months"}`;

  return (
    <div className="space-y-6 p-4 sm:p-6">
      <AdminPageHeader
        title="Reports"
        description="Profit by month, and what the same stock earns sold on EMI"
        actions={
          <>
            <Select value={year} onValueChange={setYear}>
              <SelectTrigger className="w-28" aria-label="Report year">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {YEAR_OPTIONS.map((item) => (
                  <SelectItem key={item} value={String(item)}>
                    {item}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              variant="outline"
              size="icon"
              onClick={load}
              disabled={loading}
              aria-label="Reload the report"
            >
              <RefreshCw
                className={`size-4 ${loading ? "animate-spin" : ""}`}
                aria-hidden="true"
              />
            </Button>
          </>
        }
      />

      {/* Two reports from the same year */}
      <div className="flex gap-1 border-b border-gray-200 dark:border-gray-700" role="tablist">
        {TABS.map(([value, label]) => (
          <button
            key={value}
            role="tab"
            aria-selected={activeTab === value}
            onClick={() => setActiveTab(value)}
            className={`-mb-px border-b-2 px-4 py-2 text-sm transition-colors ${
              activeTab === value
                ? "border-primary font-medium text-primary"
                : "border-transparent text-gray-500 dark:text-gray-400 hover:text-gray-900 hover:dark:text-gray-100"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {error && (
        <Alert variant="destructive">
          <AlertCircle className="size-4" aria-hidden="true" />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-32">
          <Loader2 className="size-6 animate-spin text-gray-400 dark:text-gray-500" aria-hidden="true" />
        </div>
      ) : activeTab === "monthly" ? (
        <div className="space-y-6">
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <Total label="Revenue" value={tk(totals.revenue)} sub={`across ${year}`} />
            <Total label="Buy cost" value={tk(totals.cost)} sub="what the stock cost" />
            <Total
              label="Profit"
              value={tk(totals.profit)}
              sub={`${pct(totals.profitMargin)} on cost`}
            />
            <Total
              label="Average month"
              value={tk(totals.avgMonthlyProfit)}
              sub={`over ${monthWord(totals.monthCount)}`}
            />
          </div>

          {months.length === 0 ? (
            <div className="rounded-2xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-4 py-20 text-center">
              <BarChart3 className="mx-auto size-6 text-gray-400 dark:text-gray-500" aria-hidden="true" />
              <p className="mt-3 text-sm text-gray-900 dark:text-gray-100">No sales recorded in {year}</p>
              <Button asChild className="mt-4 gap-2">
                <Link href="/dashboard/inventory-sales">
                  <ShoppingCart className="size-4" aria-hidden="true" />
                  Record a sale
                </Link>
              </Button>
            </div>
          ) : (
            <>
              {/* Profit by month — the one chart on this page */}
              <div className="rounded-2xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 p-5">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h2 className="text-sm font-medium text-gray-900 dark:text-gray-100">Profit by month</h2>
                  {bestMonth && (
                    <p className="text-xs tabular-nums text-gray-500 dark:text-gray-400">
                      Best month {monthLabel(bestMonth)} · {tk(bestMonth.profit)}
                    </p>
                  )}
                </div>

                <div className="mt-5 space-y-3">
                  {months.map((month) => {
                    const isBest = bestMonth && month.month === bestMonth.month;
                    return (
                      <div
                        key={`${month.year}-${month.month}`}
                        className="flex items-center gap-4"
                      >
                        <div className="w-20 shrink-0 text-right text-xs tabular-nums text-gray-500 dark:text-gray-400">
                          {monthLabel(month)}
                        </div>
                        <div className="h-6 flex-1 overflow-hidden rounded bg-gray-100 dark:bg-gray-800">
                          <div
                            className={`h-full rounded ${isBest ? "bg-primary" : "bg-gray-300 dark:bg-gray-600"}`}
                            style={{
                              width: `${Math.max(2, (month.profit / maxProfit) * 100)}%`,
                            }}
                          />
                        </div>
                        <div
                          className={`w-24 shrink-0 text-right text-sm tabular-nums ${
                            isBest ? "font-medium text-gray-900 dark:text-gray-100" : "text-gray-500 dark:text-gray-400"
                          }`}
                        >
                          {tk(month.profit)}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* The figures behind the chart */}
              <div className="hidden overflow-hidden rounded-2xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 md:block">
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow className="bg-gray-50 dark:bg-gray-800/60 hover:bg-gray-50 hover:dark:bg-gray-800/60">
                        <TableHead>Month</TableHead>
                        <TableHead className="text-right">Units sold</TableHead>
                        <TableHead className="text-right">Revenue</TableHead>
                        <TableHead className="text-right">Buy cost</TableHead>
                        <TableHead className="text-right">Profit</TableHead>
                        <TableHead className="text-right">Margin</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {months.map((month) => (
                        <TableRow
                          key={`${month.year}-${month.month}`}
                          className="hover:bg-gray-50/70 hover:dark:bg-gray-800/70"
                        >
                          <TableCell className="font-medium text-gray-900 dark:text-gray-100">
                            {month.monthName} {month.year}
                          </TableCell>
                          <TableCell className="text-right tabular-nums text-gray-500 dark:text-gray-400">
                            {month.units}
                          </TableCell>
                          <TableCell className="text-right tabular-nums text-gray-900 dark:text-gray-100">
                            {tk(month.revenue)}
                          </TableCell>
                          <TableCell className="text-right tabular-nums text-gray-500 dark:text-gray-400">
                            {tk(month.cost)}
                          </TableCell>
                          <TableCell className="text-right font-medium tabular-nums text-gray-900 dark:text-gray-100">
                            {tk(month.profit)}
                          </TableCell>
                          <TableCell className="text-right tabular-nums text-gray-500 dark:text-gray-400">
                            {pct(month.profitMargin)}
                          </TableCell>
                        </TableRow>
                      ))}
                      <TableRow className="border-t-2 border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/60 hover:bg-gray-50 hover:dark:bg-gray-800/60">
                        <TableCell className="font-medium text-gray-900 dark:text-gray-100">Total</TableCell>
                        <TableCell className="text-right tabular-nums text-gray-900 dark:text-gray-100">
                          {totals.units}
                        </TableCell>
                        <TableCell className="text-right tabular-nums text-gray-900 dark:text-gray-100">
                          {tk(totals.revenue)}
                        </TableCell>
                        <TableCell className="text-right tabular-nums text-gray-900 dark:text-gray-100">
                          {tk(totals.cost)}
                        </TableCell>
                        <TableCell className="text-right font-medium tabular-nums text-gray-900 dark:text-gray-100">
                          {tk(totals.profit)}
                        </TableCell>
                        <TableCell className="text-right tabular-nums text-gray-900 dark:text-gray-100">
                          {pct(totals.profitMargin)}
                        </TableCell>
                      </TableRow>
                    </TableBody>
                  </Table>
                </div>
              </div>

              {/* Phone: one card per month */}
              <div className="space-y-3 md:hidden">
                {months.map((month) => (
                  <div
                    key={`card-${month.year}-${month.month}`}
                    className="rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 p-4"
                  >
                    <div className="flex items-baseline justify-between gap-3">
                      <p className="font-medium text-gray-900 dark:text-gray-100">
                        {month.monthName} {month.year}
                      </p>
                      <span className="font-medium tabular-nums text-gray-900 dark:text-gray-100">
                        {tk(month.profit)}
                      </span>
                    </div>
                    <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
                      <div>
                        <dt className="text-gray-500 dark:text-gray-400">Revenue</dt>
                        <dd className="mt-1 tabular-nums text-gray-900 dark:text-gray-100">{tk(month.revenue)}</dd>
                      </div>
                      <div>
                        <dt className="text-gray-500 dark:text-gray-400">Buy cost</dt>
                        <dd className="mt-1 tabular-nums text-gray-900 dark:text-gray-100">{tk(month.cost)}</dd>
                      </div>
                      <div>
                        <dt className="text-gray-500 dark:text-gray-400">Units sold</dt>
                        <dd className="mt-1 tabular-nums text-gray-900 dark:text-gray-100">{month.units}</dd>
                      </div>
                      <div>
                        <dt className="text-gray-500 dark:text-gray-400">Margin</dt>
                        <dd className="mt-1 tabular-nums text-gray-900 dark:text-gray-100">
                          {pct(month.profitMargin)}
                        </dd>
                      </div>
                    </dl>
                  </div>
                ))}

                <div className="rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50 dark:bg-gray-800/60 p-4">
                  <p className="font-medium text-gray-900 dark:text-gray-100">Total</p>
                  <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
                    <div>
                      <dt className="text-gray-500 dark:text-gray-400">Revenue</dt>
                      <dd className="mt-1 tabular-nums text-gray-900 dark:text-gray-100">{tk(totals.revenue)}</dd>
                    </div>
                    <div>
                      <dt className="text-gray-500 dark:text-gray-400">Buy cost</dt>
                      <dd className="mt-1 tabular-nums text-gray-900 dark:text-gray-100">{tk(totals.cost)}</dd>
                    </div>
                    <div>
                      <dt className="text-gray-500 dark:text-gray-400">Profit</dt>
                      <dd className="mt-1 font-medium tabular-nums text-gray-900 dark:text-gray-100">
                        {tk(totals.profit)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-gray-500 dark:text-gray-400">Margin</dt>
                      <dd className="mt-1 tabular-nums text-gray-900 dark:text-gray-100">
                        {pct(totals.profitMargin)}
                      </dd>
                    </div>
                  </dl>
                </div>
              </div>
            </>
          )}
        </div>
      ) : (
        <div className="space-y-6">
          <div className="rounded-2xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 p-5">
            <h2 className="text-sm font-medium text-gray-900 dark:text-gray-100">
              What EMI adds to each sale
            </h2>
            <p className="mt-1 max-w-prose text-sm text-gray-500 dark:text-gray-400">
              The same stock sold at 10% or 20% flat interest instead of cash, and the
              extra profit that earns per unit
            </p>

            <div className="mt-5 flex flex-wrap items-center gap-3">
              <span className="text-sm text-gray-500 dark:text-gray-400">Paid over</span>
              <div className="flex gap-2">
                {["3", "6"].map((item) => (
                  <Button
                    key={item}
                    variant={tenure === item ? "default" : "outline"}
                    size="sm"
                    onClick={() => setTenure(item)}
                    aria-pressed={tenure === item}
                    className="tabular-nums"
                  >
                    {item} months
                  </Button>
                ))}
              </div>
            </div>
          </div>

          {filteredInterest.length === 0 ? (
            <div className="rounded-2xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-4 py-20 text-center">
              <TrendingUp className="mx-auto size-6 text-gray-400 dark:text-gray-500" aria-hidden="true" />
              <p className="mt-3 text-sm text-gray-900 dark:text-gray-100">No sales to compare yet</p>
              <Button asChild className="mt-4 gap-2">
                <Link href="/dashboard/inventory-sales">
                  <ShoppingCart className="size-4" aria-hidden="true" />
                  Record a sale
                </Link>
              </Button>
            </div>
          ) : (
            <div className="space-y-4">
              {filteredInterest.map((product) => {
                const basePerUnit =
                  product.unitsSold > 0 ? product.baseProfit / product.unitsSold : 0;
                const extra10 = product.scenario10
                  ? product.scenario10.profitPerUnit - basePerUnit
                  : 0;
                const extra20 = product.scenario20
                  ? product.scenario20.profitPerUnit - basePerUnit
                  : 0;

                return (
                  <div
                    key={product.productId}
                    className="overflow-hidden rounded-2xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3 border-b border-gray-100 dark:border-gray-800 bg-gray-50 dark:bg-gray-800/60 px-5 py-4">
                      <div className="min-w-0">
                        <p className="truncate font-medium text-gray-900 dark:text-gray-100">{product.name}</p>
                        <p className="text-sm tabular-nums text-gray-500 dark:text-gray-400">
                          {product.unitsSold} sold · buy {tk(product.buyPrice)} · sell{" "}
                          {tk(product.sellPrice)}
                        </p>
                      </div>
                      <div className="shrink-0 text-right">
                        <p className="text-sm text-gray-500 dark:text-gray-400">Profit on cash</p>
                        <p className="font-medium tabular-nums text-gray-900 dark:text-gray-100">
                          {tk(product.baseProfit)}
                        </p>
                      </div>
                    </div>

                    <div className="grid divide-y divide-gray-100 dark:divide-gray-800 md:grid-cols-3 md:divide-x md:divide-y-0">
                      <div className="space-y-3 p-5">
                        <p className="text-sm font-medium text-gray-900 dark:text-gray-100">Cash</p>
                        <Line label="Sell price" value={tk(product.sellPrice)} />
                        <Line label="Buy cost" value={tk(product.buyPrice)} />
                        <div className="border-t border-gray-100 dark:border-gray-800 pt-3">
                          <Line label="Profit per unit" value={tk(basePerUnit)} strong />
                        </div>
                      </div>

                      {product.scenario10 && (
                        <div className="space-y-3 p-5">
                          <p className="text-sm font-medium text-gray-900 dark:text-gray-100">
                            10% flat · {tenure} months
                          </p>
                          <Line label="Per month" value={tk(product.scenario10.emi)} />
                          <Line
                            label="Customer pays"
                            value={tk(product.scenario10.totalPay)}
                          />
                          <Line
                            label="Interest earned"
                            value={tk(product.scenario10.interest)}
                          />
                          <div className="space-y-3 border-t border-gray-100 dark:border-gray-800 pt-3">
                            <Line
                              label="Profit per unit"
                              value={tk(product.scenario10.profitPerUnit)}
                              strong
                            />
                            <Line label="Extra vs cash" value={`+${tk(extra10)}`} gain />
                          </div>
                        </div>
                      )}

                      {product.scenario20 && (
                        <div className="space-y-3 p-5">
                          <p className="text-sm font-medium text-gray-900 dark:text-gray-100">
                            20% flat · {tenure} months
                          </p>
                          <Line label="Per month" value={tk(product.scenario20.emi)} />
                          <Line
                            label="Customer pays"
                            value={tk(product.scenario20.totalPay)}
                          />
                          <Line
                            label="Interest earned"
                            value={tk(product.scenario20.interest)}
                          />
                          <div className="space-y-3 border-t border-gray-100 dark:border-gray-800 pt-3">
                            <Line
                              label="Profit per unit"
                              value={tk(product.scenario20.profitPerUnit)}
                              strong
                            />
                            <Line label="Extra vs cash" value={`+${tk(extra20)}`} gain />
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}

              {/* Every product together */}
              <div className="overflow-hidden rounded-2xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900">
                <div className="border-b border-gray-100 dark:border-gray-800 px-5 py-4">
                  <h2 className="text-sm font-medium text-gray-900 dark:text-gray-100">
                    All products together
                  </h2>
                </div>
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow className="bg-gray-50 dark:bg-gray-800/60 hover:bg-gray-50 hover:dark:bg-gray-800/60">
                        <TableHead>Sold as</TableHead>
                        <TableHead className="text-right">Total profit</TableHead>
                        <TableHead className="text-right">Extra vs cash</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      <TableRow className="hover:bg-gray-50/70 hover:dark:bg-gray-800/70">
                        <TableCell className="font-medium text-gray-900 dark:text-gray-100">Cash</TableCell>
                        <TableCell className="text-right tabular-nums text-gray-900 dark:text-gray-100">
                          {tk(totals.profit)}
                        </TableCell>
                        <TableCell className="text-right text-gray-400 dark:text-gray-500">—</TableCell>
                      </TableRow>
                      <TableRow className="hover:bg-gray-50/70 hover:dark:bg-gray-800/70">
                        <TableCell className="font-medium text-gray-900 dark:text-gray-100">
                          10% flat · {tenure} months
                        </TableCell>
                        <TableCell className="text-right tabular-nums text-gray-900 dark:text-gray-100">
                          {tk(sumScenario("scenario10"))}
                        </TableCell>
                        <TableCell className="text-right font-medium tabular-nums text-emerald-600">
                          +{tk(sumGain("scenario10"))}
                        </TableCell>
                      </TableRow>
                      <TableRow className="hover:bg-gray-50/70 hover:dark:bg-gray-800/70">
                        <TableCell className="font-medium text-gray-900 dark:text-gray-100">
                          20% flat · {tenure} months
                        </TableCell>
                        <TableCell className="text-right tabular-nums text-gray-900 dark:text-gray-100">
                          {tk(sumScenario("scenario20"))}
                        </TableCell>
                        <TableCell className="text-right font-medium tabular-nums text-emerald-600">
                          +{tk(sumGain("scenario20"))}
                        </TableCell>
                      </TableRow>
                    </TableBody>
                  </Table>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
