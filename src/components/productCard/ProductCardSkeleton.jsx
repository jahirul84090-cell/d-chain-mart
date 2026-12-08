// Loading placeholder with the same proportions as the product card, so the
// page does not jump when the real cards arrive.
export function ProductCardSkeleton({ className = "" }) {
  return (
    <div
      aria-hidden="true"
      className={`flex animate-pulse flex-col overflow-hidden rounded-xl border border-border bg-card ${className}`}
    >
      <div className="aspect-square w-full bg-muted" />
      <div className="space-y-2 p-4">
        <div className="h-4 w-11/12 rounded bg-muted" />
        <div className="h-4 w-2/3 rounded bg-muted" />
        <div className="h-5 w-1/3 rounded bg-muted" />
        <div className="h-10 w-full rounded-md bg-muted" />
      </div>
    </div>
  );
}

// The grid every product listing uses.
export const PRODUCT_GRID =
  "grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5";

export function ProductGridSkeleton({ count = 5, title = true }) {
  return (
    <div className="container mx-auto py-8" role="status">
      <span className="sr-only">Loading products…</span>
      {title && <div className="mb-5 h-7 w-44 animate-pulse rounded bg-muted" />}
      <div className={PRODUCT_GRID}>
        {Array.from({ length: count }).map((_, i) => (
          <ProductCardSkeleton
            key={i}
            // Keep one full row on every screen size.
            className={i >= 4 ? "hidden xl:flex" : i >= 3 ? "hidden lg:flex" : i >= 2 ? "hidden md:flex" : ""}
          />
        ))}
      </div>
    </div>
  );
}
