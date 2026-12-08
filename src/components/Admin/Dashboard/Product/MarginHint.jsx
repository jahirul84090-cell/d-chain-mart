"use client";

import { AlertTriangle, TrendingUp } from "lucide-react";
import { formatBdt } from "@/lib/format";

/**
 * Live margin readout for the product forms.
 *
 * Capturing a cost price is only useful if the person typing it can see what it
 * implies, and selling below cost is the kind of mistake that is obvious the
 * moment it is shown and invisible otherwise. Purely presentational — the real
 * figures are recomputed server-side per order at checkout.
 */
export default function MarginHint({ price, buyingPrice }) {
  const sellingPrice = Number(price);
  const cost = Number(buyingPrice);

  // Nothing to say until both fields hold a usable number.
  if (
    price === "" ||
    buyingPrice === "" ||
    price === undefined ||
    buyingPrice === undefined ||
    price === null ||
    buyingPrice === null ||
    !Number.isFinite(sellingPrice) ||
    !Number.isFinite(cost)
  ) {
    return (
      <p className="mt-1.5 text-xs text-muted-foreground">
        Enter the cost to see the margin on this product.
      </p>
    );
  }

  const profit = sellingPrice - cost;

  // Margin against the selling price (not a markup on cost) — the figure a
  // retail P&L is read in.
  const marginPct = sellingPrice > 0 ? (profit / sellingPrice) * 100 : 0;

  const isLoss = profit < 0;
  const isThin = !isLoss && marginPct < 10;

  const tone = isLoss
    ? "text-red-600 dark:text-red-400"
    : isThin
      ? "text-amber-600 dark:text-amber-400"
      : "text-emerald-600 dark:text-emerald-400";

  const Icon = isLoss || isThin ? AlertTriangle : TrendingUp;

  return (
    <p className={`mt-1.5 flex flex-wrap items-center gap-1.5 text-xs font-medium ${tone}`}>
      <Icon className="h-3 w-3 shrink-0" />
      {isLoss ? (
        <span>
          Selling at a loss of {formatBdt(Math.abs(profit))} per unit
        </span>
      ) : (
        <span>
          Margin {formatBdt(profit)} per unit ({marginPct.toFixed(1)}%)
          {isThin ? " — thin" : ""}
        </span>
      )}
    </p>
  );
}
