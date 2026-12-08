"use client";

import { useState, useEffect, useMemo } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Loader2, Plus, Trash2 } from "lucide-react";
import { toast } from "react-toastify";

import { Combobox } from "@/components/ui/combobox";
import AdminPageHeader from "@/components/Admin/Dashboard/AdminPageHeader";
import { formatBDT, orderNumber } from "@/lib/format";

// One empty line, ready to be filled in.
const emptyLine = () => ({
  id: Date.now() + Math.random(),
  productId: "",
  productName: "",
  quantity: 1,
  price: 0,
  snapshot: {},
});

/* ── One panel of the order pad ──────────────────────────────── */
function Panel({ title, action, children }) {
  return (
    <section className="rounded-2xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900">
      <div className="flex items-center justify-between gap-4 border-b border-gray-100 dark:border-gray-800 px-5 py-4">
        <h2 className="text-sm font-medium text-gray-900 dark:text-gray-100">{title}</h2>
        {action}
      </div>
      <div className="p-5">{children}</div>
    </section>
  );
}

// Only one field on this form is genuinely optional, so that is the one
// that gets marked. Red is left to mean an error.
function Optional() {
  return <span className="ml-2 text-xs font-normal text-gray-500 dark:text-gray-400">optional</span>;
}

export default function ManualInvoiceCreatorPage() {
  const router = useRouter();

  const [customerEmail, setCustomerEmail] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [shippingStreet, setShippingStreet] = useState("");
  const [shippingCity, setShippingCity] = useState("");
  const [shippingState, setShippingState] = useState("");
  const [shippingZipCode, setShippingZipCode] = useState("");
  const [shippingCountry, setShippingCountry] = useState("Bangladesh");
  const [shippingPhoneNumber, setShippingPhoneNumber] = useState("");
  const [lineItems, setLineItems] = useState([emptyLine()]);
  const [deliveryFee, setDeliveryFee] = useState(0);
  const [selectedPaymentMethodName, setSelectedPaymentMethodName] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [availableProducts, setAvailableProducts] = useState([]);
  const [availablePaymentMethods, setAvailablePaymentMethods] = useState([]);
  const [isLoadingProducts, setIsLoadingProducts] = useState(false);
  const [isLoadingPaymentMethods, setIsLoadingPaymentMethods] = useState(false);

  const productComboboxItems = useMemo(
    () =>
      availableProducts.map((p) => ({
        label: `${p.name} · ${formatBDT(p.price)}`,
        value: p.id,
      })),
    [availableProducts]
  );

  const paymentMethodComboboxItems = useMemo(
    () => availablePaymentMethods.map((pm) => ({ label: pm.name, value: pm.name })),
    [availablePaymentMethods]
  );

  useEffect(() => {
    const fetchProducts = async () => {
      setIsLoadingProducts(true);
      try {
        // The product API returns pages of up to 100; load them all so every
        // product can be picked (capped so a huge catalogue cannot hang the page).
        const all = [];
        for (let page = 1; page <= 30; page++) {
          const response = await fetch(`/api/admin/product?limit=100&page=${page}&sortBy=newest`);
          if (!response.ok) {
            throw new Error("Could not load the products");
          }
          const data = await response.json();
          all.push(...(data.products || []));
          if (page >= (data.totalPages || 1)) break;
        }
        setAvailableProducts(all);
      } catch (error) {
        console.error("Error fetching products:", error);
        toast.error(error.message);
      } finally {
        setIsLoadingProducts(false);
      }
    };
    fetchProducts();
  }, []);

  useEffect(() => {
    const fetchPaymentMethods = async () => {
      setIsLoadingPaymentMethods(true);
      try {
        const response = await fetch("/api/admin/payment-methods");
        if (!response.ok) {
          throw new Error("Could not load the payment methods");
        }
        const data = await response.json();
        setAvailablePaymentMethods(data.paymentMethods || []);
      } catch (error) {
        console.error("Error fetching payment methods:", error);
        toast.error(error.message);
      } finally {
        setIsLoadingPaymentMethods(false);
      }
    };
    fetchPaymentMethods();
  }, []);

  const handleAddItem = () => setLineItems((items) => [...items, emptyLine()]);

  const handleRemoveItem = (id) =>
    setLineItems((items) => items.filter((item) => item.id !== id));

  const handleItemChange = (itemId, field, value) => {
    const newLineItems = [...lineItems];
    const index = newLineItems.findIndex((item) => item.id === itemId);

    if (index === -1) return;

    if (field === "productId") {
      const selectedProduct = availableProducts.find((p) => p.id === value);
      if (selectedProduct) {
        newLineItems[index].productId = selectedProduct.id;
        newLineItems[index].productName = selectedProduct.name;
        newLineItems[index].price = selectedProduct.price || 0;
        newLineItems[index].snapshot = {
          id: selectedProduct.id,
          name: selectedProduct.name,
          price: selectedProduct.price || 0,
          imageUrl: selectedProduct.mainImage,
          category: selectedProduct.category?.name,
        };
      } else {
        newLineItems[index].productId = "";
        newLineItems[index].productName = "";
        newLineItems[index].price = 0;
        newLineItems[index].snapshot = {};
      }
    } else if (field === "price" || field === "quantity") {
      newLineItems[index][field] = +value >= 0 ? +value : 0;
    } else {
      newLineItems[index][field] = value;
    }
    setLineItems(newLineItems);
  };

  const subtotal = lineItems.reduce(
    (total, item) => total + item.quantity * item.price,
    0
  );
  const total = subtotal + (parseFloat(deliveryFee) || 0);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setIsSubmitting(true);

    const missing = [
      customerEmail,
      customerName,
      shippingStreet,
      shippingCity,
      shippingZipCode,
      shippingCountry,
      shippingPhoneNumber,
      selectedPaymentMethodName,
    ].some((field) => !field);
    const badLine = lineItems.some(
      (item) => !item.productId || item.quantity <= 0 || item.price <= 0
    );

    // Say which part is wrong, rather than listing every rule at once.
    if (missing) {
      toast.error("Fill in the customer, address and payment method");
      setIsSubmitting(false);
      return;
    }
    if (lineItems.length === 0) {
      toast.error("Add at least one product");
      setIsSubmitting(false);
      return;
    }
    if (badLine) {
      toast.error("Every line needs a product, a quantity and a price");
      setIsSubmitting(false);
      return;
    }

    const payload = {
      customerEmail,
      customerName,
      shippingAddress: {
        street: shippingStreet,
        city: shippingCity,
        state: shippingState,
        zipCode: shippingZipCode,
        country: shippingCountry,
        phoneNumber: shippingPhoneNumber,
      },
      lineItems: lineItems.map((item) => ({
        productId: item.productId,
        productName: item.productName,
        quantity: item.quantity,
        price: item.price,
        snapshot: item.snapshot,
      })),
      deliveryFee: parseFloat(deliveryFee) || 0,
      paymentMethod: selectedPaymentMethodName,
    };

    try {
      const response = await fetch("/api/admin/orders/manual", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || "Could not create the order");
      }

      const { newOrder, emailSent, message } = await response.json();
      if (emailSent === false) toast.warn(message);
      else toast.success(`Order ${orderNumber(newOrder.id)} created`);
      router.push(`/dashboard/order/manage`);
    } catch (error) {
      console.error("Error creating invoice:", error);
      toast.error(error.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-6 p-4 sm:p-6">
      <AdminPageHeader
        title="Manual order"
        description="Write up a sale taken at the counter or over the phone, and send the customer an invoice"
      />

      <form onSubmit={handleSubmit} className="space-y-6">
        <div className="grid gap-6 lg:grid-cols-2">
          <Panel title="Customer">
            <div className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="customerName">Name</Label>
                <Input
                  id="customerName"
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Rahim Uddin"
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="customerEmail">Email</Label>
                <Input
                  id="customerEmail"
                  type="email"
                  value={customerEmail}
                  onChange={(e) => setCustomerEmail(e.target.value)}
                  placeholder="rahim@example.com"
                  required
                />
                <p className="text-xs text-gray-500 dark:text-gray-400">The invoice is sent here</p>
              </div>
            </div>
          </Panel>

          <Panel title="Delivery address">
            <div className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="street">Street</Label>
                <Input
                  id="street"
                  value={shippingStreet}
                  onChange={(e) => setShippingStreet(e.target.value)}
                  placeholder="House 12, Road 5, Dhanmondi"
                  required
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="city">City</Label>
                  <Input
                    id="city"
                    value={shippingCity}
                    onChange={(e) => setShippingCity(e.target.value)}
                    placeholder="Dhaka"
                    required
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="state" className="flex items-baseline">
                    Area
                    <Optional />
                  </Label>
                  <Input
                    id="state"
                    value={shippingState}
                    onChange={(e) => setShippingState(e.target.value)}
                    placeholder="Dhanmondi"
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <div className="space-y-2">
                  <Label htmlFor="zipCode">Postcode</Label>
                  <Input
                    id="zipCode"
                    value={shippingZipCode}
                    onChange={(e) => setShippingZipCode(e.target.value)}
                    placeholder="1205"
                    className="tabular-nums"
                    required
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="country">Country</Label>
                  <Input
                    id="country"
                    value={shippingCountry}
                    onChange={(e) => setShippingCountry(e.target.value)}
                    placeholder="Bangladesh"
                    required
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="phoneNumber">Phone</Label>
                  <Input
                    id="phoneNumber"
                    type="tel"
                    value={shippingPhoneNumber}
                    onChange={(e) => setShippingPhoneNumber(e.target.value)}
                    placeholder="01712345678"
                    className="tabular-nums"
                    required
                  />
                </div>
              </div>
            </div>
          </Panel>
        </div>

        <div className="grid gap-6 lg:grid-cols-3">
          {/* The lines being sold */}
          <div className="lg:col-span-2">
            <Panel
              title="Products"
              action={
                <Button type="button" variant="outline" size="sm" onClick={handleAddItem} className="gap-2">
                  <Plus className="size-4" aria-hidden="true" />
                  Add a line
                </Button>
              }
            >
              {lineItems.length === 0 ? (
                <p className="py-8 text-center text-sm text-gray-500 dark:text-gray-400">
                  Add at least one product
                </p>
              ) : (
                <div className="space-y-4">
                  {lineItems.map((item, index) => (
                    <div
                      key={item.id}
                      // Each row's dropdown has to sit above the rows below it.
                      className="relative rounded-xl border border-gray-200 dark:border-gray-700 p-4"
                      style={{ zIndex: lineItems.length - index }}
                    >
                      <div className="flex flex-wrap items-end gap-4">
                        <div className="min-w-0 flex-1 basis-64 space-y-2">
                          <Label>Product</Label>
                          {isLoadingProducts ? (
                            <div className="flex h-9 items-center rounded-md border border-gray-200 dark:border-gray-700 px-3">
                              <Loader2 className="size-4 animate-spin text-gray-400 dark:text-gray-500" aria-hidden="true" />
                            </div>
                          ) : (
                            <Combobox
                              items={productComboboxItems}
                              value={item.productId}
                              onValueChange={(value) =>
                                handleItemChange(item.id, "productId", value)
                              }
                              placeholder="Search a product"
                            />
                          )}
                        </div>

                        <div className="w-24 space-y-2">
                          <Label>Quantity</Label>
                          <Input
                            type="number"
                            value={item.quantity}
                            onChange={(e) =>
                              handleItemChange(item.id, "quantity", e.target.value)
                            }
                            min="1"
                            required
                            className="tabular-nums"
                          />
                        </div>

                        <div className="w-32 space-y-2">
                          <Label>Unit price ৳</Label>
                          <Input
                            type="number"
                            value={item.price}
                            onChange={(e) =>
                              handleItemChange(item.id, "price", e.target.value)
                            }
                            min="0.01"
                            step="0.01"
                            required
                            className="tabular-nums"
                          />
                        </div>

                        <div className="w-28 space-y-2">
                          <Label>Line total</Label>
                          <p className="flex h-9 items-center justify-end text-sm font-medium tabular-nums text-gray-900 dark:text-gray-100">
                            {formatBDT(item.quantity * item.price)}
                          </p>
                        </div>

                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          onClick={() => handleRemoveItem(item.id)}
                          aria-label={`Remove line ${index + 1}`}
                          className="size-9 text-gray-500 dark:text-gray-400 hover:text-red-600"
                        >
                          <Trash2 className="size-4" aria-hidden="true" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Panel>
          </div>

          {/* What the customer pays */}
          <Panel title="Order summary">
            <div className="space-y-5">
              <div className="space-y-2">
                <Label htmlFor="paymentMethod">Payment method</Label>
                {isLoadingPaymentMethods ? (
                  <div className="flex h-9 items-center rounded-md border border-gray-200 dark:border-gray-700 px-3">
                    <Loader2 className="size-4 animate-spin text-gray-400 dark:text-gray-500" aria-hidden="true" />
                  </div>
                ) : (
                  <Combobox
                    items={paymentMethodComboboxItems}
                    value={selectedPaymentMethodName}
                    onValueChange={setSelectedPaymentMethodName}
                    placeholder="Choose how it is paid"
                  />
                )}
              </div>

              <div className="space-y-2">
                <Label htmlFor="deliveryFee">Delivery fee ৳</Label>
                <Input
                  id="deliveryFee"
                  type="number"
                  value={deliveryFee}
                  onChange={(e) => setDeliveryFee(e.target.value)}
                  min="0"
                  step="0.01"
                  className="tabular-nums"
                />
              </div>

              <dl className="space-y-2 border-t border-gray-100 dark:border-gray-800 pt-5 text-sm">
                <div className="flex items-baseline justify-between gap-4">
                  <dt className="text-gray-500 dark:text-gray-400">Subtotal</dt>
                  <dd className="tabular-nums text-gray-900 dark:text-gray-100">{formatBDT(subtotal)}</dd>
                </div>
                <div className="flex items-baseline justify-between gap-4">
                  <dt className="text-gray-500 dark:text-gray-400">Delivery</dt>
                  <dd className="tabular-nums text-gray-900 dark:text-gray-100">
                    {formatBDT(parseFloat(deliveryFee) || 0)}
                  </dd>
                </div>
                <div className="flex items-baseline justify-between gap-4 border-t border-gray-100 dark:border-gray-800 pt-3">
                  <dt className="font-medium text-gray-900 dark:text-gray-100">Total</dt>
                  <dd className="text-xl font-semibold tabular-nums text-gray-900 dark:text-gray-100">
                    {formatBDT(total)}
                  </dd>
                </div>
              </dl>

              <Button
                type="submit"
                disabled={isSubmitting || lineItems.length === 0}
                className="w-full gap-2"
              >
                {isSubmitting && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
                {isSubmitting ? "Creating" : "Create order and invoice"}
              </Button>
            </div>
          </Panel>
        </div>
      </form>
    </div>
  );
}
