"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Combobox } from "@/components/ui/combobox";
import {
  AlertTriangle,
  CreditCard,
  Loader2,
  MapPin,
  PlusCircle,
  ReceiptText,
  RefreshCw,
  Save,
  ShoppingCart,
  Trash2,
  Truck,
  Users,
} from "lucide-react";
import { toast } from "react-toastify";
import { formatBdt } from "@/lib/format";
import { useUnsavedChanges } from "@/lib/useUnsavedChanges";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// The catalogue is pulled in pages because /api/admin/product defaults to a
// page size of 20. The picker used to fetch it with no parameters at all, so
// only the 20 most recent products could ever be invoiced.
const PRODUCT_FETCH_PAGE_SIZE = 200;
const PRODUCT_FETCH_PAGE_CAP = 10;

function newLineItem() {
  return {
    // Date.now() collides when two lines are added inside the same millisecond,
    // which yields duplicate React keys.
    id:
      typeof crypto !== "undefined" && crypto.randomUUID
        ? crypto.randomUUID()
        : `line-${Math.random().toString(36).slice(2)}`,
    productId: "",
    quantity: 1,
    price: "",
  };
}

function FieldError({ children }) {
  if (!children) return null;
  return (
    <p className="flex items-center gap-1 text-xs font-medium text-red-600 dark:text-red-400">
      <AlertTriangle className="h-3 w-3 shrink-0" />
      {children}
    </p>
  );
}

function SectionCard({ icon: Icon, title, children, className = "" }) {
  return (
    <Card className={`border-border bg-card shadow-sm ${className}`}>
      <CardHeader className="border-b border-border pb-4">
        <CardTitle className="flex items-center text-base font-bold text-foreground">
          <Icon className="mr-2 h-5 w-5 text-indigo-600 dark:text-indigo-400" />
          {title}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4 pt-5">{children}</CardContent>
    </Card>
  );
}

export default function ManualInvoiceCreatorPage() {
  const router = useRouter();

  const [customerEmail, setCustomerEmail] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [shippingStreet, setShippingStreet] = useState("");
  const [shippingCity, setShippingCity] = useState("");
  const [shippingState, setShippingState] = useState("");
  const [shippingZipCode, setShippingZipCode] = useState("");
  const [shippingCountry, setShippingCountry] = useState("");
  const [shippingPhoneNumber, setShippingPhoneNumber] = useState("");

  const [lineItems, setLineItems] = useState([newLineItem()]);
  const [deliveryFee, setDeliveryFee] = useState("0");
  const [paymentMethodName, setPaymentMethodName] = useState("");

  const [products, setProducts] = useState([]);
  const [paymentMethods, setPaymentMethods] = useState([]);
  const [isLoadingProducts, setIsLoadingProducts] = useState(true);
  const [isLoadingPaymentMethods, setIsLoadingPaymentMethods] = useState(true);
  const [productsError, setProductsError] = useState(null);
  const [paymentMethodsError, setPaymentMethodsError] = useState(null);
  const [catalogueTruncated, setCatalogueTruncated] = useState(false);
  const [referenceToken, setReferenceToken] = useState(0);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errors, setErrors] = useState({});

  const isDirty =
    Boolean(
      customerEmail ||
        customerName ||
        shippingStreet ||
        shippingCity ||
        shippingState ||
        shippingZipCode ||
        shippingCountry ||
        shippingPhoneNumber ||
        paymentMethodName
    ) || lineItems.some((item) => item.productId || item.price !== "");

  const { confirmLeave } = useUnsavedChanges(isDirty && !isSubmitting);

  // ── Reference data ─────────────────────────────────────────────────────────

  useEffect(() => {
    const controller = new AbortController();

    async function fetchProducts() {
      setIsLoadingProducts(true);
      setProductsError(null);
      setCatalogueTruncated(false);

      try {
        const collected = [];
        let page = 1;
        let total = 0;

        // Walks the pages rather than trusting one default-sized response.
        do {
          const params = new URLSearchParams({
            page: String(page),
            limit: String(PRODUCT_FETCH_PAGE_SIZE),
            sortBy: "newest",
          });

          const res = await fetch(`/api/admin/product?${params}`, {
            signal: controller.signal,
          });
          if (!res.ok) throw new Error("Failed to load the product catalogue.");

          const data = await res.json();
          const batch = Array.isArray(data.products) ? data.products : [];

          collected.push(...batch);
          total = Number(data.total) || collected.length;
          page += 1;

          if (batch.length === 0) break;
        } while (
          collected.length < total &&
          page <= PRODUCT_FETCH_PAGE_CAP
        );

        setProducts(collected);
        setCatalogueTruncated(collected.length < total);
      } catch (error) {
        if (error.name === "AbortError") return;
        console.error("Error fetching products:", error);
        setProductsError(error.message);
      } finally {
        if (!controller.signal.aborted) setIsLoadingProducts(false);
      }
    }

    fetchProducts();
    return () => controller.abort();
  }, [referenceToken]);

  useEffect(() => {
    const controller = new AbortController();

    async function fetchPaymentMethods() {
      setIsLoadingPaymentMethods(true);
      setPaymentMethodsError(null);

      try {
        const res = await fetch("/api/admin/payment-methods", {
          signal: controller.signal,
        });
        if (!res.ok) throw new Error("Failed to load payment methods.");

        const data = await res.json();
        setPaymentMethods(
          Array.isArray(data.paymentMethods) ? data.paymentMethods : []
        );
      } catch (error) {
        if (error.name === "AbortError") return;
        console.error("Error fetching payment methods:", error);
        setPaymentMethodsError(error.message);
      } finally {
        if (!controller.signal.aborted) setIsLoadingPaymentMethods(false);
      }
    }

    fetchPaymentMethods();
    return () => controller.abort();
  }, [referenceToken]);

  const productsById = useMemo(
    () => new Map(products.map((product) => [product.id, product])),
    [products]
  );

  const paymentMethodItems = useMemo(
    () =>
      paymentMethods.map((method) => ({
        label: method.name,
        // The API connects the order by name, and PaymentMethod.name is unique.
        value: method.name,
      })),
    [paymentMethods]
  );

  // ── Line items ─────────────────────────────────────────────────────────────

  const selectedProductIds = useMemo(
    () => lineItems.map((item) => item.productId).filter(Boolean),
    [lineItems]
  );

  /**
   * Options for one line, excluding products already chosen on another line.
   *
   * OrderItem carries @@unique([orderId, productId]), so the same product twice
   * in one order is rejected by the API. Removing it from the other pickers
   * makes that impossible to do by accident instead of surfacing it as a failed
   * save at the end of a long form.
   */
  const productItemsForLine = useCallback(
    (currentProductId) =>
      products
        .filter(
          (product) =>
            product.id === currentProductId ||
            !selectedProductIds.includes(product.id)
        )
        .map((product) => {
          const stock = Number(product.stockAmount) || 0;
          const parts = [formatBdt(product.price)];
          parts.push(stock > 0 ? `${stock} in stock` : "out of stock");
          if (!product.isActive) parts.push("hidden");

          return {
            label: `${product.name} — ${parts.join(" · ")}`,
            value: product.id,
          };
        }),
    [products, selectedProductIds]
  );

  const handleAddItem = () =>
    setLineItems((previous) => [...previous, newLineItem()]);

  const handleRemoveItem = (id) =>
    setLineItems((previous) => previous.filter((item) => item.id !== id));

  const handleItemChange = (itemId, field, value) => {
    setLineItems((previous) =>
      previous.map((item) => {
        if (item.id !== itemId) return item;

        if (field === "productId") {
          const product = productsById.get(value);
          return {
            ...item,
            productId: product ? product.id : "",
            // Seeds the catalogue price, which stays editable — a manual invoice
            // may legitimately carry a negotiated figure.
            price: product ? String(product.price ?? "") : "",
          };
        }

        return { ...item, [field]: value };
      })
    );
  };

  // ── Totals ─────────────────────────────────────────────────────────────────

  const subtotal = useMemo(
    () =>
      lineItems.reduce((total, item) => {
        const quantity = Number(item.quantity) || 0;
        const price = Number(item.price) || 0;
        return total + quantity * price;
      }, 0),
    [lineItems]
  );

  const parsedDeliveryFee = Number(deliveryFee) || 0;
  const total = subtotal + parsedDeliveryFee;

  // ── Validation ─────────────────────────────────────────────────────────────

  /**
   * Field-level validation.
   *
   * A single toast listing every possible problem meant reading a paragraph and
   * then hunting for the offending input. Each message is now attached to the
   * field it belongs to.
   */
  const validate = useCallback(() => {
    const next = {};

    if (!customerEmail.trim()) next.customerEmail = "An email is required.";
    else if (!EMAIL_PATTERN.test(customerEmail.trim())) {
      next.customerEmail = "That does not look like an email address.";
    }

    if (!customerName.trim()) next.customerName = "A customer name is required.";
    if (!shippingStreet.trim()) next.shippingStreet = "Street is required.";
    if (!shippingCity.trim()) next.shippingCity = "City is required.";
    if (!shippingCountry.trim()) next.shippingCountry = "Country is required.";
    if (!paymentMethodName) next.paymentMethodName = "Choose a payment method.";

    if (!Number.isFinite(parsedDeliveryFee) || parsedDeliveryFee < 0) {
      next.deliveryFee = "Delivery fee cannot be negative.";
    }

    const lineErrors = {};
    if (lineItems.length === 0) {
      next.lineItems = "Add at least one line item.";
    }

    lineItems.forEach((item) => {
      const quantity = Number(item.quantity);
      const price = Number(item.price);
      const problems = [];

      if (!item.productId) problems.push("Select a product.");
      if (!Number.isInteger(quantity) || quantity <= 0) {
        problems.push("Quantity must be a whole number above zero.");
      }
      // Zero is allowed, matching the API — a promotional line at no charge is
      // a legitimate thing to invoice.
      if (item.price === "" || !Number.isFinite(price) || price < 0) {
        problems.push("Enter a price of zero or more.");
      }

      const product = productsById.get(item.productId);
      if (product && Number.isInteger(quantity) && quantity > 0) {
        const stock = Number(product.stockAmount) || 0;
        if (quantity > stock) {
          problems.push(`Only ${stock} in stock.`);
        }
      }

      if (problems.length > 0) lineErrors[item.id] = problems.join(" ");
    });

    if (Object.keys(lineErrors).length > 0) next.lines = lineErrors;

    setErrors(next);
    return Object.keys(next).length === 0;
  }, [
    customerEmail,
    customerName,
    shippingStreet,
    shippingCity,
    shippingCountry,
    paymentMethodName,
    parsedDeliveryFee,
    lineItems,
    productsById,
  ]);

  // ── Submit ─────────────────────────────────────────────────────────────────

  const handleSubmit = async (event) => {
    event.preventDefault();

    if (!validate()) {
      toast.error("Please correct the highlighted fields.");
      return;
    }

    setIsSubmitting(true);

    const payload = {
      customerEmail: customerEmail.trim(),
      customerName: customerName.trim(),
      shippingAddress: {
        street: shippingStreet.trim(),
        city: shippingCity.trim(),
        state: shippingState.trim(),
        zipCode: shippingZipCode.trim(),
        country: shippingCountry.trim(),
        phoneNumber: shippingPhoneNumber.trim(),
      },
      // `productName` and `snapshot` are not sent: the API builds the snapshot
      // itself from the product row, and ignored these entirely.
      lineItems: lineItems.map((item) => ({
        productId: item.productId,
        quantity: Number(item.quantity),
        price: Number(item.price),
      })),
      deliveryFee: parsedDeliveryFee,
      paymentMethod: paymentMethodName,
    };

    try {
      const res = await fetch("/api/admin/orders/manual", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        throw new Error(data.error || "Failed to create the invoice.");
      }

      // The API answers 201 with an `emailError` when the order committed but
      // the invoice email did not go out. That is a partial success and is
      // reported as one, rather than as a clean win.
      if (data.emailError) {
        toast.warn(
          "Order created, but the invoice email could not be sent. Resend it from the order page."
        );
      } else {
        toast.success("Order and invoice created.");
      }

      router.push("/dashboard/order/manage");
    } catch (error) {
      console.error("Error creating invoice:", error);
      toast.error(error.message);
      setIsSubmitting(false);
    }
  };

  const referenceDataFailed = Boolean(productsError || paymentMethodsError);

  return (
    <div className="min-h-screen bg-background p-4 sm:p-6">
      <div className="mx-auto max-w-6xl space-y-5">
        {/* ── Header ── */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-600 shadow-md">
              <ReceiptText className="h-5 w-5 text-white" />
            </span>
            <div>
              <h1 className="text-xl font-bold tracking-tight text-foreground">
                Manual Order &amp; Invoice
              </h1>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Create a sales order for a customer and email them the invoice.
              </p>
            </div>
          </div>

          <Button
            type="button"
            variant="outline"
            onClick={() =>
              confirmLeave(() => router.push("/dashboard/order/manage"))
            }
            className="rounded-xl border-border"
          >
            Cancel
          </Button>
        </div>

        {/* Reference data is required to fill the form at all, so a failure is
            reported here with a retry rather than left as a vanished toast. */}
        {referenceDataFailed ? (
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 dark:border-red-400/25 dark:bg-red-400/10">
            <AlertTriangle className="h-4 w-4 shrink-0 text-red-500" />
            <p className="flex-1 text-xs text-red-800 dark:text-red-200">
              {productsError || paymentMethodsError} Without it this form cannot
              be completed.
            </p>
            <button
              type="button"
              onClick={() => setReferenceToken((token) => token + 1)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700"
            >
              <RefreshCw className="h-3 w-3" />
              Retry
            </button>
          </div>
        ) : null}

        {catalogueTruncated ? (
          <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 dark:border-amber-400/25 dark:bg-amber-400/10">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-500" />
            <p className="text-xs text-amber-800 dark:text-amber-200">
              The catalogue is larger than this picker loads. Not every product
              is listed below.
            </p>
          </div>
        ) : null}

        <form onSubmit={handleSubmit} className="space-y-5">
          {/* ── Customer & shipping ── */}
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
            <SectionCard icon={Users} title="Customer">
              <div className="space-y-2">
                <Label htmlFor="customerName">
                  Name <span className="text-red-500">*</span>
                </Label>
                <Input
                  id="customerName"
                  value={customerName}
                  onChange={(event) => setCustomerName(event.target.value)}
                  placeholder="Full name"
                  aria-invalid={Boolean(errors.customerName)}
                />
                <FieldError>{errors.customerName}</FieldError>
              </div>

              <div className="space-y-2">
                <Label htmlFor="customerEmail">
                  Email <span className="text-red-500">*</span>
                </Label>
                <Input
                  id="customerEmail"
                  type="email"
                  value={customerEmail}
                  onChange={(event) => setCustomerEmail(event.target.value)}
                  placeholder="customer@example.com"
                  aria-invalid={Boolean(errors.customerEmail)}
                />
                <FieldError>{errors.customerEmail}</FieldError>
                <p className="text-xs text-muted-foreground">
                  The invoice is emailed here. An account is created if this
                  address is new.
                </p>
              </div>

              <div className="space-y-2">
                <Label htmlFor="shippingPhoneNumber">Phone</Label>
                <Input
                  id="shippingPhoneNumber"
                  value={shippingPhoneNumber}
                  onChange={(event) =>
                    setShippingPhoneNumber(event.target.value)
                  }
                  placeholder="01XXXXXXXXX"
                />
              </div>
            </SectionCard>

            <SectionCard icon={MapPin} title="Shipping address">
              <div className="space-y-2">
                <Label htmlFor="shippingStreet">
                  Street <span className="text-red-500">*</span>
                </Label>
                <Input
                  id="shippingStreet"
                  value={shippingStreet}
                  onChange={(event) => setShippingStreet(event.target.value)}
                  placeholder="House, road, area"
                  aria-invalid={Boolean(errors.shippingStreet)}
                />
                <FieldError>{errors.shippingStreet}</FieldError>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-2">
                  <Label htmlFor="shippingCity">
                    City <span className="text-red-500">*</span>
                  </Label>
                  <Input
                    id="shippingCity"
                    value={shippingCity}
                    onChange={(event) => setShippingCity(event.target.value)}
                    aria-invalid={Boolean(errors.shippingCity)}
                  />
                  <FieldError>{errors.shippingCity}</FieldError>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="shippingState">State / division</Label>
                  <Input
                    id="shippingState"
                    value={shippingState}
                    onChange={(event) => setShippingState(event.target.value)}
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-2">
                  <Label htmlFor="shippingZipCode">Post code</Label>
                  <Input
                    id="shippingZipCode"
                    value={shippingZipCode}
                    onChange={(event) => setShippingZipCode(event.target.value)}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="shippingCountry">
                    Country <span className="text-red-500">*</span>
                  </Label>
                  <Input
                    id="shippingCountry"
                    value={shippingCountry}
                    onChange={(event) => setShippingCountry(event.target.value)}
                    aria-invalid={Boolean(errors.shippingCountry)}
                  />
                  <FieldError>{errors.shippingCountry}</FieldError>
                </div>
              </div>
            </SectionCard>
          </div>

          {/* ── Line items ── */}
          <Card className="border-border bg-card shadow-sm">
            <CardHeader className="flex flex-row items-center justify-between border-b border-border pb-4">
              <div>
                <CardTitle className="flex items-center text-base font-bold text-foreground">
                  <ShoppingCart className="mr-2 h-5 w-5 text-indigo-600 dark:text-indigo-400" />
                  Line items
                </CardTitle>
                <CardDescription className="mt-1 text-xs">
                  Prices default to the catalogue and can be overridden.
                </CardDescription>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleAddItem}
                className="shrink-0 border-indigo-600 font-semibold text-indigo-600 hover:bg-indigo-50 dark:hover:bg-indigo-400/10"
              >
                <PlusCircle className="mr-2 h-4 w-4" />
                Add item
              </Button>
            </CardHeader>

            <CardContent className="space-y-3 pt-5">
              {lineItems.length === 0 ? (
                <p className="rounded-lg border-2 border-dashed border-border py-6 text-center text-sm text-muted-foreground">
                  No items yet. Add at least one product.
                </p>
              ) : null}

              {lineItems.map((item, index) => {
                const product = productsById.get(item.productId);
                const quantity = Number(item.quantity) || 0;
                const price = Number(item.price) || 0;
                const lineError = errors.lines?.[item.id];

                return (
                  <div
                    key={item.id}
                    // No overflow:hidden and no z-index ladder here. The Combobox
                    // dropdown is a Radix popover portalled to <body>, so it was
                    // never actually constrained by this container — the clipping
                    // those hacks fought could only ever have been caused by them.
                    className="rounded-xl border border-border bg-muted/40 p-4"
                  >
                    <div className="grid grid-cols-1 gap-3 md:grid-cols-12">
                      <div className="space-y-2 md:col-span-6">
                        <Label htmlFor={`product-${item.id}`}>
                          Product <span className="text-red-500">*</span>
                        </Label>
                        {isLoadingProducts ? (
                          <div className="flex h-9 items-center gap-2 rounded-md border border-border bg-card px-3">
                            <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" />
                            <span className="text-xs text-muted-foreground">
                              Loading catalogue…
                            </span>
                          </div>
                        ) : (
                          <Combobox
                            id={`product-${item.id}`}
                            items={productItemsForLine(item.productId)}
                            value={item.productId}
                            onValueChange={(value) =>
                              handleItemChange(item.id, "productId", value)
                            }
                            placeholder="Search or select a product…"
                            emptyMessage="No matching product."
                            aria-label={`Product for line ${index + 1}`}
                            disabled={products.length === 0}
                          />
                        )}
                      </div>

                      <div className="space-y-2 md:col-span-2">
                        <Label htmlFor={`quantity-${item.id}`}>
                          Qty <span className="text-red-500">*</span>
                        </Label>
                        <Input
                          id={`quantity-${item.id}`}
                          type="number"
                          min="1"
                          step="1"
                          value={item.quantity}
                          onChange={(event) =>
                            handleItemChange(
                              item.id,
                              "quantity",
                              event.target.value
                            )
                          }
                        />
                        {product ? (
                          <p className="text-[11px] text-muted-foreground">
                            {Number(product.stockAmount) || 0} in stock
                          </p>
                        ) : null}
                      </div>

                      <div className="space-y-2 md:col-span-2">
                        <Label htmlFor={`price-${item.id}`}>
                          Unit price <span className="text-red-500">*</span>
                        </Label>
                        <Input
                          id={`price-${item.id}`}
                          type="number"
                          min="0"
                          step="0.01"
                          value={item.price}
                          onChange={(event) =>
                            handleItemChange(
                              item.id,
                              "price",
                              event.target.value
                            )
                          }
                          placeholder="0.00"
                        />
                      </div>

                      <div className="flex items-end justify-between gap-2 md:col-span-2">
                        <div className="min-w-0">
                          <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                            Line total
                          </p>
                          {/* Shown per line — previously only the grand total
                              was visible, so a mistyped price had to be caught
                              by arithmetic in the operator's head. */}
                          <p className="truncate text-sm font-bold tabular-nums text-foreground">
                            {formatBdt(quantity * price)}
                          </p>
                        </div>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          onClick={() => handleRemoveItem(item.id)}
                          aria-label={`Remove line ${index + 1}`}
                          className="h-9 w-9 shrink-0 text-red-500 hover:bg-red-50 hover:text-red-700 dark:hover:bg-red-400/10"
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>

                    {lineError ? (
                      <div className="mt-3">
                        <FieldError>{lineError}</FieldError>
                      </div>
                    ) : null}
                  </div>
                );
              })}

              <FieldError>{errors.lineItems}</FieldError>
            </CardContent>
          </Card>

          <Separator />

          {/* ── Payment & summary ── */}
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            <SectionCard icon={CreditCard} title="Payment method">
              <div className="space-y-2">
                <Label htmlFor="paymentMethod">
                  Method <span className="text-red-500">*</span>
                </Label>
                {isLoadingPaymentMethods ? (
                  <div className="flex h-9 items-center gap-2 rounded-md border border-border bg-card px-3">
                    <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" />
                    <span className="text-xs text-muted-foreground">
                      Loading…
                    </span>
                  </div>
                ) : (
                  <Combobox
                    id="paymentMethod"
                    items={paymentMethodItems}
                    value={paymentMethodName}
                    onValueChange={setPaymentMethodName}
                    placeholder="Select a payment method…"
                    emptyMessage="No payment methods configured."
                    aria-label="Payment method"
                    disabled={paymentMethods.length === 0}
                  />
                )}
                <FieldError>{errors.paymentMethodName}</FieldError>
              </div>
            </SectionCard>

            <SectionCard icon={Truck} title="Summary">
              <div className="flex items-center justify-between text-sm">
                <span className="text-muted-foreground">Subtotal</span>
                <span className="font-medium tabular-nums text-foreground">
                  {formatBdt(subtotal)}
                </span>
              </div>

              <div className="space-y-2">
                {/* The label used to read "Delivery Fee (B)" — it took the first
                    character of a formatted zero to get a currency symbol, and
                    Intl renders BDT as "BDT 0.00". */}
                <Label htmlFor="deliveryFee">Delivery fee</Label>
                <Input
                  id="deliveryFee"
                  type="number"
                  min="0"
                  step="0.01"
                  value={deliveryFee}
                  onChange={(event) => setDeliveryFee(event.target.value)}
                  placeholder="0.00"
                  aria-invalid={Boolean(errors.deliveryFee)}
                />
                <FieldError>{errors.deliveryFee}</FieldError>
              </div>

              <div className="flex items-center justify-between border-t border-border pt-4">
                <span className="text-base font-bold text-foreground">
                  Total
                </span>
                <span className="text-2xl font-extrabold tabular-nums text-foreground">
                  {formatBdt(total)}
                </span>
              </div>

              <Button
                type="submit"
                disabled={
                  isSubmitting ||
                  lineItems.length === 0 ||
                  isLoadingProducts ||
                  referenceDataFailed
                }
                className="h-11 w-full bg-indigo-600 text-base font-semibold text-white shadow-md hover:bg-indigo-700"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="mr-2 h-5 w-5 animate-spin" />
                    Creating order…
                  </>
                ) : (
                  <>
                    <Save className="mr-2 h-5 w-5" />
                    Create order &amp; invoice
                  </>
                )}
              </Button>

              <p className="text-center text-xs text-muted-foreground">
                This reduces stock and emails the invoice to the customer.
              </p>
            </SectionCard>
          </div>
        </form>
      </div>
    </div>
  );
}
