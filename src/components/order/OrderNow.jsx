"use client";

import { useState, useEffect, useMemo } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Loader2,
  MapPin,
  ShoppingCart,
  CreditCard,
  CheckCircle2,
  Lock,
  Plus,
  Truck,
  Package,
  ShieldCheck,
  AlertCircle,
} from "lucide-react";
import { toast } from "react-toastify";
import useCartStore from "@/lib/cartStore";
import { formatBdt } from "@/lib/format";
import { Skeleton } from "@/components/ui/skeleton";
import NewAddressForm from "./NewAddressForm";
import PaymentMethods from "./PaymentMethods";

// Must match DEFAULT_DELIVERY_FEE in POST /api/admin/orders — the server
// recalculates the fee and is what actually gets charged.
const DEFAULT_DELIVERY_FEE = 150;

// Must match MIN_PAYMENT_REFERENCE in POST /api/admin/orders — the server
// rejects anything shorter, so the button must not offer to submit it.
const MIN_PAYMENT_REFERENCE = 6;

const STEPS = [
  { id: 1, label: "Cart", icon: ShoppingCart },
  { id: 2, label: "Address", icon: MapPin },
  { id: 3, label: "Payment", icon: CreditCard },
  { id: 4, label: "Confirm", icon: CheckCircle2 },
];

export default function OrderNowPage() {
  const [addresses, setAddresses] = useState([]);
  const [selectedAddressId, setSelectedAddressId] = useState("");
  const [paymentMethods, setPaymentMethods] = useState([]);
  const [selectedPaymentMethodId, setSelectedPaymentMethodId] = useState("");
  const [transactionNumbers, setTransactionNumbers] = useState({});
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [deliveryFees, setDeliveryFees] = useState([]);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [checkoutError, setCheckoutError] = useState(null);
  const { cartItems, cartId, clearCart, initialized: cartInitialized } =
    useCartStore();
  const router = useRouter();

  const handleAddressSave = (newAddress) => {
    setAddresses([...addresses, newAddress]);
    setSelectedAddressId(newAddress.id);
    setIsModalOpen(false);
  };

  useEffect(() => {
    let isMounted = true;
    async function fetchData() {
      setLoading(true);
      try {
        const [addressResponse, paymentResponse, deliveryFeeResponse] =
          await Promise.all([
            fetch("/api/profile/address"),
            fetch("/api/admin/payment-methods"),
            fetch("/api/admin/delivery-fees"),
          ]);
        if (!isMounted) return;
        if (!addressResponse.ok || addressResponse.status === 401) {
          // `/login` does not exist — the sign-in page is /auth/login.
          router.push("/auth/login");
          toast.error("Please log in to place an order");
          return;
        }
        if (!paymentResponse.ok)
          throw new Error("Failed to fetch payment methods");
        if (!deliveryFeeResponse.ok)
          throw new Error("Failed to fetch delivery fees");

        const { addresses } = await addressResponse.json();
        const { paymentMethods } = await paymentResponse.json();
        const { deliveryFees } = await deliveryFeeResponse.json();

        if (isMounted) {
          setAddresses(addresses || []);
          if (addresses?.length) {
            const defaultAddress = addresses.find((a) => a.isDefault);
            setSelectedAddressId(defaultAddress?.id || addresses[0].id);
          }
          setPaymentMethods(paymentMethods || []);
          setDeliveryFees(deliveryFees || []);
        }
      } catch (error) {
        if (isMounted) toast.error("Failed to load data: " + error.message);
      } finally {
        if (isMounted) setLoading(false);
      }
    }
    fetchData();
    return () => {
      isMounted = false;
    };
  }, [router]);

  const getDeliveryFee = () => {
    const addr = addresses.find((a) => a.id === selectedAddressId);
    if (!addr) return 0;

    // Mirrors the server rule: a city-specific rate beats the country-wide
    // fallback. Taking the first `.find()` match let the newest row win
    // instead, so checkout could display a fee the server never charged.
    const candidates = deliveryFees.filter(
      (f) =>
        f.country?.toLowerCase() === addr.country?.toLowerCase() &&
        (!f.city || f.city.toLowerCase() === addr.city?.toLowerCase()),
    );
    const matched = candidates.find((f) => f.city) ?? candidates[0];

    return matched ? matched.amount : DEFAULT_DELIVERY_FEE;
  };

  const subtotal = useMemo(
    () => cartItems.reduce((sum, item) => sum + item.price * item.quantity, 0),
    [cartItems],
  );
  const currentDeliveryFee = useMemo(
    () => getDeliveryFee(),
    [selectedAddressId, addresses, deliveryFees],
  );
  const totalAmount = useMemo(
    () => (subtotal + currentDeliveryFee).toFixed(2),
    [subtotal, currentDeliveryFee],
  );

  const handleManualOrder = async (methodId, transactionNumber) => {
    if (!cartId || !selectedAddressId) {
      toast.error("Please ensure your cart and shipping address are selected.");
      return;
    }

    setSubmitting(true);
    setCheckoutError(null);

    try {
      const response = await fetch("/api/admin/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cartId,
          shippingAddressId: selectedAddressId,
          paymentMethodId: methodId,
          // The figure the customer is looking at. The server refuses the
          // order if a price moved underneath them rather than quietly
          // charging the new amount.
          expectedTotal: Number(totalAmount),
          ...(transactionNumber && { transactionNumber }),
        }),
      });

      const payload = await response.json().catch(() => ({}));

      if (!response.ok) {
        // Each failure has a different remedy, so each gets its own message
        // and its own recovery. Previously they all became the same toast.
        switch (payload.code) {
          case "TOTAL_MISMATCH":
            setCheckoutError({
              title: "The total changed",
              message: `This order now comes to ${formatBdt(
                payload.actualTotal,
              )} instead of ${formatBdt(
                payload.expectedTotal ?? totalAmount,
              )}. Refresh to see the updated basket, then confirm again.`,
              action: { label: "Refresh totals", onClick: () => router.refresh() },
            });
            break;

          case "INSUFFICIENT_STOCK":
            setCheckoutError({
              title: "Out of stock",
              message: `${
                payload.productName || "An item"
              } no longer has enough stock for your order. Adjust the quantity in your cart to continue.`,
              action: { label: "Back to cart", onClick: () => router.push("/cart") },
            });
            break;

          case "DUPLICATE_SUBMISSION":
            setCheckoutError({
              title: "Already ordered",
              message:
                "This basket has already been placed as an order. Check your orders before trying again.",
              action: { label: "View my orders", onClick: () => router.push("/orders") },
            });
            clearCart();
            break;

          case "DUPLICATE_REFERENCE":
          case "INVALID_REFERENCE":
            setCheckoutError({
              title: "Check your payment reference",
              message: payload.error,
            });
            break;

          case "EMPTY_CART":
            setCheckoutError({
              title: "Your cart is empty",
              message: "Add something to your cart before checking out.",
              action: { label: "Browse products", onClick: () => router.push("/allproducts") },
            });
            clearCart();
            break;

          default:
            setCheckoutError({
              title: "We could not place your order",
              message:
                payload.error ||
                "Something went wrong on our side. Your card has not been charged and your cart is intact.",
            });
        }
        return;
      }

      clearCart();
      toast.success("Order placed successfully!");
      router.push(`/orders/confirm/${payload.order.id}`);
    } catch (error) {
      // Network-level failure: the order may or may not have been created, so
      // do not tell the customer it definitely failed.
      setCheckoutError({
        title: "Connection lost",
        message:
          "We could not reach the server. Check your orders before retrying, in case the order went through.",
        action: { label: "View my orders", onClick: () => router.push("/orders") },
      });
      console.error("Checkout request failed:", error);
    } finally {
      setSubmitting(false);
    }
  };

  const selectedMethod = useMemo(
    () => paymentMethods.find((m) => m.id === selectedPaymentMethodId),
    [selectedPaymentMethodId, paymentMethods],
  );

  const transactionNumber = useMemo(
    () =>
      selectedMethod?.id ? (transactionNumbers[selectedMethod.id] ?? "") : "",
    [selectedMethod, transactionNumbers],
  );

  // A cash-on-delivery method needs no reference; everything else does, and
  // the server enforces the same minimum length.
  const needsReference = Boolean(
    selectedMethod && !selectedMethod.isCashOnDelivery,
  );
  const hasValidReference =
    !needsReference || transactionNumber.trim().length >= MIN_PAYMENT_REFERENCE;

  const hasItems = cartItems.length > 0 && Boolean(cartId);
  const hasAddress = Boolean(selectedAddressId);

  // The stepper used to be pinned to `activeStep = 3`, so it never moved and
  // step 4 was unreachable. It now tracks what the customer has actually done.
  const activeStep = useMemo(() => {
    if (!hasItems) return 1;
    if (!hasAddress) return 2;
    if (!selectedMethod || !hasValidReference) return 3;
    return 4;
  }, [hasItems, hasAddress, selectedMethod, hasValidReference]);

  const fmtTotal = formatBdt(totalAmount);

  const renderPaymentButton = () => {
    // Every reason the order cannot be placed is surfaced on the button
    // itself. These used to be enabled and only failed after the click.
    const blocker = !hasItems
      ? "Your cart is empty"
      : !hasAddress
        ? "Add a shipping address"
        : !selectedMethod
          ? "Select a payment method"
          : null;

    if (blocker) {
      return (
        <Button className="w-full h-12 active:scale-[0.98] text-sm font-semibold rounded-xl gap-2 transition-all duration-200 shadow-sm hover:shadow-md" disabled>
          {blocker}
        </Button>
      );
    }

    if (selectedMethod.isCashOnDelivery) {
      return (
        <Button
          className="w-full h-12 active:scale-[0.98] text-sm font-semibold rounded-xl gap-2 transition-all duration-200 shadow-sm hover:shadow-md"
          onClick={() => handleManualOrder(selectedMethod.id, null)}
          disabled={submitting}
        >
          {submitting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" /> Placing Order…
            </>
          ) : (
            <>
              <Truck className="h-4 w-4" /> Place Order · {fmtTotal}
            </>
          )}
        </Button>
      );
    }

    if (selectedMethod.accountNumber) {
      return (
        <Button
          className="w-full h-12 active:scale-[0.98] text-sm font-semibold rounded-xl gap-2 transition-all duration-200 shadow-sm hover:shadow-md"
          onClick={() =>
            handleManualOrder(selectedMethod.id, transactionNumber.trim())
          }
          disabled={submitting || !hasValidReference}
        >
          {submitting ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" /> Processing…
            </>
          ) : !hasValidReference ? (
            <>Enter your {selectedMethod.name} reference</>
          ) : (
            <>
              <Lock className="h-4 w-4" /> Confirm Payment · {fmtTotal}
            </>
          )}
        </Button>
      );
    }

    // A method that is neither cash-on-delivery nor has an account number to
    // pay into has no working flow. This branch used to call
    // `handleLivePayment`, which is defined nowhere — clicking it threw a
    // ReferenceError and nothing happened. Fail visibly instead.
    return (
      <div className="space-y-2">
        <Button className="w-full h-12 active:scale-[0.98] text-sm font-semibold rounded-xl gap-2 transition-all duration-200 shadow-sm hover:shadow-md" disabled>
          <AlertCircle className="h-4 w-4" /> {selectedMethod.name} unavailable
        </Button>
        <p className="text-[11px] text-center text-muted-foreground">
          Online payment for {selectedMethod.name} is not set up yet. Please
          choose another method.
        </p>
      </div>
    );
  };

  // The cart loads from the header, independently of this page's own fetches.
  // Without waiting for it, checkout flashes the empty-cart state whenever the
  // address/payment requests happen to resolve first.
  if (loading || !cartInitialized) {
    // Mirrors the real two-column layout so the page does not reflow when the
    // data lands. A centred spinner said nothing about what was coming and
    // shifted everything on arrival.
    return (
      <div className="min-h-screen bg-muted">
        <div className="border-b border-border bg-card">
          <div className="mx-auto max-w-5xl px-4 py-4 sm:px-6">
            <Skeleton className="h-8 w-full max-w-md" />
          </div>
        </div>
        <div className="mx-auto grid max-w-5xl grid-cols-1 items-start gap-6 px-4 py-8 sm:px-6 lg:grid-cols-3">
          <div className="space-y-5 lg:col-span-2">
            <Skeleton className="h-8 w-40" />
            <Skeleton className="h-36 w-full rounded-2xl" />
            <Skeleton className="h-72 w-full rounded-2xl" />
          </div>
          <Skeleton className="h-96 w-full rounded-2xl lg:col-span-1" />
        </div>
        <span className="sr-only" role="status">
          Preparing your checkout…
        </span>
      </div>
    );
  }

  // Nothing to check out. Rendering the full flow with an empty summary and a
  // dead button left the customer with no way forward.
  if (!hasItems) {
    return (
      <div className="flex min-h-[70vh] items-center justify-center bg-muted px-4">
        <Card className="w-full max-w-md rounded-2xl border border-border p-8 text-center">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-muted">
            <ShoppingCart className="h-6 w-6 text-muted-foreground" />
          </div>
          <h1 className="text-lg font-bold tracking-tight">
            Your cart is empty
          </h1>
          <p className="mt-1.5 text-sm text-muted-foreground">
            Add something to your cart and it will show up here, ready to order.
          </p>
          <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:justify-center">
            <Button asChild className="rounded-xl">
              <Link href="/allproducts">Browse products</Link>
            </Button>
            <Button asChild variant="outline" className="rounded-xl">
              <Link href="/orders">View my orders</Link>
            </Button>
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-muted">
      {/* ── Progress Stepper ── */}
      {/* Was `top-0`, the same offset as the sticky site header — and a lower
          z-index — so the progress stepper slid underneath it and vanished on
          scroll, on both breakpoints. */}
      <div className="bg-card border-b border-border sticky top-[var(--site-header-mobile)] md:top-[var(--site-header-desktop)] z-20 shadow-sm">
        <div className="max-w-5xl mx-auto px-4 sm:px-6">
          <nav
            aria-label="Checkout progress"
            className="flex items-center py-3.5"
          >
            {STEPS.map((step, i) => {
              const Icon = step.icon;
              const isDone = activeStep > step.id;
              const isActive = activeStep === step.id;
              return (
                <div
                  key={step.id}
                  className="flex items-center flex-1 min-w-0"
                  aria-current={isActive ? "step" : undefined}
                >
                  <div className="flex items-center gap-2 flex-shrink-0">
                    <div
                      className={[
                        "w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 transition-all duration-300",
                        isDone
                          ? "bg-primary text-primary-foreground"
                          : isActive
                            ? "border-2 border-primary text-primary bg-card shadow-sm"
                            : "bg-muted border border-border text-muted-foreground",
                      ].join(" ")}
                    >
                      {isDone ? (
                        <CheckCircle2 className="w-4 h-4" />
                      ) : (
                        <Icon className="w-4 h-4" />
                      )}
                    </div>
                    <span
                      title={`${step.label}${
                        isDone ? " — complete" : isActive ? " — current step" : ""
                      }`}
                      className={[
                        "text-xs font-semibold tracking-wide hidden sm:block",
                        isActive
                          ? "text-foreground"
                          : isDone
                            ? "text-muted-foreground"
                            : "text-muted-foreground",
                      ].join(" ")}
                    >
                      {step.label}
                    </span>
                  </div>
                  {i < STEPS.length - 1 && (
                    <div className="flex-1 mx-2 sm:mx-3">
                      <div
                        className={[
                          "h-px transition-colors duration-300",
                          isDone ? "bg-primary" : "bg-muted",
                        ].join(" ")}
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </nav>
        </div>
      </div>

      {/* ── Page Body ── */}
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        {/* ── Left: Steps ── */}
        <div className="lg:col-span-2 space-y-5">
          <h1 className="text-2xl font-bold text-foreground tracking-tight">
            Checkout
          </h1>

          {/* ── Shipping Address Card ── */}
          <Card className="rounded-2xl border border-border shadow-sm overflow-hidden">
            <CardHeader className="px-6 py-4 border-b border-border bg-card">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-muted flex items-center justify-center flex-shrink-0">
                  <MapPin className="w-4 h-4 text-foreground" />
                </div>
                <div className="min-w-0">
                  <p className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground leading-none mb-0.5">
                    Step 2
                  </p>
                  <p className="text-sm font-semibold text-foreground leading-tight">
                    Shipping Address
                  </p>
                </div>
                {selectedAddressId && (
                  <Badge className="ml-auto shrink-0 bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-50 text-[11px] font-semibold">
                    ✓ Selected
                  </Badge>
                )}
              </div>
            </CardHeader>

            <CardContent className="px-6 py-5 space-y-3">
              {addresses.length ? (
                <Select
                  value={selectedAddressId}
                  onValueChange={setSelectedAddressId}
                >
                  <SelectTrigger className="h-11 rounded-xl border-border text-sm text-foreground focus:ring-2 focus:ring-ring focus:ring-offset-0 focus:border-transparent transition-all">
                    <SelectValue placeholder="Select a shipping address" />
                  </SelectTrigger>
                  <SelectContent className="rounded-xl border-border shadow-lg">
                    {addresses.map((addr) => (
                      <SelectItem
                        key={addr.id}
                        value={addr.id}
                        className="rounded-lg py-2.5 text-sm cursor-pointer"
                      >
                        <span className="flex items-center gap-2">
                          <MapPin className="w-3.5 h-3.5 text-muted-foreground flex-shrink-0" />
                          <span className="truncate">
                            {addr.street}, {addr.city}, {addr.country}
                            {addr.isDefault && (
                              <span className="ml-1.5 text-[11px] font-medium text-blue-600">
                                Default
                              </span>
                            )}
                          </span>
                        </span>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
                <div className="flex flex-col items-center gap-2 py-7 rounded-xl border border-dashed border-border bg-muted text-center">
                  <MapPin className="w-7 h-7 text-muted-foreground" />
                  <p className="text-sm font-medium text-muted-foreground">
                    No saved addresses
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Add an address below to continue
                  </p>
                </div>
              )}

              {selectedAddressId && (
                <div className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200">
                  <Truck className="w-4 h-4 text-emerald-600 flex-shrink-0" />
                  <p className="text-xs font-medium text-emerald-700">
                    Estimated delivery in 2–5 business days
                  </p>
                </div>
              )}

              <Dialog open={isModalOpen} onOpenChange={setIsModalOpen}>
                <DialogTrigger asChild>
                  <Button
                    variant="outline"
                    className="w-full h-10 rounded-xl border-dashed border-border text-sm font-medium text-muted-foreground hover:text-foreground hover:border-primary hover:bg-muted gap-2 transition-all duration-200"
                  >
                    <Plus className="w-4 h-4" />
                    Add New Address
                  </Button>
                </DialogTrigger>
                <DialogContent className="sm:max-w-[430px] rounded-2xl">
                  <DialogHeader>
                    <DialogTitle className="text-base font-bold text-foreground">
                      New Shipping Address
                    </DialogTitle>
                  </DialogHeader>
                  <NewAddressForm
                    onSave={handleAddressSave}
                    onCancel={() => setIsModalOpen(false)}
                  />
                </DialogContent>
              </Dialog>
            </CardContent>
          </Card>

          {/* ── Payment Card ── */}
          <Card className="rounded-2xl border border-border shadow-sm overflow-hidden">
            <CardHeader className="px-6 py-4 border-b border-border bg-card">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-muted flex items-center justify-center flex-shrink-0">
                  <CreditCard className="w-4 h-4 text-foreground" />
                </div>
                <div className="min-w-0">
                  <p className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground leading-none mb-0.5">
                    Step 3
                  </p>
                  <p className="text-sm font-semibold text-foreground leading-tight">
                    Payment Method
                  </p>
                </div>
                {selectedPaymentMethodId && (
                  <Badge className="ml-auto shrink-0 bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-50 text-[11px] font-semibold">
                    ✓ Selected
                  </Badge>
                )}
              </div>
            </CardHeader>
            <CardContent className="px-6 py-5">
              <PaymentMethods
                paymentMethods={paymentMethods}
                selectedPaymentMethodId={selectedPaymentMethodId}
                setSelectedPaymentMethodId={setSelectedPaymentMethodId}
                transactionNumbers={transactionNumbers}
                setTransactionNumbers={setTransactionNumbers}
              />
            </CardContent>
          </Card>
        </div>

        {/* ── Right: Order Summary ── */}
        <div className="lg:col-span-1">
          <Card className="rounded-2xl border border-border shadow-md overflow-hidden lg:sticky lg:top-24">
            {/* Dark header */}
            <div className="bg-primary px-5 py-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShoppingCart className="w-4 h-4 text-muted-foreground" />
                <span className="text-sm font-bold text-primary-foreground tracking-wide">
                  Order Summary
                </span>
              </div>
              <Badge className="bg-primary-foreground/15 text-primary-foreground text-[11px] font-semibold hover:bg-primary-foreground/15 border-0">
                {cartItems.length} {cartItems.length === 1 ? "item" : "items"}
              </Badge>
            </div>

            {/* Cart items */}
            <div className="max-h-64 overflow-y-auto divide-y divide-border bg-card">
              {cartItems.length ? (
                cartItems.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center gap-3 px-5 py-3.5"
                  >
                    <div className="relative flex-shrink-0">
                      <Image
                        src={item.image || "/placeholder.jpg"}
                        alt={item.name}
                        width={52}
                        height={52}
                        className="rounded-xl object-cover border border-border bg-muted w-[52px] h-[52px]"
                      />
                      <span className="absolute -top-1.5 -right-1.5 w-[18px] h-[18px] bg-primary text-primary-foreground text-[9px] font-bold rounded-full flex items-center justify-center leading-none">
                        {item.quantity}
                      </span>
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-foreground truncate">
                        {item.name}
                      </p>
                      <div className="flex gap-1 mt-1 flex-wrap">
                        {item.selectedSize && (
                          <span className="text-[10px] font-semibold text-muted-foreground bg-muted px-1.5 py-0.5 rounded-md uppercase tracking-wide">
                            {item.selectedSize}
                          </span>
                        )}
                        {item.selectedColor && (
                          <span className="text-[10px] font-semibold text-muted-foreground bg-muted px-1.5 py-0.5 rounded-md uppercase tracking-wide">
                            {item.selectedColor}
                          </span>
                        )}
                      </div>
                    </div>
                    <p className="text-sm font-bold text-foreground flex-shrink-0">
                      {formatBdt(item.price * item.quantity)}
                    </p>
                  </div>
                ))
              ) : (
                <div className="flex flex-col items-center justify-center py-10 gap-2">
                  <Package className="w-8 h-8 text-muted-foreground" />
                  <p className="text-sm text-muted-foreground font-medium">
                    Your cart is empty
                  </p>
                </div>
              )}
            </div>

            {/* Totals */}
            <div className="px-5 py-4 bg-muted border-t border-border space-y-2">
              <div className="flex justify-between items-center text-sm">
                <span className="text-muted-foreground font-medium">Subtotal</span>
                <span className="font-semibold text-foreground">
                  {formatBdt(subtotal)}
                </span>
              </div>
              <div className="flex justify-between items-center text-sm">
                <span className="text-muted-foreground font-medium flex items-center gap-1.5">
                  <Truck className="w-3.5 h-3.5" />
                  Delivery Fee
                </span>
                <span className="font-semibold text-foreground">
                  {formatBdt(currentDeliveryFee)}
                </span>
              </div>
              <Separator className="!my-2.5 bg-muted" />
              <div className="flex justify-between items-center">
                <span className="text-sm font-bold text-foreground">Total</span>
                <span className="text-lg font-extrabold text-foreground">
                  {fmtTotal}
                </span>
              </div>
            </div>

            {/* CTA */}
            <div className="px-5 py-4 bg-card border-t border-border space-y-2.5">
              {/* Announced to screen readers, and placed directly above the
                  button so the reason and the retry sit together. */}
              <div role="alert" aria-live="assertive">
                {checkoutError && (
                  <div className="rounded-xl border border-destructive/40 bg-destructive/5 px-3.5 py-3 space-y-2">
                    <div className="flex items-start gap-2">
                      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
                      <div className="min-w-0 space-y-0.5">
                        <p className="text-xs font-bold text-destructive">
                          {checkoutError.title}
                        </p>
                        <p className="text-[11px] leading-relaxed text-muted-foreground">
                          {checkoutError.message}
                        </p>
                      </div>
                    </div>
                    {checkoutError.action && (
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-8 w-full rounded-lg text-xs"
                        onClick={checkoutError.action.onClick}
                      >
                        {checkoutError.action.label}
                      </Button>
                    )}
                  </div>
                )}
              </div>

              {renderPaymentButton()}
              <div className="flex items-center justify-center gap-1.5 text-[11px] text-muted-foreground font-medium">
                <ShieldCheck className="w-3.5 h-3.5" />
                Secured with 256-bit SSL encryption
              </div>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
