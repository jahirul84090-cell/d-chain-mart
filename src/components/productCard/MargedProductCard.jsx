"use client";

import React, { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { ShoppingCart, Heart, Eye, Star, Check, Loader2, SlidersHorizontal } from "lucide-react";
import { useSession } from "next-auth/react";
import { usePathname, useRouter } from "next/navigation";
import { toast } from "react-toastify";
import { formatBDT } from "@/lib/format";
import { parseOptions } from "@/lib/product-options";
import useCartStore, { cartItemKey } from "@/lib/cartStore";
import { QuickViewModal } from "./QuickViewModal";
import { useWishlistWithSession } from "@/lib/wishlistStore";

const LOW_STOCK_AT = 5;

const averageOf = (reviews) => {
  if (!reviews?.length) return 0;
  return reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length;
};

// Width of one card inside a carousel row (two per row on phones).
const SLIDER_WIDTH =
  "flex-none m-1.5 sm:m-2 w-[calc(50%-0.75rem)] sm:w-[calc(33.333%-1rem)] md:w-[calc(25%-1rem)] lg:w-[calc(20%-1rem)]";

/**
 * The one product card used on every listing (home, shop, category,
 * related products).
 *
 * The main button does what it says: a product without colour/size options
 * goes straight into the cart; one with options opens the quick view so the
 * customer can choose first.
 */
const MergedProductCard = ({ product, tags, isSlider = false, layout = "grid" }) => {
  const isList = layout === "list" && !isSlider;
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [isAdding, setIsAdding] = useState(false);
  // True only for an add the customer just made here. Without it every card
  // on the page whose product is already in the cart would pop its tick on
  // load, which turns a confirmation into decoration.
  const [justAdded, setJustAdded] = useState(false);

  const { wishlist, toggleWishlist, isToggling } = useWishlistWithSession();
  const { status } = useSession();
  const router = useRouter();
  const pathname = usePathname();

  // Narrow store subscriptions: a card only re-renders when its own cart
  // state changes, not on every cart update.
  const addToCart = useCartStore((state) => state.addToCart);
  // The cart arrives after the first paint. Until it has, the card does not
  // know whether this product is already in it, and assuming it is not put
  // an "Add to cart" button exactly where the link to /cart was about to
  // appear: the press meant to add the product opened the cart instead.
  const cartLoaded = useCartStore((state) => state.hasLoaded);
  const hasOptions =
    parseOptions(product.availableColors).length > 0 ||
    parseOptions(product.availableSizes).length > 0;
  const plainKey = cartItemKey(product.id, null, null);
  const isInCart = useCartStore(
    (state) => state.hasLoaded && state.cartItems.some((item) => item.id === plainKey)
  );

  const isSoldOut = (product.stockAmount ?? 0) <= 0;
  const lowStock = !isSoldOut && product.stockAmount <= LOW_STOCK_AT;
  const onSale = Number(product.oldPrice) > Number(product.price);
  const discount =
    product.discount > 0
      ? Math.round(product.discount)
      : onSale
      ? Math.round(((product.oldPrice - product.price) / product.oldPrice) * 100)
      : 0;

  const isWishlisted = wishlist.some(
    (item) => item.id === product.id || item.slug === product.slug
  );

  // Listing data carries either the reviews or a precomputed rating.
  const reviewCount = product.reviews?.length || 0;
  const averageRating = reviewCount ? averageOf(product.reviews) : Number(product.rating) || 0;

  const cardImage = product.mainImage || product?.images?.[0]?.url || "/placeholder.png";
  const productHref = `/${product.slug}`;

  const handleToggleWishlist = async (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (status !== "authenticated") {
      toast.info("Please log in to save items to your wishlist.");
      router.push(`/auth/login?callbackUrl=${encodeURIComponent(pathname || "/")}`);
      return;
    }
    const ok = await toggleWishlist(product, isWishlisted);
    if (ok) toast.success(isWishlisted ? "Removed from wishlist." : "Added to wishlist!");
    else toast.error("Could not update your wishlist.");
  };

  const handleAdd = async () => {
    if (hasOptions) {
      setIsDialogOpen(true);
      return;
    }
    setIsAdding(true);
    try {
      await addToCart(product.id, 1, null, null);
      setJustAdded(true);
    } finally {
      setIsAdding(false);
    }
  };

  // Both are needed in two places: over the picture in the grid, and in the
  // row itself in the list, where the thumbnail is too small to cover.
  const wishlistButton = (
    <button
      type="button"
      aria-label={isWishlisted ? `Remove ${product.name} from wishlist` : `Add ${product.name} to wishlist`}
      aria-pressed={isWishlisted}
      onClick={handleToggleWishlist}
      disabled={isToggling}
      className="flex size-9 items-center justify-center rounded-full border border-border bg-background/95 text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50"
    >
      <Heart className={`size-4 ${isWishlisted ? "fill-wishlist text-wishlist" : ""}`} />
    </button>
  );

  const quickViewIconButton = (
    <button
      type="button"
      aria-label={`Quick view ${product.name}`}
      onClick={() => setIsDialogOpen(true)}
      className="flex size-9 items-center justify-center rounded-full border border-border bg-background/95 text-muted-foreground transition-colors hover:text-foreground"
    >
      <Eye className="size-4" />
    </button>
  );

  return (
    <>
      <article
        /* Hover: the card lifts 4px and the picture grows 5%, both on the
           same 200ms so they read as one gesture rather than two. 300ms was
           slow enough to trail the pointer across a grid. `transition-all`
           became the named list — it was also animating the border radius
           and padding on every hover. Tailwind 4 already wraps `hover:` in
           (hover: hover), so none of this fires on a tap. */
        className={`group relative flex overflow-hidden rounded-xl border border-border bg-card transition-[border-color,box-shadow,transform] duration-200 ease-out hover:border-foreground/20 motion-safe:hover:-translate-y-1 motion-safe:hover:shadow-lg ${
          isList ? "flex-row" : "flex-col"
        } ${isSlider ? SLIDER_WIDTH : "w-full"}`}
      >
        {/* Image */}
        <div className={`relative aspect-square bg-muted ${isList ? "w-24 shrink-0 sm:w-28" : "w-full"}`}>
          <Link href={productHref} aria-label={product.name} className="absolute inset-0">
            <Image
              src={cardImage}
              alt={product.name}
              fill
              className={`object-contain p-3 transition-transform duration-200 ease-out motion-safe:group-hover:scale-105 ${isSoldOut ? "opacity-60" : ""}`}
              sizes={
                isSlider
                  ? "(max-width: 640px) 50vw, (max-width: 768px) 33vw, (max-width: 1024px) 25vw, 20vw"
                  : "(max-width: 768px) 50vw, (max-width: 1024px) 33vw, 20vw"
              }
            />
          </Link>

          {/* One badge, for the state that changes how you can buy it.
              A price cut is told by the price line instead. */}
          {(isSoldOut || tags) && (
            <span
              className={`pointer-events-none absolute left-2 top-2 rounded-md px-2 py-0.5 text-[11px] font-medium ${
                isSoldOut
                  ? "bg-foreground text-background"
                  : "border border-border bg-background/95 text-foreground"
              }`}
            >
              {isSoldOut ? "Sold out" : tags}
            </span>
          )}

          {/* In the grid the picture is big enough to carry both: the wishlist
              in the corner and quick view along the bottom. Both are always
              there, so they work on a phone, where there is no hover. */}
          {!isList && (
            <>
              <div className="absolute right-2 top-2">{wishlistButton}</div>
              <button
                type="button"
                onClick={() => setIsDialogOpen(true)}
                className="absolute inset-x-0 bottom-2 mx-auto flex h-8 w-fit items-center gap-1.5 rounded-md border border-border bg-background/95 px-3 text-xs font-medium text-foreground transition-colors hover:bg-muted"
              >
                <Eye className="size-3.5 text-muted-foreground" aria-hidden="true" />
                Quick view
              </button>
            </>
          )}
        </div>

        {/* Text. In the grid it stacks; in the list the details take the row
            and the price and action sit together at the end, so a wide row
            does not leave an empty band. */}
        <div
          className={`flex min-w-0 flex-1 p-4 ${
            isList
              ? "flex-col gap-4 sm:flex-row sm:items-center sm:gap-6"
              : "flex-col"
          }`}
        >
          <div className={isList ? "min-w-0 flex-1" : ""}>
            <Link href={productHref} className="block">
              <h3
                className={`text-sm font-medium leading-5 text-foreground transition-colors group-hover:text-primary ${
                  isList ? "line-clamp-2" : "line-clamp-2 min-h-10"
                }`}
              >
                {product.name}
              </h3>
            </Link>

            <div
              className={`mt-1 flex items-center gap-1 text-xs ${
                isList ? "" : "min-h-5"
              }`}
            >
              {averageRating > 0 ? (
                <span className="flex items-center gap-1" aria-label={`Rated ${averageRating.toFixed(1)} out of 5`}>
                  <Star className="size-3.5 fill-rating text-rating" aria-hidden="true" />
                  <span className="tabular-nums text-foreground">{averageRating.toFixed(1)}</span>
                  {reviewCount > 0 && (
                    <span className="tabular-nums text-muted-foreground">({reviewCount})</span>
                  )}
                </span>
              ) : lowStock ? (
                <span className="tabular-nums text-muted-foreground">
                  Only {product.stockAmount} left
                </span>
              ) : null}
            </div>
          </div>

          <div
            className={
              isList
                ? "flex shrink-0 flex-wrap items-center gap-x-4 gap-y-3 sm:gap-6"
                : "contents"
            }
          >
            {/* The price tag: what it costs, and under it what it cost and the
                cut. The second line is always reserved so cards keep one
                rhythm whether or not the product is on sale. */}
            <div className={isList ? "" : "mt-2"}>
              <div className="text-base font-medium tabular-nums text-foreground">
                {formatBDT(product.price)}
              </div>
              <div className="flex min-h-4 items-baseline gap-1.5 text-[11px] tabular-nums">
                {onSale && (
                  <>
                    <span className="text-muted-foreground line-through">
                      {formatBDT(product.oldPrice)}
                    </span>
                    {discount > 0 && (
                      <span className="text-destructive">
                        {"−"}
                        {discount}%
                      </span>
                    )}
                  </>
                )}
              </div>
            </div>

            {isList && (
              <div className="flex shrink-0 items-center gap-1.5">
                {wishlistButton}
                {quickViewIconButton}
              </div>
            )}

            <div className={isList ? "w-40 shrink-0" : "mt-auto pt-4"}>
              {isSoldOut ? (
                <Button asChild variant="outline" className="h-10 w-full text-sm">
                  <Link href={productHref}>View details</Link>
                </Button>
              ) : isInCart ? (
                <Button
                  asChild
                  variant="outline"
                  className="h-10 w-full gap-2 text-sm font-medium"
                >
                  <Link href="/cart">
                    {/* The tick is the receipt for the press. It grows in
                        from 0.6 rather than from nothing — 240ms is long
                        enough to catch the eye on a button the pointer has
                        already left. */}
                    <Check
                      className={`size-4 text-muted-foreground ${
                        justAdded ? "motion-safe:animate-[tick-in_240ms_var(--ease-out)]" : ""
                      }`}
                      aria-hidden="true"
                    />{" "}
                    In cart
                  </Link>
                </Button>
              ) : (
                <Button
                  type="button"
                  variant="outline"
                  onClick={handleAdd}
                  /* Quick view needs no cart; adding does. */
                  disabled={isAdding || (!cartLoaded && !hasOptions)}
                  className="h-10 w-full gap-2 text-sm font-medium"
                >
                  {isAdding ? (
                    <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  ) : hasOptions ? (
                    <SlidersHorizontal className="size-4" aria-hidden="true" />
                  ) : (
                    <ShoppingCart className="size-4" aria-hidden="true" />
                  )}
                  {hasOptions ? "Choose options" : "Add to cart"}
                </Button>
              )}
            </div>
          </div>
        </div>
      </article>

      {/* Quick view: only mounted while open */}
      {isDialogOpen && (
        <QuickViewModal
          product={product}
          isDialogOpen={isDialogOpen}
          setIsDialogOpen={setIsDialogOpen}
        />
      )}
    </>
  );
};

export default MergedProductCard;
