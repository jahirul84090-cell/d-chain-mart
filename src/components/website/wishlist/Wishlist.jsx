"use client";

import { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import Image from "next/image";
import {
  Trash2,
  ShoppingCart,
  Loader2,
  Heart,
  AlertTriangle,
  ImageOff,
} from "lucide-react";

import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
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
import { toast } from "react-toastify";
import { formatBdt } from "@/lib/format";
import useWishlistStore from "@/lib/wishlistStore";
import { useCartWithSession } from "@/lib/cartStore";

function PageShell({ children }) {
  return (
    <div className="min-h-screen bg-muted/40">
      <div className="container mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-12">
        {children}
      </div>
    </div>
  );
}

function EmptyState({ icon: Icon, title, description, children }) {
  return (
    <Card className="flex flex-col items-center justify-center rounded-2xl border-border p-12 text-center sm:p-20">
      <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-muted">
        <Icon className="h-6 w-6 text-muted-foreground" />
      </div>
      <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
      <p className="mt-1.5 max-w-sm text-sm text-muted-foreground">
        {description}
      </p>
      <div className="mt-6 flex flex-col gap-2 sm:flex-row">{children}</div>
    </Card>
  );
}

const WishlistPage = () => {
  const [busyItemId, setBusyItemId] = useState(null);

  const wishlist = useWishlistStore((state) => state.wishlist);
  const isLoading = useWishlistStore((state) => state.isLoading);
  const error = useWishlistStore((state) => state.error);
  const unauthenticated = useWishlistStore((state) => state.unauthenticated);
  const fetchWishlist = useWishlistStore((state) => state.fetchWishlist);
  const toggleWishlist = useWishlistStore((state) => state.toggleWishlist);
  const removeMany = useWishlistStore((state) => state.removeMany);
  const clearWishlist = useWishlistStore((state) => state.clearWishlist);
  const isAddingAllToCart = useWishlistStore((state) => state.isAddingAllToCart);
  const setIsAddingAllToCart = useWishlistStore(
    (state) => state.setIsAddingAllToCart
  );

  const { addToCart } = useCartWithSession();

  useEffect(() => {
    fetchWishlist();
  }, [fetchWishlist]);

  const inStock = useMemo(
    () => wishlist.filter((item) => !item.isOutOfStock),
    [wishlist]
  );
  const outOfStockCount = wishlist.length - inStock.length;

  const metaOf = (item) => ({
    name: item.name,
    price: item.price,
    image: item.mainImage,
    slug: item.slug,
  });

  const handleAddToCart = async (item) => {
    setBusyItemId(item.id);
    try {
      const result = await addToCart(
        item.id,
        1,
        item.selectedSize,
        item.selectedColor,
        metaOf(item)
      );

      // Only drop it from the wishlist once it is genuinely in the cart.
      if (result?.success) {
        await toggleWishlist(item, true);
      }
    } finally {
      setBusyItemId(null);
    }
  };

  const handleAddAllToCart = async () => {
    if (inStock.length === 0) return;

    setIsAddingAllToCart(true);
    try {
      // In parallel: this was a sequential await per item, then a second
      // sequential pass to remove them — 2N round trips for N items.
      const results = await Promise.all(
        inStock.map((item) =>
          addToCart(
            item.id,
            1,
            item.selectedSize,
            item.selectedColor,
            metaOf(item)
          ).then((result) => ({ item, ok: Boolean(result?.success) }))
        )
      );

      const added = results.filter((r) => r.ok).map((r) => r.item);
      const failed = results.length - added.length;

      // Only what actually landed in the cart gets removed. `addToCart`
      // never throws, so the old try/catch never fired and every item was
      // removed regardless — a failed add lost the item from both places.
      if (added.length > 0) await removeMany(added);

      if (failed > 0) {
        toast.warn(
          `${failed} ${failed === 1 ? "item" : "items"} could not be added and ` +
            "stayed in your wishlist."
        );
      }
    } finally {
      setIsAddingAllToCart(false);
    }
  };

  if (isLoading) {
    return (
      <PageShell>
        <div className="mb-8 flex flex-wrap items-end justify-between gap-4 border-b border-border pb-4">
          <Skeleton className="h-10 w-56" />
          <Skeleton className="h-10 w-40" />
        </div>
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-3">
          <div className="space-y-4 lg:col-span-2">
            <Skeleton className="h-28 w-full rounded-2xl" />
            <Skeleton className="h-28 w-full rounded-2xl" />
            <Skeleton className="h-28 w-full rounded-2xl" />
          </div>
          <Skeleton className="h-40 w-full rounded-2xl lg:col-span-1" />
        </div>
        <span className="sr-only" role="status">
          Loading your wishlist…
        </span>
      </PageShell>
    );
  }

  if (unauthenticated) {
    return (
      <PageShell>
        <EmptyState
          icon={Heart}
          title="Sign in to see your wishlist"
          description="Your saved items are tied to your account, so they follow you to any device."
        >
          <Button asChild className="rounded-xl">
            <Link href="/auth/login">Sign in</Link>
          </Button>
          <Button asChild variant="outline" className="rounded-xl">
            <Link href="/allproducts">Browse products</Link>
          </Button>
        </EmptyState>
      </PageShell>
    );
  }

  if (error) {
    return (
      <PageShell>
        <EmptyState
          icon={AlertTriangle}
          title="We could not load your wishlist"
          description={error}
        >
          <Button onClick={fetchWishlist} className="rounded-xl">
            Try again
          </Button>
        </EmptyState>
      </PageShell>
    );
  }

  return (
    <PageShell>
      <header className="mb-8 flex flex-wrap items-end justify-between gap-4 border-b border-border pb-4 sm:mb-12">
        <div className="flex items-end gap-3">
          <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">
            Your Wishlist
          </h1>
          <span className="pb-1 text-sm text-muted-foreground sm:text-base">
            {wishlist.length} {wishlist.length === 1 ? "item" : "items"}
          </span>
        </div>

        <div className="flex gap-3">
          <Button asChild variant="outline" className="rounded-xl">
            <Link href="/allproducts">Continue shopping</Link>
          </Button>

          {wishlist.length > 0 && (
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button
                  variant="outline"
                  className="rounded-xl border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
                >
                  <Trash2 className="mr-2 h-4 w-4" />
                  Clear
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Clear your wishlist?</AlertDialogTitle>
                  <AlertDialogDescription>
                    This removes all {wishlist.length} saved{" "}
                    {wishlist.length === 1 ? "item" : "items"}. It cannot be
                    undone.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Keep them</AlertDialogCancel>
                  <AlertDialogAction onClick={clearWishlist}>
                    Clear wishlist
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          )}
        </div>
      </header>

      {wishlist.length === 0 ? (
        <EmptyState
          icon={Heart}
          title="Nothing saved yet"
          description="Tap the heart on any product to keep it here for later."
        >
          <Button asChild className="rounded-xl">
            <Link href="/allproducts">Browse products</Link>
          </Button>
        </EmptyState>
      ) : (
        <div className="grid grid-cols-1 gap-8 lg:grid-cols-3 lg:gap-10">
          <ul className="space-y-4 lg:col-span-2">
            {wishlist.map((item) => {
              const isOutOfStock = Boolean(item.isOutOfStock);
              const isBusy = busyItemId === item.id;

              return (
                <li key={item.id}>
                  <Card
                    className={`flex flex-row items-center gap-4 rounded-2xl border-border p-4 transition-shadow hover:shadow-md sm:gap-6 ${
                      isOutOfStock ? "opacity-70" : ""
                    }`}
                  >
                    <Link
                      href={item.slug ? `/${item.slug}` : "/allproducts"}
                      className="relative h-20 w-20 flex-shrink-0 overflow-hidden rounded-xl bg-muted"
                    >
                      {/* Was `item.image`, which the API never returns — every
                          row rendered the "No Image" placeholder. */}
                      {item.mainImage ? (
                        <Image
                          src={item.mainImage}
                          alt={item.name}
                          fill
                          sizes="80px"
                          className="object-contain"
                        />
                      ) : (
                        <span className="flex h-full items-center justify-center">
                          <ImageOff className="h-5 w-5 text-muted-foreground" />
                        </span>
                      )}
                    </Link>

                    <div className="flex min-w-0 flex-grow flex-col gap-1">
                      <h2 className="truncate text-base font-semibold leading-tight">
                        <Link
                          href={item.slug ? `/${item.slug}` : "/allproducts"}
                          className="transition-colors hover:text-primary"
                        >
                          {item.name}
                        </Link>
                      </h2>
                      <p className="text-sm font-medium text-muted-foreground">
                        {formatBdt(item.price)}
                      </p>
                      {isOutOfStock && (
                        <p className="text-xs font-semibold uppercase tracking-wide text-destructive">
                          Out of stock
                        </p>
                      )}
                    </div>

                    <div className="flex flex-shrink-0 items-center gap-2">
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Remove ${item.name} from wishlist`}
                        className="h-9 w-9 rounded-full text-destructive hover:bg-destructive/10 hover:text-destructive"
                        onClick={() => toggleWishlist(item, true)}
                        disabled={isBusy}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>

                      <Button
                        size="sm"
                        aria-label={`Add ${item.name} to cart`}
                        className="h-9 rounded-full px-4"
                        onClick={() => handleAddToCart(item)}
                        disabled={isBusy || isOutOfStock}
                      >
                        {isBusy ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <>
                            <ShoppingCart className="mr-2 h-4 w-4" />
                            Add
                          </>
                        )}
                      </Button>
                    </div>
                  </Card>
                </li>
              );
            })}
          </ul>

          <div className="lg:col-span-1">
            <Card className="sticky top-24 rounded-2xl border-border p-6">
              <h2 className="text-lg font-bold tracking-tight">Move to cart</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                {inStock.length > 0
                  ? `${inStock.length} ${
                      inStock.length === 1 ? "item is" : "items are"
                    } available to add.`
                  : "None of your saved items are in stock right now."}
              </p>

              <Button
                className="mt-5 h-12 w-full rounded-xl text-base font-semibold"
                onClick={handleAddAllToCart}
                disabled={isAddingAllToCart || inStock.length === 0}
              >
                {isAddingAllToCart ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Adding…
                  </>
                ) : (
                  "Add all to cart"
                )}
              </Button>

              {outOfStockCount > 0 && (
                <p className="mt-3 text-center text-xs text-muted-foreground">
                  Skipping {outOfStockCount} out-of-stock{" "}
                  {outOfStockCount === 1 ? "item" : "items"}.
                </p>
              )}
            </Card>
          </div>
        </div>
      )}
    </PageShell>
  );
};

export default WishlistPage;
