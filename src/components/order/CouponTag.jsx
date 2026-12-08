// How a coupon code looks everywhere an order is shown: the checkout summary,
// the order list, the confirmation page and the admin order view. A small
// keycap in mono, so a code reads as something the customer typed in rather
// than as another label. The invoice PDF and the order emails print the same
// shape in plain HTML.
export function CouponTag({ code, className = "" }) {
  if (!code) return null;
  return (
    <span
      className={`inline-flex items-center rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[11px] leading-4 text-muted-foreground ${className}`}
    >
      {code}
    </span>
  );
}

export default CouponTag;
