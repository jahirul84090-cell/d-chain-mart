"use client";

import Link from "next/link";
import Image from "next/image";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  ArrowLeft,
  Loader2,
  Minus,
  Plus,
  ShoppingBag,
  Trash2,
  Truck,
  Wallet,
} from "lucide-react";
import { useCartWithSession } from "@/lib/cartStore";
import ConfirmDialog from "@/components/others/ConfirmDialog";

// One money format for every figure on the page, so the taka column lines up.
const taka = (amount) => `৳${Number(amount).toLocaleString("en-BD")}`;

const CartPage = () => {
  const {
    cartItems,
    totalPrice,
    updateCartItemQuantity,
    removeFromCart,
    clearCart,
    isGuest,
  } = useCartWithSession();

  // Pieces in the basket, not lines: two of one product count as two.
  const itemCount = cartItems.reduce((count, item) => count + item.quantity, 0);
  const itemLabel = itemCount === 1 ? "item" : "items";
  const subtotal = totalPrice;
  const isEmpty = cartItems.length === 0;

  const handleUpdateQuantity = (item, newQuantity) => {
    if (newQuantity < 1 || item.isUpdating) return;
    updateCartItemQuantity(item.dbItemId, newQuantity, item.id);
  };

  const handleRemove = (item) => {
    if (item.isUpdating) return;
    removeFromCart(item.dbItemId, item.id);
  };

  return (
    <div className="bg-background text-foreground">
      <div className="mx-auto w-full max-w-[1200px] px-4 py-8 sm:px-6 sm:py-10">
        {/* Page header */}
        <div className="mb-8 flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
          <div>
            <h1 className="text-2xl font-medium tracking-[-0.01em] sm:text-[28px]">
              Shopping cart
            </h1>
            <p className="mt-1 text-sm tabular-nums text-muted-foreground">
              {isEmpty ? "No items yet" : `${itemCount} ${itemLabel}`}
            </p>
          </div>

          <div className="flex items-center gap-1">
            <Button
              asChild
              variant="ghost"
              className="h-9 px-3 text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <Link href="/">
                <ArrowLeft className="size-4" />
                Continue shopping
              </Link>
            </Button>
            {!isEmpty && (
              <ConfirmDialog
                title="Clear your cart?"
                description={`This removes all ${itemCount} ${itemLabel} from your cart. This can't be undone.`}
                confirmLabel="Clear cart"
                onConfirm={clearCart}
                trigger={
                  <Button
                    variant="ghost"
                    className="h-9 px-3 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
                  >
                    Clear cart
                  </Button>
                }
              />
            )}
          </div>
        </div>

        {isEmpty ? (
          <Card className="gap-0 rounded-xl border-border py-0 shadow-none">
            <div className="flex min-h-[320px] flex-col items-center justify-center px-6 py-16 text-center">
              <div className="flex size-12 items-center justify-center rounded-full bg-muted">
                <ShoppingBag className="size-5 text-muted-foreground" />
              </div>
              <p className="mt-4 text-base font-medium">Your cart is empty</p>
              <p className="mt-1 text-sm text-muted-foreground">
                Anything you add will show up here
              </p>
              <Button asChild className="mt-6 h-11 px-6 text-[15px]">
                <Link href="/allproducts">Browse products</Link>
              </Button>
            </div>
          </Card>
        ) : (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_360px] lg:items-start lg:gap-8">
            {/* Cart lines */}
            <Card className="gap-0 overflow-hidden rounded-xl border-border py-0 shadow-none">
              <ul className="divide-y divide-border">
                {cartItems.map((item) => {
                  const href = `/${item.slug || "#"}`;
                  const variant = [
                    item.selectedSize && `Size ${item.selectedSize}`,
                    item.selectedColor && `Colour ${item.selectedColor}`,
                  ]
                    .filter(Boolean)
                    .join(" · ");

                  return (
                    <li key={item.id} className="flex gap-4 p-4 sm:gap-5 sm:p-5">
                      <Link
                        href={href}
                        className="relative size-16 shrink-0 overflow-hidden rounded-lg border border-border bg-muted sm:size-20"
                        tabIndex={-1}
                        aria-hidden="true"
                      >
                        {item.image && (
                          <Image
                            src={item.image}
                            alt=""
                            fill
                            sizes="80px"
                            className="object-contain p-1.5"
                          />
                        )}
                      </Link>

                      <div className="flex min-w-0 flex-1 flex-col gap-4 sm:flex-row sm:items-center sm:gap-6">
                        <div className="min-w-0 flex-1">
                          <h2 className="text-[15px] font-medium leading-snug">
                            <Link
                              href={href}
                              className="transition-colors hover:text-primary"
                            >
                              {item.name}
                            </Link>
                          </h2>
                          {variant && (
                            <p className="mt-1 text-[13px] text-muted-foreground">
                              {variant}
                            </p>
                          )}
                          <p className="mt-1 text-[13px] tabular-nums text-muted-foreground">
                            {taka(item.price)} each
                          </p>
                        </div>

                        <div className="flex items-center justify-between gap-4 sm:justify-end sm:gap-5">
                          {/* Quantity */}
                          <div className="flex h-9 items-center overflow-hidden rounded-md border border-border">
                            <button
                              type="button"
                              aria-label="Decrease quantity"
                              onClick={() =>
                                handleUpdateQuantity(item, item.quantity - 1)
                              }
                              disabled={item.isUpdating || item.quantity <= 1}
                              className="flex size-9 items-center justify-center text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-40"
                            >
                              <Minus className="size-4" />
                            </button>
                            <div className="w-9 text-center text-sm tabular-nums">
                              {item.isUpdating ? (
                                <Loader2 className="mx-auto size-4 animate-spin text-muted-foreground" />
                              ) : (
                                item.quantity
                              )}
                            </div>
                            <button
                              type="button"
                              aria-label="Increase quantity"
                              onClick={() =>
                                handleUpdateQuantity(item, item.quantity + 1)
                              }
                              disabled={item.isUpdating}
                              className="flex size-9 items-center justify-center text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-40"
                            >
                              <Plus className="size-4" />
                            </button>
                          </div>

                          {/* Line total and remove */}
                          <div className="flex items-center gap-2">
                            <span className="text-[15px] font-medium tabular-nums sm:w-28 sm:text-right">
                              {taka(item.price * item.quantity)}
                            </span>
                            <button
                              type="button"
                              aria-label={`Remove ${item.name} from cart`}
                              onClick={() => handleRemove(item)}
                              disabled={item.isUpdating}
                              className="flex size-9 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive disabled:pointer-events-none disabled:opacity-40"
                            >
                              <Trash2 className="size-4" />
                            </button>
                          </div>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </Card>

            {/* Order summary */}
            <div className="lg:sticky lg:top-[calc(var(--header-h)_+_1.5rem)]">
              <Card className="gap-0 overflow-hidden rounded-xl border-border py-0 shadow-none">
                <div className="p-5 sm:p-6">
                  <h2 className="text-base font-medium">Order summary</h2>

                  <dl className="mt-5 space-y-3 text-sm">
                    <div className="flex items-baseline justify-between gap-4">
                      <dt className="text-muted-foreground">
                        {`Subtotal · ${itemCount} ${itemLabel}`}
                      </dt>
                      <dd className="font-medium tabular-nums">
                        {taka(subtotal)}
                      </dd>
                    </div>
                    <div className="flex items-baseline justify-between gap-4">
                      <dt className="text-muted-foreground">Delivery</dt>
                      <dd className="text-muted-foreground">
                        Added at checkout
                      </dd>
                    </div>
                  </dl>

                  <div className="mt-5 flex items-baseline justify-between gap-4 border-t border-border pt-5">
                    <span className="text-sm font-medium">Total</span>
                    <span className="text-[22px] font-medium tabular-nums">
                      {taka(subtotal)}
                    </span>
                  </div>
                  <p className="mt-2 text-[13px] leading-relaxed text-muted-foreground">
                    The delivery charge is added once you choose an address
                  </p>
                </div>

                <div className="border-t border-border bg-muted/40 p-5 sm:p-6">
                  <Button
                    asChild
                    className="h-12 w-full text-[15px] font-medium shadow-none"
                  >
                    <Link href="/checkout">Proceed to checkout</Link>
                  </Button>

                  {isGuest && (
                    <p className="mt-3 text-[13px] leading-relaxed text-muted-foreground">
                      You&apos;ll sign in or create an account at checkout. Your
                      cart is kept.
                    </p>
                  )}

                  <ul className="mt-4 space-y-2 border-t border-border pt-4 text-[13px] text-muted-foreground">
                    <li className="flex items-center gap-2">
                      <Wallet className="size-4 shrink-0" />
                      Cash on delivery or mobile banking
                    </li>
                    <li className="flex items-center gap-2">
                      <Truck className="size-4 shrink-0" />
                      Delivery in 2–5 business days
                    </li>
                  </ul>
                </div>
              </Card>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default CartPage;
