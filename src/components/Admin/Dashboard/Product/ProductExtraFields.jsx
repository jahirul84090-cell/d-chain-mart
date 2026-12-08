"use client";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

/**
 * Optional product details shared by the add and edit forms:
 * cost price (staff only, used for profit reports) and the brand / barcode /
 * search-result fields used for SEO. `register` comes from react-hook-form.
 */
export default function ProductExtraFields({ register, watch }) {
  const metaTitle = watch?.("metaTitle") || "";
  const metaDescription = watch?.("metaDescription") || "";

  return (
    <section className="rounded-2xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900">
      <div className="border-b border-gray-100 dark:border-gray-800 px-5 py-4">
        <h2 className="text-sm font-medium text-gray-900 dark:text-gray-100">Cost, brand and search details</h2>
        <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">All optional. Customers never see the buying price.</p>
      </div>

      <div className="space-y-4 p-5">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="buyingPrice">Buying price (your cost)</Label>
            <Input
              id="buyingPrice"
              type="number"
              step="0.01"
              min="0"
              placeholder="0.00"
              className="tabular-nums"
              {...register("buyingPrice")}
            />
            <p className="text-xs text-gray-500 dark:text-gray-400">Used to calculate profit on orders and EMI sales</p>
          </div>
          <div className="space-y-2">
            <Label htmlFor="brand">Brand</Label>
            <Input id="brand" maxLength={80} placeholder="e.g. Samsung" {...register("brand")} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="sku">Model / SKU</Label>
            <Input id="sku" maxLength={64} placeholder="e.g. SM-A556E" {...register("sku")} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="gtin">Barcode (GTIN / EAN)</Label>
            <Input
              id="gtin"
              inputMode="numeric"
              maxLength={14}
              placeholder="8–14 digits from the box"
              className="tabular-nums"
              {...register("gtin")}
            />
          </div>
        </div>

        <div className="space-y-2">
          <Label htmlFor="metaTitle">Search result title</Label>
          <Input
            id="metaTitle"
            maxLength={70}
            placeholder="Leave empty to use “Product name Price in Bangladesh”"
            {...register("metaTitle")}
          />
          <p className="text-xs tabular-nums text-gray-500 dark:text-gray-400">{metaTitle.length}/70</p>
        </div>

        <div className="space-y-2">
          <Label htmlFor="metaDescription">Search result description</Label>
          <textarea
            id="metaDescription"
            rows={2}
            maxLength={170}
            placeholder="Leave empty to use the short description"
            className="w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-xs outline-none transition-[color,box-shadow] focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
            {...register("metaDescription")}
          />
          <p className="text-xs tabular-nums text-gray-500 dark:text-gray-400">{metaDescription.length}/170</p>
        </div>
      </div>
    </section>
  );
}
