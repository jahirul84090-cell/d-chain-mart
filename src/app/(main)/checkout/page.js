// app/(main)/checkout/page.js

import { Suspense } from "react";
import OrderNowPage from "@/components/order/OrderNow";

export const metadata = {
  title: "Checkout",
  description: "Review your order, choose a delivery address and payment method, and place your order.",
  robots: { index: false, follow: false },
};

export default function CheckoutPage() {
  // OrderNowPage reads the URL (?buy=...), which needs a Suspense boundary.
  return (
    <Suspense fallback={<div className="min-h-[60vh] bg-background" aria-busy="true" />}>
      <OrderNowPage />
    </Suspense>
  );
}
