"use client";

import { useState, useEffect, useMemo, useRef } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import Image from "next/image";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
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
  Check,
  Tag,
} from "lucide-react";
import { toast } from "react-toastify";
import { useCartWithSession } from "@/lib/cartStore";
import NewAddressForm from "./NewAddressForm";
import PaymentMethods from "./PaymentMethods";
import { CouponTag } from "./CouponTag";
import { resolveDeliveryFee } from "@/lib/delivery-fee";
import { formatBDT } from "@/lib/format";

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
  const { cartItems: allCartItems, cartId, initializeCart, hasLoaded: cartLoaded } = useCartWithSession();
  const [orderPlaced, setOrderPlaced] = useState(false);
  const [customerNote, setCustomerNote] = useState("");
  // Coupon the customer has successfully applied: { code, type, value, discount }.
  const [coupon, setCoupon] = useState(null);
  const [couponInput, setCouponInput] = useState("");
  const [couponError, setCouponError] = useState("");
  const [couponBusy, setCouponBusy] = useState(false);
  const router = useRouter();
  const searchParams = useSearchParams();

  // "Buy Now" sends ?buy=<cart line>: only that item is ordered and the rest
  // of the cart is left alone.
  const buyKey = searchParams.get("buy");
  const buyNowItems = useMemo(
    () => (buyKey ? allCartItems.filter((item) => item.id === buyKey) : []),
    [allCartItems, buyKey],
  );
  const isBuyNow = buyNowItems.length > 0;
  const cartItems = isBuyNow ? buyNowItems : allCartItems;

  // One key per checkout attempt, so a double click or a retry after a slow
  // connection can never create two orders. A new key is made after a
  // rejected attempt (e.g. price changed) because that request did not order.
  const idempotencyKey = useRef(null);
  const nextIdempotencyKey = () => {
    if (!idempotencyKey.current) {
      idempotencyKey.current =
        typeof crypto !== "undefined" && crypto.randomUUID
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
    }
    return idempotencyKey.current;
  };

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
          router.push("/auth/login?callbackUrl=%2Fcheckout");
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

  const getDeliveryFee = () =>
    resolveDeliveryFee(
      deliveryFees,
      addresses.find((a) => a.id === selectedAddressId),
    );

  const subtotal = useMemo(
    () => cartItems.reduce((sum, item) => sum + item.price * item.quantity, 0),
    [cartItems],
  );
  const currentDeliveryFee = useMemo(
    () => getDeliveryFee(),
    [selectedAddressId, addresses, deliveryFees],
  );
  // Never more than the goods: a coupon discounts the items, not delivery.
  const discount = useMemo(
    () => Math.min(coupon?.discount || 0, subtotal),
    [coupon, subtotal],
  );
  const totalAmount = useMemo(
    () => (subtotal - discount + currentDeliveryFee).toFixed(2),
    [subtotal, discount, currentDeliveryFee],
  );

  // Ask the server what a code is worth for this cart. Used both when the
  // customer applies one and when the cart changes underneath an applied one.
  const checkCoupon = async (code) => {
    const response = await fetch("/api/coupons/validate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        code,
        cartId,
        itemIds: cartItems.map((item) => item.dbItemId),
      }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || "Could not check that coupon");
    return data.coupon;
  };

  const handleApplyCoupon = async (event) => {
    event?.preventDefault();
    const code = couponInput.trim().toUpperCase();
    if (!code || couponBusy) return;
    if (!cartId || cartItems.length === 0) {
      setCouponError("Add something to your cart before applying a coupon.");
      return;
    }
    setCouponBusy(true);
    setCouponError("");
    try {
      const applied = await checkCoupon(code);
      setCoupon(applied);
      setCouponInput("");
      toast.success(`Coupon ${applied.code} applied`);
    } catch (error) {
      setCoupon(null);
      setCouponError(error.message);
    } finally {
      setCouponBusy(false);
    }
  };

  const handleRemoveCoupon = () => {
    setCoupon(null);
    setCouponError("");
    setCouponInput("");
  };

  // The cart can change after a coupon is applied (quantity edited, an item
  // removed, a price updated). Re-price the coupon against the new subtotal
  // and drop it if it no longer qualifies, so the summary is never wrong.
  const appliedCode = coupon?.code;
  useEffect(() => {
    if (!appliedCode || !cartId) return;
    // Placing the order empties the cart. That is not the customer's cart
    // changing under them, so it must not re-price or warn about the coupon
    // that was just successfully redeemed.
    if (orderPlaced || submitting || cartItems.length === 0) return;
    let cancelled = false;
    (async () => {
      try {
        const repriced = await checkCoupon(appliedCode);
        if (!cancelled) setCoupon(repriced);
      } catch (error) {
        if (cancelled) return;
        setCoupon(null);
        setCouponError(error.message);
        toast.info(`Coupon ${appliedCode} no longer applies to this cart`);
      }
    })();
    return () => {
      cancelled = true;
    };
    // Re-priced on subtotal, not on the coupon object this effect itself sets.
  }, [appliedCode, subtotal, cartId, orderPlaced, submitting, cartItems.length]);

  const handleManualOrder = async (methodId, transactionNumber) => {
    if (cartItems.length === 0) {
      toast.error("Your cart is empty");
      return;
    }
    if (!cartId || !selectedAddressId) {
      toast.error("Choose a shipping address to continue");
      return;
    }
    if (submitting) return;
    setSubmitting(true);
    try {
      const response = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cartId,
          shippingAddressId: selectedAddressId,
          paymentMethodId: methodId,
          itemIds: cartItems.map((item) => item.dbItemId),
          expectedTotal: Number(totalAmount),
          idempotencyKey: nextIdempotencyKey(),
          ...(coupon?.code && { couponCode: coupon.code }),
          ...(customerNote.trim() && { customerNote: customerNote.trim() }),
          ...(transactionNumber && { transactionNumber: transactionNumber.trim() }),
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        // The request was refused, so the next attempt is a new order.
        idempotencyKey.current = null;
        // The coupon was taken or expired between applying it and submitting.
        // Drop it so the summary shows the real total to confirm again.
        if (data.code === "COUPON_INVALID") {
          setCoupon(null);
          setCouponError(data.error || "That coupon is no longer valid.");
        }
        if (data.code === "PRICE_CHANGED" || response.status === 409) {
          // Prices or stock changed: reload the cart so the page shows them.
          await initializeCart();
        }
        throw new Error(data.error || "Failed to place order");
      }
      setOrderPlaced(true);
      toast.success("Order placed");
      router.push(`/orders/confirm/${data.order.id}`);
      // Reload the cart: the ordered lines are gone, anything else remains.
      initializeCart();
    } catch (error) {
      toast.error(error.message || "Could not place your order, please try again");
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

  const fmtTotal = formatBDT(totalAmount);

  // Progress follows what the customer has actually completed.
  const paymentReady =
    !!selectedMethod && (selectedMethod.isCashOnDelivery || transactionNumber.trim().length >= 4);
  const activeStep = !selectedAddressId ? 2 : !paymentReady ? 3 : 4;

  const renderPaymentButton = () => {
    if (!selectedMethod) {
      return (
        <Button className="h-11 w-full text-sm font-medium" disabled>
          Select a payment method
        </Button>
      );
    }

    if (selectedMethod.isCashOnDelivery) {
      return (
        <Button
          className="h-11 w-full gap-2 text-sm font-medium"
          onClick={() => handleManualOrder(selectedMethod.id, null)}
          disabled={submitting}
        >
          {submitting ? (
            <>
              <Loader2 className="size-4 animate-spin" /> Placing order
            </>
          ) : (
            <>
              <Truck className="size-4" /> <span className="tabular-nums">Place order · {fmtTotal}</span>
            </>
          )}
        </Button>
      );
    }

    // Every other method is paid manually (bKash, Nagad, bank transfer):
    // the customer sends money, then enters the transaction ID.
    return (
      <Button
        className="h-11 w-full gap-2 text-sm font-medium"
        onClick={() =>
          handleManualOrder(selectedMethod.id, transactionNumber)
        }
        disabled={submitting || transactionNumber.trim().length < 4}
      >
        {submitting ? (
          <>
            <Loader2 className="size-4 animate-spin" /> Processing
          </>
        ) : (
          <>
            <Lock className="size-4" /> <span className="tabular-nums">Confirm payment · {fmtTotal}</span>
          </>
        )}
      </Button>
    );
  };

  if (loading) {
    return (
      <div className="min-h-[calc(100vh_-_var(--header-h))] bg-background">
        {/* ── Progress Stepper (skeleton) ── */}
        <div className="border-b border-border bg-background">
          <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="flex items-center py-3.5">
              {STEPS.map((step, i) => {
                const Icon = step.icon;
                return (
                  <div key={step.id} className="flex items-center flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-shrink-0">
                      <div
                        className={[
                          "flex size-8 flex-shrink-0 items-center justify-center rounded-full border transition-colors",
                          i === 0 ? "border-foreground text-foreground" : "border-border text-muted-foreground",
                        ].join(" ")}
                      >
                        <Icon className="size-4" />
                      </div>
                      <span
                        className={[
                          "hidden text-xs sm:block",
                          i === 0 ? "font-medium text-foreground" : "text-muted-foreground",
                        ].join(" ")}
                      >
                        {step.label}
                      </span>
                    </div>
                    {i < STEPS.length - 1 && (
                      <div className="flex-1 mx-2 sm:mx-3">
                        <div className="h-px bg-border" />
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* ── Page Body (skeleton) ── */}
        <div className="mx-auto grid max-w-7xl animate-pulse grid-cols-1 gap-6 px-4 py-8 sm:px-6 lg:grid-cols-3 lg:px-8">
          <div className="space-y-6 lg:col-span-2">
            <div className="rounded-xl border border-border p-5">
              <div className="h-4 w-32 rounded bg-muted" />
              <div className="mt-5 space-y-3">
                <div className="h-14 rounded-md bg-muted" />
                <div className="h-14 rounded-md bg-muted" />
              </div>
            </div>
            <div className="rounded-xl border border-border p-5">
              <div className="h-4 w-28 rounded bg-muted" />
              <div className="mt-5 space-y-3">
                <div className="h-14 rounded-md bg-muted" />
                <div className="h-14 rounded-md bg-muted" />
                <div className="h-14 rounded-md bg-muted" />
              </div>
            </div>
          </div>
          <div className="rounded-xl border border-border p-5">
            <div className="h-4 w-24 rounded bg-muted" />
            <div className="mt-5 space-y-3">
              <div className="flex gap-3">
                <div className="size-14 flex-shrink-0 rounded-md bg-muted" />
                <div className="flex-1 space-y-2 py-1">
                  <div className="h-3 w-3/4 rounded bg-muted" />
                  <div className="h-3 w-1/3 rounded bg-muted" />
                </div>
              </div>
              <div className="h-px bg-border" />
              <div className="h-3 w-full rounded bg-muted" />
              <div className="h-3 w-5/6 rounded bg-muted" />
              <div className="h-9 rounded-md bg-muted" />
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (orderPlaced) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 bg-background">
        <Loader2 className="size-5 animate-spin text-muted-foreground" />
        <p className="text-sm text-muted-foreground">Order placed, opening your confirmation</p>
      </div>
    );
  }

  if (cartLoaded && cartItems.length === 0) {
    return (
      <section className="flex min-h-[60vh] flex-col items-center justify-center bg-background px-4 text-center">
        <div className="flex size-12 items-center justify-center rounded-full bg-muted">
          <ShoppingCart className="size-5 text-muted-foreground" aria-hidden="true" />
        </div>
        <p className="mt-4 text-base font-medium">Your cart is empty</p>
        <p className="mt-1 text-sm text-muted-foreground">
          Add something to your cart before checking out
        </p>
        <Button className="mt-6 h-11 px-6 text-[15px]" onClick={() => router.push("/allproducts")}>
          Browse products
        </Button>
      </section>
    );
  }

  return (
    <div className="bg-background">
      {/* ── Progress Stepper ── */}
      <div className="border-b border-border bg-background">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex items-center py-3.5">
            {STEPS.map((step, i) => {
              const Icon = step.icon;
              const isDone = activeStep > step.id;
              const isActive = activeStep === step.id;
              return (
                <div key={step.id} className="flex items-center flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-shrink-0">
                    <div
                      className={[
                        "flex size-8 flex-shrink-0 items-center justify-center rounded-full transition-colors",
                        isDone
                          ? "bg-foreground text-background"
                          : isActive
                            ? "border border-foreground text-foreground"
                            : "border border-border text-muted-foreground",
                      ].join(" ")}
                    >
                      {isDone ? (
                        <Check className="size-4" />
                      ) : (
                        <Icon className="size-4" />
                      )}
                    </div>
                    <span
                      className={[
                        "hidden text-xs sm:block",
                        isActive
                          ? "font-medium text-foreground"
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
                          "h-px transition-colors",
                          isDone ? "bg-foreground" : "bg-border",
                        ].join(" ")}
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* ── Page Body ── */}
      <div className="mx-auto grid max-w-7xl grid-cols-1 gap-6 px-4 py-8 sm:px-6 lg:grid-cols-3 lg:px-8">
        {/* ── Left: Steps ── */}
        <div className="lg:col-span-2 space-y-5">
          <h1 className="text-2xl font-medium tracking-[-0.01em]">Checkout</h1>

          {isBuyNow && allCartItems.length > cartItems.length && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border bg-muted px-4 py-3 text-sm">
              <span className="text-muted-foreground">
                You are buying this item only, the rest of your cart stays as it is
              </span>
              <Link href="/checkout" className="underline underline-offset-2 transition-colors hover:text-primary">
                Check out the whole cart
              </Link>
            </div>
          )}

          {/* ── Shipping Address Card ── */}
          <Card className="gap-0 overflow-hidden rounded-xl border-border py-0 shadow-none">
            <CardHeader className="border-b border-border px-5 py-4 [.border-b]:pb-4">
              <div className="flex items-center gap-3">
                <MapPin className="size-4 shrink-0 text-muted-foreground" />
                <p className="text-[15px] font-medium">Shipping address</p>
                {selectedAddressId && (
                  <span className="ml-auto flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground">
                    <Check className="size-3.5" />
                    Selected
                  </span>
                )}
              </div>
            </CardHeader>

            <CardContent className="space-y-3 px-5 py-5">
              {addresses.length ? (
                <div role="radiogroup" aria-label="Delivery address" className="space-y-2">
                  {addresses.map((addr) => {
                    const selected = addr.id === selectedAddressId;
                    return (
                      <label
                        key={addr.id}
                        className={`flex cursor-pointer items-start gap-3 rounded-md border p-4 transition-colors ${
                          selected
                            ? "border-foreground/30 bg-muted"
                            : "border-border hover:bg-muted/50"
                        }`}
                      >
                        <input
                          type="radio"
                          name="shipping-address"
                          value={addr.id}
                          checked={selected}
                          onChange={() => setSelectedAddressId(addr.id)}
                          className="mt-0.5 size-4 accent-primary"
                        />
                        <span className="min-w-0 text-sm">
                          {addr.recipientName && (
                            <span className="block font-medium text-foreground">{addr.recipientName}</span>
                          )}
                          <span className="block text-foreground">
                            {addr.street}
                            {addr.isDefault && (
                              <span className="ml-2 text-xs text-muted-foreground">Default</span>
                            )}
                          </span>
                          <span className="block text-muted-foreground">
                            {[addr.state, addr.city, addr.zipCode].filter(Boolean).join(", ")}
                          </span>
                          {addr.phoneNumber ? (
                            <span className="block tabular-nums text-muted-foreground">{addr.phoneNumber}</span>
                          ) : (
                            <a
                              href={`/profile/address/add?id=${addr.id}`}
                              className="block text-destructive underline underline-offset-2"
                            >
                              Add a phone number to use this address
                            </a>
                          )}
                        </span>
                      </label>
                    );
                  })}
                </div>
              ) : (
                <div className="flex flex-col items-center gap-1 rounded-md border border-dashed border-border py-8 text-center">
                  <MapPin className="size-5 text-muted-foreground" />
                  <p className="mt-2 text-sm font-medium">No saved addresses</p>
                  <p className="text-sm text-muted-foreground">
                    Add one below to continue
                  </p>
                </div>
              )}

              {selectedAddressId && (
                <p className="flex items-center gap-2 text-[13px] text-muted-foreground">
                  <Truck className="size-4 shrink-0" />
                  Estimated delivery in 2–5 business days
                </p>
              )}

              <Dialog open={isModalOpen} onOpenChange={setIsModalOpen}>
                <DialogTrigger asChild>
                  <Button
                    variant="outline"
                    className="h-10 w-full gap-2 rounded-md border-dashed text-sm font-medium transition-colors"
                  >
                    <Plus className="size-4" />
                    Add address
                  </Button>
                </DialogTrigger>
                <DialogContent className="sm:max-w-[430px]">
                  <DialogHeader>
                    <DialogTitle className="text-base font-medium">New address</DialogTitle>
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
          <Card className="gap-0 overflow-hidden rounded-xl border-border py-0 shadow-none">
            <CardHeader className="border-b border-border px-5 py-4 [.border-b]:pb-4">
              <div className="flex items-center gap-3">
                <CreditCard className="size-4 shrink-0 text-muted-foreground" />
                <p className="text-[15px] font-medium">Payment method</p>
                {selectedPaymentMethodId && (
                  <span className="ml-auto flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground">
                    <Check className="size-3.5" />
                    Selected
                  </span>
                )}
              </div>
            </CardHeader>
            <CardContent className="px-5 py-5">
              <PaymentMethods
                paymentMethods={paymentMethods}
                selectedPaymentMethodId={selectedPaymentMethodId}
                setSelectedPaymentMethodId={setSelectedPaymentMethodId}
                transactionNumbers={transactionNumbers}
                setTransactionNumbers={setTransactionNumbers}
              />
            </CardContent>
          </Card>

          {/* ── Order note ── */}
          <Card className="gap-0 overflow-hidden rounded-xl border-border py-0 shadow-none">
            <CardContent className="px-5 py-5">
              <label htmlFor="order-note" className="text-sm font-medium">
                Order note <span className="font-normal text-muted-foreground">(optional)</span>
              </label>
              <textarea
                id="order-note"
                rows={2}
                maxLength={500}
                value={customerNote}
                onChange={(e) => setCustomerNote(e.target.value)}
                placeholder="Anything the delivery person should know, like a landmark or a time to call"
                className="mt-2 w-full resize-y rounded-md border border-border bg-background px-3 py-2 text-sm placeholder:text-muted-foreground focus:border-ring focus:outline-none"
              />
            </CardContent>
          </Card>
        </div>

        {/* ── Right: Order Summary ── */}
        <div className="lg:col-span-1">
          <Card className="gap-0 overflow-hidden rounded-xl border-border py-0 shadow-none lg:sticky lg:top-[calc(var(--header-h)_+_4.5rem)]">
            <div className="flex items-center justify-between border-b border-border px-5 py-4">
              <p className="text-[15px] font-medium">Order summary</p>
              <span className="text-sm tabular-nums text-muted-foreground">
                {cartItems.length} {cartItems.length === 1 ? "item" : "items"}
              </span>
            </div>

            {/* Cart items */}
            <div className="max-h-64 divide-y divide-border overflow-y-auto">
              {cartItems.length ? (
                cartItems.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center gap-3 px-5 py-3.5"
                  >
                    <div className="relative flex-shrink-0">
                      <Image
                        src={item.image || "/placeholder.png"}
                        alt={item.name}
                        width={52}
                        height={52}
                        className="size-[52px] rounded-md border border-border bg-muted object-contain p-1"
                      />
                      <span className="absolute -right-1.5 -top-1.5 flex size-[18px] items-center justify-center rounded-full bg-foreground text-[10px] font-medium leading-none tabular-nums text-background">
                        {item.quantity}
                      </span>
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="truncate text-sm font-medium">
                        {item.name}
                      </p>
                      <div className="flex gap-1 mt-1 flex-wrap">
                        {item.selectedSize && (
                          <span className="text-xs text-muted-foreground">{item.selectedSize}</span>
                        )}
                        {item.selectedColor && (
                          <span className="text-xs text-muted-foreground">{item.selectedColor}</span>
                        )}
                      </div>
                    </div>
                    <p className="shrink-0 text-sm font-medium tabular-nums">
                      {formatBDT(item.price * item.quantity)}
                    </p>
                  </div>
                ))
              ) : (
                <div className="flex flex-col items-center justify-center py-10 gap-2">
                  <Package className="size-5 text-muted-foreground" />
                  <p className="text-sm text-muted-foreground">Your cart is empty</p>
                </div>
              )}
            </div>

            {/* Coupon */}
            {cartItems.length > 0 && (
              <div className="border-t border-border px-5 py-4">
                {coupon ? (
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-2">
                      <Tag className="size-4 shrink-0 text-muted-foreground" />
                      <CouponTag code={coupon.code} className="shrink-0" />
                      <span className="truncate text-xs tabular-nums text-muted-foreground">
                        {coupon.type === "PERCENT"
                          ? `${coupon.value}% off · −${formatBDT(discount)}`
                          : `−${formatBDT(discount)}`}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={handleRemoveCoupon}
                      className="shrink-0 text-xs text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
                    >
                      Remove
                    </button>
                  </div>
                ) : (
                  <form onSubmit={handleApplyCoupon} className="flex gap-2">
                    <input
                      type="text"
                      value={couponInput}
                      onChange={(e) => {
                        setCouponInput(e.target.value);
                        if (couponError) setCouponError("");
                      }}
                      placeholder="Coupon code"
                      autoComplete="off"
                      spellCheck={false}
                      maxLength={32}
                      aria-label="Coupon code"
                      aria-invalid={couponError ? true : undefined}
                      className="min-w-0 flex-1 rounded-md border border-border bg-background px-3 py-2 text-sm uppercase placeholder:normal-case placeholder:text-muted-foreground focus:border-ring focus:outline-none"
                    />
                    <Button
                      type="submit"
                      variant="outline"
                      disabled={!couponInput.trim() || couponBusy}
                      className="shrink-0"
                    >
                      {couponBusy ? <Loader2 className="size-4 animate-spin" /> : "Apply"}
                    </Button>
                  </form>
                )}
                {couponError && (
                  <p className="mt-2 text-xs text-destructive">{couponError}</p>
                )}
              </div>
            )}

            {/* Totals */}
            <div className="space-y-2 border-t border-border bg-muted/40 px-5 py-4">
              <div className="flex justify-between items-center text-sm">
                <span className="text-muted-foreground">Subtotal</span>
                <span className="font-medium tabular-nums">{formatBDT(subtotal)}</span>
              </div>
              {discount > 0 && (
                <div className="flex justify-between items-center text-sm">
                  <span className="flex min-w-0 items-center gap-2 text-muted-foreground">
                    <Tag className="size-4 shrink-0" />
                    <span className="shrink-0">Discount</span>
                    <CouponTag code={coupon?.code} className="min-w-0 truncate" />
                  </span>
                  <span className="font-medium tabular-nums">
                    −{formatBDT(discount)}
                  </span>
                </div>
              )}
              <div className="flex justify-between items-center text-sm">
                <span className="flex items-center gap-2 text-muted-foreground">
                  <Truck className="size-4" />
                  Delivery
                </span>
                <span className="font-medium tabular-nums">
                  {formatBDT(currentDeliveryFee)}
                </span>
              </div>
              <Separator className="!my-3" />
              <div className="flex justify-between items-center">
                <span className="text-sm font-medium">Total</span>
                <span className="text-xl font-medium tabular-nums">
                  {formatBDT(totalAmount)}
                </span>
              </div>
            </div>

            {/* CTA */}
            <div className="space-y-3 border-t border-border px-5 py-4">
              {renderPaymentButton()}
              <p className="flex items-center justify-center gap-2 text-xs text-muted-foreground">
                <ShieldCheck className="size-4 shrink-0" />
                Pay on delivery or by mobile banking
              </p>
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
