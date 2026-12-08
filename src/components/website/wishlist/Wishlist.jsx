"use client";

import { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Trash2, ShoppingCart, Loader2, Heart } from "lucide-react";
import Image from "next/image";
import useWishlistStore from "@/lib/wishlistStore";
import { useCartWithSession } from "@/lib/cartStore";
import { parseOptions } from "@/lib/product-options";
import { formatBDT } from "@/lib/format";
import { toast } from "react-toastify";
import ConfirmDialog from "@/components/others/ConfirmDialog";

// Products with sizes/colours need the shopper to choose on the product page.
const needsOptions = (item) =>
  parseOptions(item.availableSizes).length > 0 ||
  parseOptions(item.availableColors).length > 0;

const WishlistPage = () => {
  const [loadingItem, setLoadingItem] = useState(null);

  const wishlist = useWishlistStore((state) => state.wishlist);
  const hasLoaded = useWishlistStore((state) => state.hasLoaded);
  const isLoading = !hasLoaded;
  const error = useWishlistStore((state) => state.error);
  const fetchWishlist = useWishlistStore((state) => state.fetchWishlist);
  const toggleWishlist = useWishlistStore((state) => state.toggleWishlist);
  const isAddingAllToCart = useWishlistStore(
    (state) => state.isAddingAllToCart
  );
  const setIsAddingAllToCart = useWishlistStore(
    (state) => state.setIsAddingAllToCart
  );

  const { addToCart } = useCartWithSession();

  // Always show fresh prices and stock when the wishlist page opens.
  useEffect(() => {
    fetchWishlist({ force: true });
  }, [fetchWishlist]);

  const handleAddToCart = async (item) => {
    setLoadingItem(item.id);
    try {
      await addToCart(item.id, 1, null, null);
    } finally {
      setLoadingItem(null);
    }
  };

  const quickAddable = wishlist.filter(
    (item) => !item.isOutOfStock && !needsOptions(item)
  );

  // Adds every item that needs no size/colour choice, then removes those
  // items from the wishlist. Shows one summary message.
  const handleAddAllToCart = async () => {
    if (quickAddable.length === 0) return;
    setIsAddingAllToCart(true);
    let added = 0;
    try {
      for (const item of quickAddable) {
        const ok = await addToCart(item.id, 1, null, null, { silent: true });
        if (ok) {
          added += 1;
          await toggleWishlist(item, true);
        }
      }
    } finally {
      setIsAddingAllToCart(false);
    }
    const skipped = wishlist.length - added;
    if (added > 0) {
      toast.success(
        `${added} item${added === 1 ? "" : "s"} added to cart` +
          (skipped > 0 ? " — items needing a size or colour stay in your wishlist" : "")
      );
    } else {
      toast.error("Could not add items to your cart");
    }
  };

  if (isLoading) {
    return (
      <div className="flex min-h-[40vh] flex-col items-center justify-center gap-3" role="status">
        <Loader2 className="size-5 animate-spin text-muted-foreground" aria-hidden="true" />
        <span className="sr-only">Loading your wishlist</span>
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-md border border-border p-4 text-sm text-destructive" role="alert">
        We could not load your wishlist, please refresh the page
      </div>
    );
  }

  return (
    <div>
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-medium tracking-[-0.01em] sm:text-[28px]">
            Your wishlist
          </h1>
          <p className="mt-1 text-sm tabular-nums text-muted-foreground">
            {wishlist.length === 0 ? "No items yet" : `${wishlist.length} ${wishlist.length === 1 ? "item" : "items"}`}
          </p>
        </div>
        <Button asChild variant="ghost" className="h-9 px-3 text-muted-foreground hover:bg-muted hover:text-foreground">
          <Link href="/">Continue shopping</Link>
        </Button>
      </div>

      {wishlist.length === 0 ? (
        <Card className="gap-0 rounded-xl border-border py-0 shadow-none">
          <div className="flex min-h-[320px] flex-col items-center justify-center px-6 py-16 text-center">
            <div className="flex size-12 items-center justify-center rounded-full bg-muted">
              <Heart className="size-5 text-muted-foreground" />
            </div>
            <p className="mt-4 text-base font-medium">Your wishlist is empty</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Save things you like here for later
            </p>
            <Button asChild className="mt-6 h-11 px-6 text-[15px]">
              <Link href="/allproducts">Browse products</Link>
            </Button>
          </div>
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_360px] lg:items-start">
          <Card className="gap-0 overflow-hidden rounded-xl border-border py-0 shadow-none">
            <ul className="divide-y divide-border">
              {wishlist.map((item) => {
                const isOutOfStock = item.isOutOfStock || false;
                const isItemLoading = loadingItem === item.id;
                const href = `/${item.slug || "#"}`;

                return (
                  <li
                    key={item.id}
                    className={`flex gap-4 p-4 sm:gap-5 sm:p-5 ${isOutOfStock ? "opacity-60" : ""}`}
                  >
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
                          <Link href={href} className="transition-colors hover:text-primary">
                            {item.name}
                          </Link>
                        </h2>
                        <p className="mt-1 text-[13px] tabular-nums text-muted-foreground">
                          {formatBDT(item.price)}
                        </p>
                        {isOutOfStock && (
                          <p className="mt-1 text-[13px] text-destructive">Sold out</p>
                        )}
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        <ConfirmDialog
                          title="Remove from wishlist?"
                          description={`Remove "${item.name}" from your wishlist?`}
                          onConfirm={() => toggleWishlist(item, true)}
                          trigger={
                            <button
                              type="button"
                              aria-label={`Remove ${item.name} from wishlist`}
                              disabled={isItemLoading}
                              className="flex size-9 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive disabled:pointer-events-none disabled:opacity-40"
                            >
                              <Trash2 className="size-4" />
                            </button>
                          }
                        />

                        {isOutOfStock ? (
                          <Button disabled variant="outline" className="h-9 text-sm font-medium">
                            Sold out
                          </Button>
                        ) : needsOptions(item) ? (
                          <Button asChild variant="outline" className="h-9 text-sm font-medium">
                            <Link href={href}>Choose options</Link>
                          </Button>
                        ) : (
                          <Button
                            size="icon"
                            onClick={() => handleAddToCart(item)}
                            disabled={isItemLoading}
                            aria-label={`Add ${item.name} to cart`}
                            className="size-9"
                          >
                            {isItemLoading ? (
                              <Loader2 className="size-4 animate-spin" />
                            ) : (
                              <ShoppingCart className="size-4" />
                            )}
                          </Button>
                        )}
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          </Card>

          <div className="lg:sticky lg:top-[calc(var(--header-h)_+_1.5rem)]">
            <Card className="gap-0 overflow-hidden rounded-xl border-border py-0 shadow-none">
              <div className="p-5 sm:p-6">
                <Button
                  className="h-12 w-full text-[15px] font-medium shadow-none"
                  onClick={handleAddAllToCart}
                  disabled={isAddingAllToCart || quickAddable.length === 0}
                >
                  {isAddingAllToCart ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    "Add all to cart"
                  )}
                </Button>

                {quickAddable.length < wishlist.length && (
                  <p className="mt-3 text-[13px] leading-relaxed text-muted-foreground">
                    {wishlist.length - quickAddable.length} {wishlist.length - quickAddable.length === 1 ? "item needs" : "items need"} a size or colour, or is sold out, and will stay in your wishlist
                  </p>
                )}
              </div>
            </Card>
          </div>
        </div>
      )}
    </div>
  );
};

export default WishlistPage;
