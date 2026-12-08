"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import Image from "next/image";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import {
  Star,
  ShoppingCart,
  Heart,
  Minus,
  Plus,
  ChevronRight,
  Share2,
  Loader2,
  CheckCircle2,
  PackageX,
  Phone,
  MessageCircle,
  Truck,
  RotateCcw,
  Banknote,
  ZoomIn,
  ChevronLeft,
  CreditCard,
  Shield,
  BadgeCheck,
} from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import ImageModal from "@/components/others/Imagemodal";
import { cartItemKey, useCartWithSession } from "@/lib/cartStore";
import { useWishlistWithSession } from "@/lib/wishlistStore";
import { useSession } from "next-auth/react";
import { toast } from "react-toastify";
import ReviewForm from "@/components/others/ReviewFrom";
import { useRouter, usePathname } from "next/navigation";
import { parseOptions } from "@/lib/product-options";
import { RETURN_WINDOW_DAYS, SUPPORT_PHONE, SUPPORT_WHATSAPP } from "@/lib/site";
import {
  ColorOptions,
  SizeOptions,
  QuantityStepper,
} from "@/components/productCard/VariantSelector";

// "Only N left" appears at or below this stock level.
const LOW_STOCK_AT = 5;

/* ─── tiny helpers ─────────────────────────────────────────────────── */
const priceFormatted = (n) =>
  typeof n === "number" ? n.toLocaleString("en-BD") : n;
const formatDate = (iso) => {
  try {
    return new Date(iso).toLocaleDateString("en-BD", {
      year: "numeric",
      month: "short",
      day: "numeric",
    });
  } catch {
    return iso;
  }
};

/* ─── Star row ─────────────────────────────────────────────────────── */
function StarRow({ rating = 0, size = "sm" }) {
  const sz = size === "sm" ? "size-3.5" : "size-4";
  return (
    <div className="flex items-center gap-0.5">
      {[...Array(5)].map((_, i) => {
        // How much of this star the rating fills: none, part of it, or all.
        // A 4.5 average shows a real half star rather than a faded whole one.
        const fill = Math.min(1, Math.max(0, rating - i));
        return (
          <span key={i} className={`relative inline-flex ${sz}`}>
            <Star className={`${sz} fill-muted text-border`} />
            {fill > 0 && (
              <span
                className="absolute inset-y-0 left-0 overflow-hidden"
                style={{ width: `${fill * 100}%` }}
              >
                <Star className={`${sz} fill-rating text-rating`} />
              </span>
            )}
          </span>
        );
      })}
    </div>
  );
}

/* ─── Rating bar ───────────────────────────────────────────────────── */
function RatingBar({ label, count, total }) {
  const pct = total > 0 ? Math.round((count / total) * 100) : 0;
  return (
    <div className="flex items-center gap-3 text-sm">
      <span className="w-4 shrink-0 tabular-nums text-muted-foreground">{label}</span>
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
        <div
          className="h-full rounded-full bg-rating transition-[width]"
          style={{ width: `${pct}%` }}
        />
      </div>
      <span className="w-6 shrink-0 text-right text-xs tabular-nums text-muted-foreground">
        {count}
      </span>
    </div>
  );
}

/* ══════════════════════════════════════════════════════════════════════
   MAIN COMPONENT
══════════════════════════════════════════════════════════════════════ */
export default function SingleProductDetail({ productData }) {
  /* stores */
  const {
    cartItems,
    addToCart,
    updateCartItemQuantity,
    hasLoaded: cartLoaded,
  } = useCartWithSession();
  const { wishlist, toggleWishlist } = useWishlistWithSession();
  const { data: session, status } = useSession();
  const isLoggedIn = status === "authenticated";
  const userId = session?.user?.id;

  /* image state */
  // Main image first, then the gallery, without duplicates.
  const allImages = [
    ...new Set(
      [productData?.mainImage, ...(productData?.images || []).map((i) => i.url)].filter(Boolean)
    ),
  ];

  const [activeImg, setActiveImg] = useState(0);
  const [isImageModalOpen, setIsImageModalOpen] = useState(false);
  const [modalIndex, setModalIndex] = useState(0);
  // The lightbox shows either the product gallery or one review's photos.
  const [modalImages, setModalImages] = useState(null);
  const openLightbox = (images, index) => {
    setModalImages(images);
    setModalIndex(index);
    setIsImageModalOpen(true);
  };

  /* variant state */
  const availableColors = parseOptions(productData?.availableColors);
  const availableSizes = parseOptions(productData?.availableSizes);

  const [selectedColor, setSelectedColor] = useState(
    availableColors[0] || null
  );
  const [selectedSize, setSelectedSize] = useState(availableSizes[0] || null);

  /* cart / wishlist */
  const itemIdentifier = `${productData.id}-${selectedSize || "no-size"}-${
    selectedColor || "no-color"
  }`;
  const currentCartItem = cartItems.find((it) => it.id === itemIdentifier);
  // The cart loads after the first paint. Claiming "not in cart" before it
  // has means the add buttons render first and are then replaced by links to
  // /cart and /checkout in the same place, so a press meant to add the
  // product navigates away instead. Nothing is offered until the cart is in.
  const isInCart = cartLoaded && !!currentCartItem;
  const isWishlisted = wishlist.some((it) => it.id === productData.id);
  const quantity = currentCartItem?.quantity || 1;
  const isUpdating = currentCartItem?.isUpdating || false;

  const router = useRouter();
  const pathname = usePathname();
  const loginHref = `/auth/login?callbackUrl=${encodeURIComponent(pathname || "/")}`;
  const inStock = (productData.stockAmount ?? 0) > 0;
  const [isAdding, setIsAdding] = useState(false);
  const [isBuying, setIsBuying] = useState(false);
  const [wishlistBusy, setWishlistBusy] = useState(false);
  // Quantity chosen before adding to the cart.
  const [desiredQty, setDesiredQty] = useState(1);

  /* reviews */
  const reviewsData = productData?.reviews || [];
  const reviewsCount = reviewsData.length;
  const totalRating = reviewsData.reduce((s, r) => s + (r.rating || 0), 0);
  const averageRating =
    reviewsCount > 0 ? (totalRating / reviewsCount).toFixed(1) : 0;
  const [reviewsToShow, setReviewsToShow] = useState(6);
  const [activeTab, setActiveTab] = useState("details");

  // rating distribution
  const ratingDist = [5, 4, 3, 2, 1].map((n) => ({
    label: n,
    count: reviewsData.filter((r) => r.rating === n).length,
  }));


  /* ── actions ── */
  // Returns true when the selection is complete and the item can be added.
  const validateSelection = () => {
    // No sign-in needed to fill a cart; checkout asks for it.
    if (!inStock) { toast.warn("This product is sold out."); return false; }
    if (availableSizes.length > 0 && !selectedSize) { toast.warn("Please select a size."); return false; }
    if (availableColors.length > 0 && !selectedColor) { toast.warn("Please select a color."); return false; }
    return true;
  };

  const handleAddToCart = async () => {
    if (!validateSelection()) return;
    setIsAdding(true);
    try {
      await addToCart(productData.id, desiredQty, selectedSize, selectedColor);
      setDesiredQty(1);
    } finally {
      setIsAdding(false);
    }
  };

  // Adds the selection (if not already in the cart) and goes to checkout.
  const handleBuyNow = async () => {
    if (!validateSelection()) return;
    setIsBuying(true);
    try {
      const ok = isInCart
        ? true
        : await addToCart(productData.id, desiredQty, selectedSize, selectedColor, { silent: true });
      // Check out this item only; the rest of the cart is left as it is.
      if (ok) {
        router.push(
          `/checkout?buy=${encodeURIComponent(cartItemKey(productData.id, selectedSize, selectedColor))}`
        );
      }
    } finally {
      setIsBuying(false);
    }
  };

  const handleUpdateQuantity = async (newQty) => {
    if (!currentCartItem || newQty < 1) return;
    await updateCartItemQuantity(currentCartItem.dbItemId, newQty, currentCartItem.id);
  };

  const handleToggleWishlist = async () => {
    if (!isLoggedIn) {
      toast.info("Please log in to save items.");
      router.push(loginHref);
      return;
    }
    setWishlistBusy(true);
    const ok = await toggleWishlist(productData, isWishlisted);
    setWishlistBusy(false);
    if (ok) toast.success(isWishlisted ? "Removed from wishlist." : "Added to wishlist!");
    else toast.error("Could not update your wishlist. Please try again.");
  };

  const handleShare = async () => {
    try {
      if (navigator.share) {
        await navigator.share({ title: productData.name, text: productData.shortdescription, url: window.location.href });
      } else {
        await navigator.clipboard.writeText(window.location.href);
        toast.info("Link copied to clipboard.");
      }
    } catch { toast.error("Could not share."); }
  };

  const addButtonDisabled = isAdding || isBuying || !inStock || !cartLoaded;

  const discountPct = productData.discount > 0
    ? productData.discount
    : productData.oldPrice > 0 && productData.price > 0
    ? Math.round(((productData.oldPrice - productData.price) / productData.oldPrice) * 100)
    : 0;

  // A "was" price is only shown when it is really higher than the price.
  const hasSale = Number(productData.oldPrice) > Number(productData.price);
  const savings = hasSale ? productData.oldPrice - productData.price : 0;
  const lowStock = inStock && productData.stockAmount <= LOW_STOCK_AT;
  const categoryHref = productData.category?.slug
    ? `/category/${encodeURIComponent(productData.category.slug)}`
    : null;

  // Facts shown in the specification table (only the ones that are filled in).
  const specs = [
    ["Brand", productData.brand],
    ["SKU", productData.sku],
    ["Category", productData.category?.name],
    ["Colours", availableColors.join(", ")],
    ["Sizes", availableSizes.join(", ")],
    ["Availability", inStock ? "In stock" : "Out of stock"],
    ["Return", `${RETURN_WINDOW_DAYS}-day return`],
  ].filter(([, value]) => Boolean(value));

  const openReviews = () => {
    setActiveTab("reviews");
    document.getElementById("product-info")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  // Phone: once the main buttons scroll out of view, a compact buy bar
  // stays above the bottom navigation.
  const actionsRef = useRef(null);
  const [showStickyBar, setShowStickyBar] = useState(false);
  useEffect(() => {
    const node = actionsRef.current;
    if (!node || typeof IntersectionObserver === "undefined") return undefined;
    const observer = new IntersectionObserver(
      ([entry]) => setShowStickyBar(!entry.isIntersecting && entry.boundingClientRect.top < 0),
      { threshold: 0 }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  /* ── keyboard nav for gallery ── */
  const handleKeyGallery = useCallback(
    (e) => {
      if (e.key === "ArrowLeft") setActiveImg((p) => Math.max(0, p - 1));
      if (e.key === "ArrowRight") setActiveImg((p) => Math.min(allImages.length - 1, p + 1));
    },
    [allImages.length]
  );

  /* ══ RENDER ══ */
  return (
    <div className="bg-background">
      {/* ── Breadcrumb ── */}
      <div className="border-b border-border">
        <div className="mx-auto max-w-7xl px-4 py-3 sm:px-6 lg:px-8">
          <nav aria-label="Breadcrumb">
            <ol className="flex items-center gap-1.5 overflow-x-auto whitespace-nowrap text-xs text-muted-foreground">
              <li><Link href="/" className="hover:text-primary transition-colors">Home</Link></li>
              <li aria-hidden="true"><ChevronRight className="size-3 shrink-0 text-muted-foreground" /></li>
              {categoryHref ? (
                <li>
                  <Link href={categoryHref} className="hover:text-primary transition-colors">
                    {productData.category.name}
                  </Link>
                </li>
              ) : (
                <li><Link href="/allproducts" className="hover:text-primary transition-colors">Shop</Link></li>
              )}
              <li aria-hidden="true"><ChevronRight className="size-3 shrink-0 text-muted-foreground" /></li>
              <li aria-current="page" className="max-w-[180px] truncate font-medium text-foreground sm:max-w-xs" title={productData.name}>
                {productData.name}
              </li>
            </ol>
          </nav>
        </div>
      </div>

      {/* ── Main grid ── */}
      <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8 lg:py-10">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8">

          {/* ════ LEFT: Gallery ════ */}
          <div className="lg:col-span-6 xl:col-span-5">
            <div className="overflow-hidden rounded-xl border border-border">
              {/* Main image */}
              <div
                className="relative w-full aspect-square overflow-hidden cursor-zoom-in group"
                onClick={() => openLightbox(allImages, activeImg)}
                onKeyDown={handleKeyGallery}
                tabIndex={0}
                aria-label="Product image, press arrow keys to navigate"
              >
                {allImages[activeImg] ? (
                  // key remounts the <Image> on every thumbnail/arrow click,
                  // which is what gives @starting-style something to
                  // transition from — without it React just swaps the src
                  // attribute on the same node and there is no "start" state
                  // to fade in from. Fast and subtle: this is clicked
                  // several times in one visit while browsing photos, not a
                  // rare entrance, so it stays in the near-imperceptible tier.
                  <Image
                    key={activeImg}
                    src={allImages[activeImg]}
                    alt={`${productData.name} — image ${activeImg + 1}`}
                    fill
                    priority
                    className="object-contain transition-opacity duration-150 ease-out starting:opacity-0"
                    sizes="(max-width: 1024px) 100vw, 45vw"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-muted-foreground text-sm">
                    No image
                  </div>
                )}

                {/* Badges */}
                <div className="absolute top-3 left-3 flex flex-col gap-1.5">
                  {productData.stockAmount <= 0 && (
                    <span className="rounded-md bg-foreground px-2 py-0.5 text-[11px] font-medium text-background">
                      Sold out
                    </span>
                  )}
                </div>

                {/* Zoom hint */}
                <div className="absolute bottom-3 right-3 rounded-full bg-foreground/60 p-1.5 text-background opacity-0 transition-opacity group-hover:opacity-100">
                  <ZoomIn className="size-4" />
                </div>

                {/* Arrow navigation */}
                {allImages.length > 1 && (
                  <>
                    <button
                      onClick={(e) => { e.stopPropagation(); setActiveImg((p) => Math.max(0, p - 1)); }}
                      disabled={activeImg === 0}
                      className="absolute left-3 top-1/2 flex size-8 -translate-y-1/2 items-center justify-center rounded-full border border-border bg-background/90 transition-colors hover:bg-background disabled:opacity-30"
                      aria-label="Previous image"
                    >
                      <ChevronLeft className="size-4 text-muted-foreground" />
                    </button>
                    <button
                      onClick={(e) => { e.stopPropagation(); setActiveImg((p) => Math.min(allImages.length - 1, p + 1)); }}
                      disabled={activeImg === allImages.length - 1}
                      className="absolute right-3 top-1/2 flex size-8 -translate-y-1/2 items-center justify-center rounded-full border border-border bg-background/90 transition-colors hover:bg-background disabled:opacity-30"
                      aria-label="Next image"
                    >
                      <ChevronRight className="size-4 text-muted-foreground" />
                    </button>
                  </>
                )}
              </div>

              {/* Thumbnails */}
              {allImages.length > 1 && (
                <div className="flex gap-2 overflow-x-auto border-t border-border p-3">
                  {allImages.map((url, idx) => (
                    <button
                      key={idx}
                      onClick={() => setActiveImg(idx)}
                      aria-label={`View image ${idx + 1}`}
                      className={`relative size-16 shrink-0 overflow-hidden rounded-md border transition-colors ${
                        activeImg === idx
                          ? "border-foreground"
                          : "border-border opacity-70 hover:opacity-100"
                      }`}
                    >
                      <Image src={url} alt={`${productData.name} — thumbnail ${idx + 1}`} fill className="object-cover" sizes="64px" />
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Trust badges — desktop only */}
            <div className="mt-4 hidden divide-x divide-border rounded-xl border border-border lg:grid lg:grid-cols-3">
              {[
                { icon: Shield, label: "Secure payment", sub: "Fully protected" },
                { icon: BadgeCheck, label: "Genuine product", sub: "Quality assured" },
                { icon: RotateCcw, label: "Easy returns", sub: `${RETURN_WINDOW_DAYS} day policy` },
              ].map(({ icon: Icon, label, sub }) => (
                <div key={label} className="flex items-center gap-3 p-4">
                  <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
                  <div className="min-w-0">
                    <p className="text-[13px] font-medium">{label}</p>
                    <p className="text-xs text-muted-foreground">{sub}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* ════ RIGHT: Purchase panel ════ */}
          <div className="lg:col-span-6 xl:col-span-7">
            <div className="rounded-xl border border-border p-5 lg:p-6">

              {/* Category pill */}
              {categoryHref && (
                <Link
                  href={categoryHref}
                  className="mb-3 inline-block text-xs text-muted-foreground underline underline-offset-2 transition-colors hover:text-foreground"
                >
                  {productData.category.name}
                </Link>
              )}

              {/* Product name */}
              <h1 className="text-2xl font-medium leading-snug tracking-[-0.01em]">
                {productData.name}
              </h1>

              {/* Brand, rating, SKU */}
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 mt-3 text-sm">
                {productData.brand && (
                  <span className="text-muted-foreground">
                    Brand <span className="text-foreground">{productData.brand}</span>
                  </span>
                )}
                {reviewsCount > 0 ? (
                  <button
                    type="button"
                    onClick={openReviews}
                    className="flex items-center gap-2 transition-opacity hover:opacity-80"
                    aria-label={`Rated ${averageRating} out of 5 from ${reviewsCount} reviews. Read reviews`}
                  >
                    <StarRow rating={parseFloat(averageRating)} />
                    <span className="tabular-nums text-foreground">{averageRating}</span>
                    <span className="tabular-nums text-muted-foreground underline-offset-2 hover:underline">
                      ({reviewsCount} {reviewsCount === 1 ? "review" : "reviews"})
                    </span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={openReviews}
                    className="text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground"
                  >
                    Be the first to review
                  </button>
                )}
                {productData.sku && (
                  <span className="text-xs tabular-nums text-muted-foreground sm:ml-auto">SKU {productData.sku}</span>
                )}
              </div>

              {/* Divider */}
              <div className="my-4 border-t border-border" />

              {/* Price block */}
              <div className="flex flex-wrap items-end gap-x-3 gap-y-1">
                <span className="text-3xl font-medium tabular-nums tracking-[-0.01em]">
                  ৳{priceFormatted(productData.price)}
                </span>
                {hasSale && (
                  <span className="mb-1 text-sm tabular-nums text-muted-foreground line-through">
                    <span className="sr-only">Regular price </span>৳{priceFormatted(productData.oldPrice)}
                  </span>
                )}
                {hasSale && discountPct > 0 && (
                  <span className="mb-1 text-sm tabular-nums text-destructive">
                    {"−"}{discountPct}%, save ৳{priceFormatted(savings)}
                  </span>
                )}
              </div>
              <p className="mt-2 text-[13px] text-muted-foreground">Delivery is added at checkout</p>

              {/* Stock badge */}
              <div className="mt-3">
                {lowStock ? (
                  <span className="inline-flex items-center gap-2 text-[13px] tabular-nums text-foreground">
                    <CheckCircle2 className="size-4 text-muted-foreground" />
                    Only {productData.stockAmount} left
                  </span>
                ) : inStock ? (
                  <span className="inline-flex items-center gap-2 text-[13px] text-muted-foreground">
                    <CheckCircle2 className="size-4" />
                    In stock
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-2 text-[13px] text-destructive">
                    <PackageX className="size-4" />
                    Out of stock
                  </span>
                )}
              </div>

              {/* Short description */}
              {productData.shortdescription && (
                <p className="mt-4 whitespace-pre-line text-sm leading-relaxed text-muted-foreground">
                  {productData.shortdescription}
                </p>
              )}

              <div className="my-5 border-t border-border" />

              {/* Variant selectors */}
              <ColorOptions
                colors={availableColors}
                value={selectedColor}
                onChange={setSelectedColor}
              />
              <SizeOptions
                sizes={availableSizes}
                value={selectedSize}
                onChange={setSelectedSize}
              />

              {/* ── Cart actions ── */}
              {inStock && cartLoaded && !isInCart && (
                <div className="mb-3 flex items-center gap-3">
                  <span className="text-sm text-muted-foreground">Quantity</span>
                  <QuantityStepper
                    value={desiredQty}
                    onChange={setDesiredQty}
                    max={productData.stockAmount}
                    disabled={isAdding || isBuying}
                  />
                </div>
              )}
              <div ref={actionsRef} className="flex items-stretch gap-3 mt-2">
                {!inStock ? (
                  <Button disabled variant="outline" className="h-11 flex-1 text-sm font-medium">
                    Sold out
                  </Button>
                ) : isInCart ? (
                  <div className="flex h-11 flex-1 items-center justify-between rounded-md border border-border px-2">
                    <button
                      onClick={() => handleUpdateQuantity(quantity - 1)}
                      disabled={quantity <= 1}
                      className="flex size-8 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-40"
                      aria-label="Decrease quantity"
                    >
                      <Minus className="size-4" />
                    </button>
                    <span className="text-sm tabular-nums" aria-live="polite">
                      {isUpdating ? (
                        <Loader2 className="mx-auto size-4 animate-spin" />
                      ) : (
                        <>{quantity} in cart</>
                      )}
                    </span>
                    <button
                      onClick={() => handleUpdateQuantity(quantity + 1)}
                      disabled={quantity >= productData.stockAmount}
                      className="flex size-8 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-40"
                      aria-label="Increase quantity"
                    >
                      <Plus className="size-4" />
                    </button>
                  </div>
                ) : (
                  <Button
                    onClick={handleAddToCart}
                    disabled={addButtonDisabled}
                    className="h-11 flex-1 gap-2 text-sm font-medium"
                  >
                    {isAdding ? (
                      <><Loader2 className="size-4 animate-spin" /> Adding</>
                    ) : (
                      <><ShoppingCart className="size-4" /> Add to cart</>
                    )}
                  </Button>
                )}

                <button
                  onClick={handleToggleWishlist}
                  disabled={wishlistBusy}
                  aria-pressed={isWishlisted}
                  aria-label={isWishlisted ? "Remove from wishlist" : "Add to wishlist"}
                  className={`flex size-11 items-center justify-center rounded-md border transition-colors ${
                    isWishlisted
                      ? "border-foreground/30 bg-muted text-foreground"
                      : "border-border text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <Heart className={`size-4 ${isWishlisted ? "fill-wishlist text-wishlist" : ""}`} />
                </button>

                <button
                  onClick={handleShare}
                  aria-label="Share product"
                  className="flex size-11 items-center justify-center rounded-md border border-border text-muted-foreground transition-colors hover:text-foreground"
                >
                  <Share2 className="size-4" />
                </button>
              </div>

              {/* Buy now / in-cart links */}
              {inStock && (
                isInCart ? (
                  <div className="grid grid-cols-2 gap-3 mt-3">
                    <Link href="/cart">
                      <Button variant="outline" className="h-11 w-full text-sm font-medium">
                        View cart
                      </Button>
                    </Link>
                    <Link href="/checkout">
                      <Button className="h-11 w-full text-sm font-medium">
                        Checkout
                      </Button>
                    </Link>
                  </div>
                ) : (
                  <Button
                    onClick={handleBuyNow}
                    disabled={isBuying || isAdding || !cartLoaded}
                    variant="outline"
                    className="mt-3 h-11 w-full gap-2 text-sm font-medium"
                  >
                    {isBuying ? (
                      <><Loader2 className="size-4 animate-spin" /> Processing</>
                    ) : (
                      <>Buy now</>
                    )}
                  </Button>
                )
              )}

              {!isLoggedIn && (
                <p className="mt-3 text-center text-[13px] text-muted-foreground">
                  No account needed to add to cart. <Link href={loginHref} className="text-foreground underline underline-offset-2">Log in</Link> to save items to your wishlist.
                </p>
              )}

              <div className="my-5 border-t border-border" />

              {/* Delivery / info strip */}
              <ul className="mb-5 space-y-2.5">
                {[
                  { icon: Truck, label: "Delivery in 2–5 days" },
                  { icon: Banknote, label: "Cash on delivery available" },
                  { icon: RotateCcw, label: `${RETURN_WINDOW_DAYS} day return` },
                ].map(({ icon: Icon, label }) => (
                  <li key={label} className="flex items-center gap-3 text-[13px] text-muted-foreground">
                    <Icon className="size-4 shrink-0" aria-hidden="true" />
                    {label}
                  </li>
                ))}
              </ul>

              {/* EMI */}
              <Link
                href={
                  isLoggedIn
                    ? `/loans/apply?slug=${encodeURIComponent(productData.slug)}`
                    : `/auth/login?callbackUrl=${encodeURIComponent(`/loans/apply?slug=${encodeURIComponent(productData.slug)}`)}`
                }
              >
                <Button variant="outline" className="mb-4 h-11 w-full gap-2 border-dashed text-sm font-medium">
                  <CreditCard className="size-4 text-muted-foreground" />
                  {isLoggedIn ? "Apply for EMI / Loan" : "Log in to apply for EMI / Loan"}
                </Button>
              </Link>

              {/* Support card */}
              <div className="rounded-xl border border-border p-4">
                <p className="text-sm font-medium">Need help</p>
                <p className="mt-0.5 text-[13px] tabular-nums text-muted-foreground">
                  Support is open 10:00 AM to 10:00 PM
                </p>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <a href={`tel:${SUPPORT_PHONE}`}>
                    <Button variant="outline" className="h-10 w-full gap-2 text-sm font-medium">
                      <Phone className="size-4 text-muted-foreground" /> Call
                    </Button>
                  </a>
                  <a href={`https://wa.me/${SUPPORT_WHATSAPP}`} target="_blank" rel="noopener noreferrer">
                    <Button variant="outline" className="h-10 w-full gap-2 text-sm font-medium">
                      <MessageCircle className="size-4 text-muted-foreground" /> WhatsApp
                    </Button>
                  </a>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* ════ TABS: Details + Reviews ════ */}
        <div id="product-info" className="mt-8 scroll-mt-28 overflow-hidden rounded-xl border border-border">
          {/* Tab bar */}
          <div className="flex border-b border-border" role="tablist" aria-label="Product information">
            {[
              { id: "details", label: "Product details" },
              { id: "reviews", label: reviewsCount ? `Reviews · ${reviewsCount}` : "Reviews" },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                id={`product-tab-${tab.id}`}
                aria-selected={activeTab === tab.id}
                aria-controls={`product-panel-${tab.id}`}
                onClick={() => setActiveTab(tab.id)}
                className={`flex-1 border-b-2 px-6 py-4 text-sm font-medium transition-colors sm:flex-none ${
                  activeTab === tab.id
                    ? "border-primary text-primary"
                    : "border-transparent text-muted-foreground hover:text-foreground"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="p-5 lg:p-8">
            {/* Both panels stay in the page (the inactive one is only hidden),
                so the description and the reviews are in the HTML that search
                engines read and match the review structured data. */}
            {/* ── Details tab ── */}
            {(
              <div
                id="product-panel-details"
                role="tabpanel"
                aria-labelledby="product-tab-details"
                hidden={activeTab !== "details"}
                // hidden flips display:none under the hood, so a plain
                // transition has nothing to animate from — transition-discrete
                // keeps the element paintable for one frame on either side of
                // that flip, which is what lets @starting-style apply.
                className="transition-discrete transition-opacity starting:opacity-0 duration-200 ease-out"
              >
                <h2 className="sr-only">{productData.name} details</h2>
                {productData.description && (
                  <div
                    className="
                      prose prose-sm max-w-none text-foreground
                      prose-headings:font-semibold prose-headings:text-foreground
                      prose-a:text-primary prose-img:rounded-xl
                      prose-ul:text-muted-foreground prose-li:my-0.5
                    "
                    dangerouslySetInnerHTML={{ __html: productData.description }}
                  />
                )}
                {specs.length > 0 && (
                  <section className="mt-8" aria-labelledby="product-specs-heading">
                    <h3 id="product-specs-heading" className="mb-3 text-base font-medium">
                      Specifications
                    </h3>
                    <dl className="grid grid-cols-1 gap-x-8 border-t border-border sm:grid-cols-2">
                      {specs.map(([label, value]) => (
                        <div key={label} className="flex justify-between gap-4 border-b border-border py-3 text-sm">
                          <dt className="text-muted-foreground">{label}</dt>
                          <dd className="text-right font-medium tabular-nums">{value}</dd>
                        </div>
                      ))}
                    </dl>
                  </section>
                )}
              </div>
            )}

            {/* ── Reviews tab ── */}
            {(
              <div
                id="product-panel-reviews"
                role="tabpanel"
                aria-labelledby="product-tab-reviews"
                hidden={activeTab !== "reviews"}
                className="transition-discrete transition-opacity starting:opacity-0 duration-200 ease-out"
              >
                <h2 className="mb-4 text-base font-medium">Customer reviews</h2>
                {/* Summary row */}
                {reviewsCount > 0 && (
                  <div className="mb-8 flex flex-col gap-8 border-b border-border pb-8 sm:flex-row">
                    {/* Big number */}
                    <div className="text-center sm:text-left">
                      <div className="text-5xl font-medium leading-none tabular-nums">{averageRating}</div>
                      <StarRow rating={parseFloat(averageRating)} size="lg" />
                      <p className="mt-1 text-sm tabular-nums text-muted-foreground">
                        {reviewsCount} {reviewsCount === 1 ? "review" : "reviews"}
                      </p>
                    </div>
                    {/* Bars */}
                    <div className="flex-1 space-y-2">
                      {ratingDist.map(({ label, count }) => (
                        <RatingBar key={label} label={label} count={count} total={reviewsCount} />
                      ))}
                    </div>
                  </div>
                )}

                {reviewsCount === 0 && (
                  <p className="mb-6 text-sm text-muted-foreground">
                    No reviews yet
                  </p>
                )}

                <ReviewForm productId={productData.id} userId={userId} />

                {/* Review cards */}
                {reviewsCount > 0 && (
                <div className="mt-8 grid grid-cols-1 md:grid-cols-2 gap-4">
                  {reviewsData.slice(0, reviewsToShow).map((review, idx) => (
                    <article
                      key={idx}
                      className="rounded-xl border border-border p-5"
                    >
                      <div className="flex items-start gap-3">
                        <Avatar className="h-9 w-9 shrink-0">
                          <AvatarImage src={review.user?.image} alt={review.user?.name || "User"} />
                          <AvatarFallback className="text-xs font-semibold bg-primary/10 text-primary">
                            {review.user?.name?.charAt(0)?.toUpperCase() || "U"}
                          </AvatarFallback>
                        </Avatar>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <h4 className="truncate text-sm font-medium">
                              {review.user?.name || "Anonymous"}
                            </h4>
                            <time className="shrink-0 text-xs tabular-nums text-muted-foreground">
                              {formatDate(review.createdAt)}
                            </time>
                          </div>
                          <div className="mt-1">
                            <StarRow rating={review.rating} />
                          </div>
                        </div>
                      </div>

                      {review.content && (
                        <p className="mt-3 text-sm leading-relaxed text-muted-foreground">{review.content}</p>
                      )}

                      {review.images?.length > 0 && (
                        <div className="flex gap-2 mt-3 flex-wrap">
                          {review.images.slice(0, 4).map((imgObj, i) => (
                            <button
                              key={i}
                              onClick={() => openLightbox(review.images.map((img) => img.url), i)}
                              className="relative w-16 h-16 rounded-lg overflow-hidden border border-border hover:border-primary transition"
                              aria-label={`Review image ${i + 1}`}
                            >
                              <Image src={imgObj.url} alt={`Customer photo ${i + 1} of ${productData.name}`} fill className="object-cover" sizes="64px" />
                              {i === 3 && review.images.length > 4 && (
                                <div className="absolute inset-0 bg-black/50 flex items-center justify-center text-white text-xs font-bold">
                                  +{review.images.length - 4}
                                </div>
                              )}
                            </button>
                          ))}
                        </div>
                      )}
                    </article>
                  ))}
                </div>
                )}

                {reviewsToShow < reviewsCount && (
                  <div className="mt-6 text-center">
                    <Button
                      variant="outline"
                      onClick={() => setReviewsToShow((p) => p + 6)}
                      className="px-8 rounded-xl"
                    >
                      Load More Reviews
                    </Button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Phone buy bar (sits above the bottom navigation).

          Always mounted rather than conditionally rendered, the same fix as
          the homepage's scroll-to-top button: a mount/unmount has no state
          to transition between, so it can only pop. invisible (not just
          opacity-0) takes it out of hit-testing and tab order while it's
          off-screen, translate-y-full moves it by its own height rather
          than a guessed pixel value, and 200ms keeps it from lagging behind
          the scroll that triggers it. */}
      <div
        aria-hidden={!showStickyBar}
        className={`md:hidden fixed bottom-14 inset-x-0 z-50 bg-white border-t border-border shadow-[0_-4px_16px_rgba(0,0,0,0.08)] px-3 py-2 flex items-center gap-2 transition-[opacity,transform] duration-200 ease-out ${
          showStickyBar ? "visible translate-y-0 opacity-100" : "invisible pointer-events-none translate-y-full opacity-0"
        }`}
      >
          <div className="min-w-0 flex-1">
            <p className="text-[11px] text-muted-foreground truncate">{productData.name}</p>
            <p className="text-base font-extrabold text-foreground leading-tight">
              ৳{priceFormatted(productData.price)}
            </p>
          </div>
          {!inStock ? (
            <Button disabled className="h-10 rounded-xl px-4 text-sm">Sold Out</Button>
          ) : isInCart ? (
            <Link href="/checkout">
              <Button className="h-10 rounded-xl px-5 text-sm">Checkout</Button>
            </Link>
          ) : (
            <>
              <Button
                variant="outline"
                onClick={handleAddToCart}
                disabled={addButtonDisabled}
                aria-label="Add to cart"
                className="h-10 w-10 p-0 rounded-xl border-primary text-primary"
              >
                {isAdding ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShoppingCart className="w-4 h-4" />}
              </Button>
              <Button
                onClick={handleBuyNow}
                disabled={isBuying || isAdding || !cartLoaded}
                className="h-10 rounded-xl px-5 text-sm font-semibold"
              >
                {isBuying ? <Loader2 className="w-4 h-4 animate-spin" /> : "Buy Now"}
              </Button>
            </>
          )}
      </div>

      {/* Image modal */}
      <ImageModal
        isOpen={isImageModalOpen}
        onClose={() => setIsImageModalOpen(false)}
        images={modalImages || allImages}
        initialIndex={modalIndex}
      />
    </div>
  );
}