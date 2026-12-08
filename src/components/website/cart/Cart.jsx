"use client";

import Link from "next/link";
import Image from "next/image";
import { Card, CardContent, CardFooter } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  Plus,
  Minus,
  Trash2,
  Loader2,
  ArrowLeft,
  ArrowRight,
  RotateCcw,
  ShoppingCart,
} from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { formatBdt } from "@/lib/format";
import { useCartWithSession } from "@/lib/cartStore";

const CartPage = () => {
  const {
    cartItems,
    totalItems,
    totalPrice,
    initialized,
    updateCartItemQuantity,
    removeFromCart,
    clearCart,
  } = useCartWithSession();

  const subtotal = totalPrice;

  const handleUpdateQuantity = (item, newQuantity) => {
    if (newQuantity < 1) return;

    // Deliberately not gated on `isUpdating`. Blocking input until the
    // request settled meant each click locked the button for the debounce
    // plus a round trip — going 1 → 5 took five separate waits, which is
    // slower than having no optimistic layer at all. Repeated clicks now
    // apply immediately and coalesce into one request per line.
    updateCartItemQuantity(item.dbItemId, newQuantity, item.id);
  };

  const handleRemove = (item) => {
    if (item.isUpdating) return;
    removeFromCart(item.dbItemId, item.id);
  };

  // Without this the page rendered "Your cart is currently empty" on every
  // visit until the fetch landed, then swapped to the real contents.
  if (!initialized) {
    return (
      <div className="container mx-auto min-h-screen p-4 sm:p-6 lg:p-12">
        <div className="mx-auto max-w-7xl">
          <div className="mb-8 flex flex-wrap items-end justify-between gap-4 border-b border-border pb-4 sm:mb-12">
            <Skeleton className="h-10 w-64" />
            <Skeleton className="h-11 w-72" />
          </div>
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-3 lg:gap-10">
            <div className="space-y-4 lg:col-span-2">
              <Skeleton className="h-28 w-full rounded-2xl" />
              <Skeleton className="h-28 w-full rounded-2xl" />
            </div>
            <Skeleton className="h-80 w-full rounded-2xl lg:col-span-1" />
          </div>
        </div>
        <span className="sr-only" role="status">
          Loading your cart…
        </span>
      </div>
    );
  }

  return (
    <div className="container mx-auto p-4 sm:p-6 lg:p-12 font-sans bg-muted min-h-screen text-foreground transition-colors duration-300">
      <div className="max-w-7xl mx-auto">
        <div className="flex justify-between items-center mb-8 sm:mb-12 flex-wrap gap-4 border-b pb-4 border-border">
          <div className="flex items-end">
            <h1 className="text-3xl sm:text-4xl font-extrabold text-foreground tracking-tight">
              Shopping Cart
            </h1>
            <span className="text-muted-foreground font-normal text-sm sm:text-xl ml-2 sm:ml-4 dark:text-muted-foreground">
              ({totalItems} {totalItems === 1 ? "item" : "items"})
            </span>
          </div>
          <div className="flex gap-3">
            <Link href="/">
              <Button
                variant="outline"
                className="rounded-lg h-10 sm:h-11 px-5 sm:px-6 font-medium border-border text-foreground hover:bg-muted transition-colors shadow-sm dark:border-border"
              >
                <ArrowLeft className="w-4 h-4 mr-2" />
                Continue Shopping
              </Button>
            </Link>
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button
                  variant="outline"
                  className="rounded-lg h-10 sm:h-11 px-5 sm:px-6 font-medium border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive transition-colors shadow-sm"
                  disabled={cartItems.length === 0}
                >
                  <RotateCcw className="w-4 h-4 mr-2" />
                  Clear Cart
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Empty your cart?</AlertDialogTitle>
                  <AlertDialogDescription>
                    This removes all {totalItems}{" "}
                    {totalItems === 1 ? "item" : "items"} from your cart. It
                    cannot be undone.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Keep shopping</AlertDialogCancel>
                  <AlertDialogAction
                    onClick={() => clearCart({ silent: false })}
                  >
                    Clear cart
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </div>
        </div>

        {cartItems.length === 0 ? (
          <div className="flex flex-col items-center justify-center p-16 sm:p-24 bg-card rounded-3xl shadow-xl text-center border border-border">
            <ShoppingCart className="w-12 h-12 text-primary mb-4" />
            <p className="text-lg sm:text-xl text-muted-foreground font-medium mb-6">
              Your cart is currently empty.
            </p>
            <Link href="/">
              <Button className="rounded-full h-12 px-8 font-semibold bg-primary hover:bg-primary/90 transition-colors shadow-md text-primary-foreground">
                Start Shopping Now
              </Button>
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 lg:gap-10">
            <div className="lg:col-span-2 space-y-4">
              {cartItems.map((item) => (
                <Card
                  key={item.id}
                  className="flex flex-col sm:flex-row p-4 items-start sm:items-center rounded-2xl border border-border transition-all duration-300 hover:shadow-lg bg-card"
                >
                  {/* Image */}
                  <div className="relative h-16 w-16 sm:h-20 sm:w-20 flex-shrink-0 mb-4 sm:mb-0 mr-4 sm:mr-6 bg-muted rounded-xl overflow-hidden">
                    {item.image && (
                      <Image
                        src={item.image}
                        alt={item.name}
                        fill
                        className="object-contain"
                      />
                    )}
                  </div>

                  {/* Item Details and Controls */}
                  <div className="flex-grow flex flex-col sm:flex-row sm:items-center w-full">
                    {/* Name and Attributes */}
                    <div className="flex-grow mb-4 sm:mb-0">
                      <h2 className="font-bold text-base text-foreground mb-1 leading-tight hover:text-primary transition-colors">
                        <Link href={item.slug ? `/${item.slug}` : "/allproducts"}>
                          {item.name}
                        </Link>
                      </h2>
                      {(item.selectedSize || item.selectedColor) && (
                        <div className="flex flex-wrap gap-2 text-sm text-muted-foreground mt-1">
                          {item.selectedSize && (
                            <span className="bg-muted px-2 py-0.5 rounded-full">
                              Size: {item.selectedSize}
                            </span>
                          )}
                          {item.selectedColor && (
                            <span className="bg-muted px-2 py-0.5 rounded-full flex items-center gap-1">
                              Color:
                              <div
                                className="w-4 h-4 rounded-full border border-border"
                                style={{
                                  backgroundColor:
                                    item.selectedColor.toLowerCase(),
                                }}
                              ></div>
                            </span>
                          )}
                        </div>
                      )}
                      <p className="text-xs text-muted-foreground mt-2">
                        ${item.price.toFixed(2)} per item
                      </p>
                    </div>

                    {/* Quantity Control, Subtotal, and Remove */}
                    <div className="flex items-center space-x-4 sm:ml-auto w-full sm:w-auto justify-between sm:justify-start">
                      {/* Quantity Selector */}
                      <div className="flex items-center space-x-2">
                        <Button
                          variant="outline"
                          size="icon"
                          className="h-8 w-8 rounded-full border-border hover:bg-muted"
                          onClick={() =>
                            handleUpdateQuantity(item, item.quantity - 1)
                          }
                          disabled={item.quantity <= 1}
                        >
                          <Minus className="h-4 w-4 text-muted-foreground" />
                        </Button>

                        <div className="w-6 text-center">
                          {item.isUpdating ? (
                            <Loader2 className="h-4 w-4 animate-spin mx-auto text-primary" />
                          ) : (
                            <span className="text-sm font-medium text-foreground">
                              {item.quantity}
                            </span>
                          )}
                        </div>

                        <Button
                          variant="outline"
                          size="icon"
                          className="h-8 w-8 rounded-full border-border hover:bg-muted"
                          onClick={() =>
                            handleUpdateQuantity(item, item.quantity + 1)
                          }
                          
                        >
                          <Plus className="h-4 w-4 text-muted-foreground" />
                        </Button>
                      </div>

                      {/* Subtotal and Remove Button */}
                      <div className="flex items-center space-x-2">
                        <span className="text-base font-bold text-primary text-right min-w-[70px]">
                          {(item.price * item.quantity).toLocaleString("en-BD")}
                        </span>

                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-red-500 hover:bg-red-50 hover:text-red-600 transition-colors rounded-full dark:hover:bg-red-900/20"
                          onClick={() => handleRemove(item)}
                          disabled={item.isUpdating}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>
                  </div>
                </Card>
              ))}
            </div>

            {/* Order Summary Card */}
            <div className="lg:col-span-1">
              <Card className="rounded-2xl shadow-xl border border-border bg-card sticky top-4">
                <CardContent className="p-6 sm:p-8">
                  <h3 className="text-xl sm:text-2xl font-bold mb-4 sm:mb-6 text-foreground border-b border-border pb-4">
                    Order Summary
                  </h3>
                  <div className="space-y-4 text-foreground">
                    <div className="flex justify-between items-center text-base">
                      <span>
                        Subtotal ({totalItems}{" "}
                        {totalItems === 1 ? "item" : "items"})
                      </span>
                      <span className="font-semibold text-foreground">
                        {formatBdt(subtotal)}
                      </span>
                    </div>
                    <div className="flex justify-between items-center text-sm text-muted-foreground">
                      <span>Delivery</span>
                      <span>Calculated at checkout</span>
                    </div>
                  </div>

                  {/* Labelled "Order Total" while excluding delivery, so the
                      figure here was always lower than the one charged. */}
                  <div className="flex justify-between items-center font-extrabold text-xl sm:text-2xl border-t border-border pt-5 mt-5">
                    <span className="text-foreground">
                      Subtotal
                    </span>
                    <span className="text-primary">{formatBdt(subtotal)}</span>
                  </div>
                </CardContent>

                {/* Checkout Button */}
                <CardFooter className="bg-muted/40 rounded-b-2xl p-6 sm:p-8 border-t border-border">
                  <Button
                    asChild={cartItems.length > 0}
                    className="w-full h-12 sm:h-14 cursor-pointer text-base sm:text-lg rounded-xl font-bold bg-primary hover:bg-primary/90 transition-colors shadow-lg shadow-primary/30 text-primary-foreground"
                    disabled={cartItems.length === 0}
                  >
                    {cartItems.length > 0 ? (
                      <Link href="/checkout">
                        Proceed to Checkout
                        <ArrowRight className="w-5 h-5 ml-3" />
                      </Link>
                    ) : (
                      <span>
                        Proceed to Checkout
                        <ArrowRight className="w-5 h-5 ml-3" />
                      </span>
                    )}
                  </Button>
                </CardFooter>
              </Card>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default CartPage;
