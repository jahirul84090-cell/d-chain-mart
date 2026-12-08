"use client";

import { useState, useEffect } from "react";
import { TrendingUp } from "lucide-react";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from "recharts";
import { format, parseISO } from "date-fns";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import DashboardSection from "./DashboardSection";

const PERIODS = [
  { value: "day", label: "Last 24 hours" },
  { value: "week", label: "Last 7 days" },
  { value: "month", label: "Last 30 days" },
];

// One line, in the app's own blue rather than recharts' default teal, so the
// one chart on this page reads as part of the same product as the rest of it.
const LINE_COLOR = "#0b72c4";

function aggregateByDay(orders) {
  const byDay = {};
  for (const order of orders) {
    const day = format(parseISO(order.createdAt), "yyyy-MM-dd");
    byDay[day] = (byDay[day] || 0) + 1;
  }
  return Object.entries(byDay)
    .map(([date, orders]) => ({ date, orders }))
    .sort((a, b) => new Date(a.date) - new Date(b.date));
}

export default function OrdersChart() {
  const [loading, setLoading] = useState(true);
  const [period, setPeriod] = useState("week");
  const [chartData, setChartData] = useState([]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetch(`/api/admin/dashboard/orders/charts?period=${period}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("Could not load the chart"))))
      .then((data) => active && setChartData(aggregateByDay(data.orders)))
      .catch((e) => console.error("Failed to fetch chart data:", e))
      .finally(() => active && setLoading(false));
    return () => {
      active = false;
    };
  }, [period]);

  return (
    <DashboardSection
      title="Orders over time"
      icon={TrendingUp}
      action={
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
    >
      <div className="h-80 p-5">
        {loading ? (
          <Skeleton className="h-full w-full" />
        ) : chartData.length === 0 ? (
          <div className="flex h-full items-center justify-center text-sm text-gray-500 dark:text-gray-400">
            No orders in this period
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chartData}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e5e7eb" />
              <XAxis
                dataKey="date"
                tickFormatter={(value) => format(parseISO(value), "MMM d")}
                tickLine={false}
                axisLine={false}
                tick={{ fontSize: 12, fill: "#6b7280" }}
              />
              <YAxis
                allowDecimals={false}
                tickLine={false}
                axisLine={false}
                tick={{ fontSize: 12, fill: "#6b7280" }}
              />
              <Tooltip
                labelFormatter={(value) => format(parseISO(value), "d MMM yyyy")}
                formatter={(value) => [value, "Orders"]}
                contentStyle={{ fontSize: 13, borderRadius: 8, borderColor: "#e5e7eb" }}
              />
              <Line
                type="monotone"
                dataKey="orders"
                stroke={LINE_COLOR}
                strokeWidth={2}
                dot={{ r: 3, fill: LINE_COLOR, strokeWidth: 0 }}
                activeDot={{ r: 5 }}
              />
            </LineChart>
          </ResponsiveContainer>
        )}
      </div>
    </DashboardSection>
  );
}
