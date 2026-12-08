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
} from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import ImageModal from "@/components/others/Imagemodal";
import { useCartWithSession } from "@/lib/cartStore";
import useWishlistStore from "@/lib/wishlistStore";
import { useSession } from "next-auth/react";
import { toast } from "react-toastify";
import ReviewForm from "@/components/others/ReviewFrom";
import {
  SUPPORT_PHONE,
  SUPPORT_HOURS,
  HAS_SUPPORT_CONTACT,
  whatsappProductLink,
} from "@/lib/site-contact";

/* ─── tiny helpers ─────────────────────────────────────────────────── */
const priceFormatted = (n) =>
  typeof n === "number" ? n.toLocaleString("en-BD") : n;

/**
 * Category href.
 *
 * The fallback used to be `name.toLowerCase()`, which puts raw spaces in the URL
 * for any multi-word category ("Home Appliances" -> /category/home appliances).
 */
const categoryHref = (category) =>
  `/category/${
    category?.slug ||
    String(category?.name || "")
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
  }`;

/* ─── Colour option ────────────────────────────────────────────────────
 * Colours arrive as free text from a comma-separated admin field, so the list
 * mixes real CSS colours ("red", "#0a3d62") with product language ("Navy Blue",
 * "Off White"). The old control was a bare circle with
 * `style={{ backgroundColor: color }}` and no label, which failed twice over: an
 * unpaintable value rendered a transparent circle, and a genuinely white product
 * rendered white-on-white against a `border-white` ring. Either way the customer
 * got a row of blank circles with nothing to tell them apart.
 *
 * Two things fix it. The name is always shown, so the option is identifiable
 * whatever the swatch does — and for clothing "Navy" vs "Royal Blue" is
 * information a dot cannot carry anyway. And the dot keeps a class-based
 * background: an invalid inline `background-color` is discarded by the browser,
 * so the neutral fill and the ring stay visible underneath rather than
 * collapsing to nothing.
 *
 * No feature detection is involved, which also keeps this identical on the
 * server and after hydration.
 */
function ColorOption({ color, selected, onSelect }) {
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      aria-label={`Colour: ${color}`}
      className={`inline-flex items-center gap-2 h-10 pl-2 pr-3.5 rounded-xl border text-sm font-medium transition-all ${
        selected
          ? "border-primary bg-primary/5 text-primary shadow-sm"
          : "border-gray-200 bg-white text-gray-700 hover:border-gray-300"
      }`}
    >
      <span
        // bg-gray-100 is the fallback: it shows through whenever the inline
        // value is not a colour the browser accepts.
        className="w-5 h-5 rounded-full border border-black/10 bg-gray-100 shrink-0"
        style={{ backgroundColor: color }}
      />
      {color}
    </button>
  );
}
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
  const sz = size === "sm" ? "w-3.5 h-3.5" : "w-5 h-5";
  return (
    <div className="flex items-center gap-0.5">
      {[...Array(5)].map((_, i) => (
        <Star
          key={i}
          className={`${sz} transition-colors ${
            i < Math.floor(rating)
              ? "fill-amber-400 text-amber-400"
              : i < rating
              ? "fill-amber-200 text-amber-200"
              : "fill-gray-200 text-gray-200"
          }`}
        />
      ))}
    </div>
  );
}

/* ─── Rating bar ───────────────────────────────────────────────────── */
function RatingBar({ label, count, total }) {
  const pct = total > 0 ? Math.round((count / total) * 100) : 0;
  return (
    <div className="flex items-center gap-3 text-sm">
      <span className="w-4 text-gray-500 shrink-0">{label}</span>
      <div className="flex-1 h-1.5 bg-gray-100 rounded-full overflow-hidden">
        <div
          className="h-full bg-amber-400 rounded-full transition-all duration-500"
          style={{ width: `${pct}%` }}
        />
      </div>
      <span className="w-6 text-right text-gray-400 text-xs shrink-0">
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
  const { cartItems, addToCart, updateCartItemQuantity } = useCartWithSession();
  const { wishlist, toggleWishlist, fetchWishlist } = useWishlistStore();
  const { data: session, status } = useSession();
  const isLoggedIn = status === "authenticated";
  const userId = session?.user?.id;

  /* image state */
  const hasImages = productData?.images?.length > 0;
  const allImages = hasImages
    ? productData.images.map((i) => i.url).filter(Boolean)
    : productData?.mainImage
    ? [productData.mainImage]
    : [];

  const [activeImg, setActiveImg] = useState(0);
  const [isImageModalOpen, setIsImageModalOpen] = useState(false);
  const [modalIndex, setModalIndex] = useState(0);

  /**
   * Which set of images the lightbox is showing.
   *
   * The modal was always handed `allImages` — the product gallery — while the
   * review thumbnails set `modalIndex` to a position within *their own* image
   * list. Clicking the second photo on a review therefore opened product image
   * #2, and a review with more photos than the gallery opened nothing at all.
   * The source has to travel with the index.
   */
  const [modalImages, setModalImages] = useState([]);

  const openLightbox = useCallback((images, index) => {
    setModalImages(images);
    setModalIndex(index);
    setIsImageModalOpen(true);
  }, []);

  /* variant state */
  const availableColors = (productData?.availableColors || "")
    .split(",")
    .map((c) => c.trim())
    .filter(Boolean);
  const availableSizes = (productData?.availableSizes || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  const [selectedColor, setSelectedColor] = useState(
    availableColors[0] || null
  );
  const [selectedSize, setSelectedSize] = useState(availableSizes[0] || null);

  /* cart / wishlist */
  const itemIdentifier = `${productData.id}-${selectedSize || "no-size"}-${
    selectedColor || "no-color"
  }`;
  const currentCartItem = cartItems.find((it) => it.id === itemIdentifier);
  const isInCart = !!currentCartItem;
  const isWishlisted = wishlist.some((it) => it.id === productData.id);
  const quantity = currentCartItem?.quantity || 1;
  const isUpdating = currentCartItem?.isUpdating || false;

  const [isAdding, setIsAdding] = useState(false);

  /* reviews */
  const reviewsData = productData?.reviews || [];
  const reviewsCount = reviewsData.length;
  const totalRating = reviewsData.reduce((s, r) => s + (r.rating || 0), 0);
  const averageRating =
    reviewsCount > 0 ? (totalRating / reviewsCount).toFixed(1) : 0;
  const [reviewsToShow, setReviewsToShow] = useState(6);
  const [activeTab, setActiveTab] = useState("details");

  /**
   * The tab panel sits below the fold on most screens, so switching to the
   * reviews tab from the rating row has to bring it into view — otherwise the
   * click appears to do nothing.
   */
  const tabsRef = useRef(null);

  const showReviews = useCallback(() => {
    setActiveTab("reviews");
    tabsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, []);

  /** Prefilled with the product name, so support opens with context. */
  const whatsappLink = whatsappProductLink(productData?.name);

  // rating distribution
  const ratingDist = [5, 4, 3, 2, 1].map((n) => ({
    label: n,
    count: reviewsData.filter((r) => r.rating === n).length,
  }));

  useEffect(() => {
    if (isLoggedIn) fetchWishlist();
  }, [isLoggedIn, fetchWishlist]);

  /* ── actions ── */
  const handleAddToCart = async () => {
    if (!isLoggedIn) { toast.error("Please log in to add to cart."); return; }
    if (productData.stockAmount <= 0) { toast.warn("This product is sold out."); return; }
    if (availableSizes.length > 0 && !selectedSize) { toast.warn("Please select a size."); return; }
    if (availableColors.length > 0 && !selectedColor) { toast.warn("Please select a color."); return; }
    setIsAdding(true);
    try { await addToCart(productData.id, 1, selectedSize, selectedColor, {
      name: productData.name,
      price: productData.price,
      image: productData.mainImage,
      slug: productData.slug,
    }); }
    catch { toast.error("Failed to add to cart."); }
    finally { setIsAdding(false); }
  };

  const handleUpdateQuantity = async (newQty) => {
    if (!currentCartItem || newQty < 1) return;
    await updateCartItemQuantity(currentCartItem.dbItemId, newQty, currentCartItem.id);
  };

  const handleToggleWishlist = () => {
    if (!isLoggedIn) { toast.error("Please log in to add to wishlist."); return; }
    toggleWishlist(productData, isWishlisted);
    toast.success(isWishlisted ? "Removed from wishlist." : "Added to wishlist!");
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

  const addButtonDisabled =
    isAdding || !isLoggedIn || productData.stockAmount <= 0 ||
    (availableSizes.length > 0 && !selectedSize) ||
    (availableColors.length > 0 && !selectedColor);

  const discountPct = productData.discount > 0
    ? productData.discount
    : productData.oldPrice > 0 && productData.price > 0
    ? Math.round(((productData.oldPrice - productData.price) / productData.oldPrice) * 100)
    : 0;

  /* ── keyboard nav for gallery ── */
  const handleKeyGallery = useCallback(
    (e) => {
      if (e.key === "ArrowLeft") setActiveImg((p) => Math.max(0, p - 1));
      if (e.key === "ArrowRight") setActiveImg((p) => Math.min(allImages.length - 1, p + 1));

      // The container carries role="button", so a keyboard user expects Enter
      // and Space to do what a click does — open the lightbox.
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        openLightbox(allImages, activeImg);
      }
    },
    [allImages, activeImg, openLightbox]
  );

  /* ══ RENDER ══ */
  return (
    <div className="bg-gray-50 min-h-screen">
      {/* ── Breadcrumb ── */}
      <div className="bg-white border-b border-gray-100">
        <div className="container mx-auto px-4 py-3">
          <nav className="flex items-center gap-1.5 text-xs text-gray-500 overflow-x-auto whitespace-nowrap">
            <Link href="/" className="hover:text-primary transition-colors">Home</Link>
            <ChevronRight className="w-3 h-3 text-gray-300 shrink-0" />
            <Link href="/allproducts" className="hover:text-primary transition-colors">Shop</Link>
            <ChevronRight className="w-3 h-3 text-gray-300 shrink-0" />
            {productData.category?.name && (
              <>
                <Link
                  href={categoryHref(productData.category)}
                  className="hover:text-primary transition-colors"
                >
                  {productData.category.name}
                </Link>
                <ChevronRight className="w-3 h-3 text-gray-300 shrink-0" />
              </>
            )}
            <span className="text-gray-800 font-medium truncate max-w-[180px]" title={productData.name}>
              {productData.name}
            </span>
          </nav>
        </div>
      </div>

      {/* ── Main grid ── */}
      <div className="container mx-auto px-4 py-6 lg:py-10">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8">

          {/* ════ LEFT: Gallery ════
              The gallery *grows* with the viewport. It used to be
              `xl:col-span-5` against a `xl:col-span-7` buy panel, so the product
              photo shrank as the screen got wider while the panel stretched to
              ~700px — a full-width Add to Cart button and short text lines
              adrift in whitespace. */}
          <div className="lg:col-span-6 xl:col-span-7">
            <div className="bg-white rounded-2xl border border-gray-100 overflow-hidden shadow-sm">
              {/* Main image */}
              {/* role/tabIndex make this keyboard-reachable; the focus ring is
                  what makes that reachability visible. Without it the element
                  took focus silently and the arrow-key navigation announced in
                  aria-label was undiscoverable. */}
              <div
                className="relative w-full aspect-square overflow-hidden cursor-zoom-in group outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-inset"
                onClick={() => openLightbox(allImages, activeImg)}
                onKeyDown={handleKeyGallery}
                role="button"
                tabIndex={0}
                aria-label="Product image. Press arrow keys to change image, Enter to zoom."
              >
                {allImages[activeImg] ? (
                  <Image
                    src={allImages[activeImg]}
                    alt={`${productData.name} — image ${activeImg + 1}`}
                    fill
                    priority
                    className="object-contain transition-transform duration-300 group-hover:scale-105"
                    sizes="(max-width: 1024px) 100vw, 45vw"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-gray-300 text-sm">
                    No image
                  </div>
                )}

                {/* Badges */}
                <div className="absolute top-3 left-3 flex flex-col gap-1.5">
                  {discountPct > 0 && (
                    <span className="bg-red-500 text-white text-xs font-bold px-2.5 py-1 rounded-full shadow-sm">
                      -{discountPct}%
                    </span>
                  )}
                  {productData.stockAmount <= 0 && (
                    <span className="bg-gray-700 text-white text-xs font-semibold px-2.5 py-1 rounded-full shadow-sm">
                      Sold Out
                    </span>
                  )}
                </div>

                {/* Zoom hint */}
                <div className="absolute bottom-3 right-3 bg-black/40 text-white rounded-full p-1.5 opacity-0 group-hover:opacity-100 transition-opacity">
                  <ZoomIn className="w-4 h-4" />
                </div>

                {/* Arrow navigation */}
                {allImages.length > 1 && (
                  <>
                    <button
                      onClick={(e) => { e.stopPropagation(); setActiveImg((p) => Math.max(0, p - 1)); }}
                      disabled={activeImg === 0}
                      className="absolute left-3 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-white/80 border border-gray-200 flex items-center justify-center shadow-sm disabled:opacity-30 hover:bg-white transition"
                      aria-label="Previous image"
                    >
                      <ChevronLeft className="w-4 h-4 text-gray-700" />
                    </button>
                    <button
                      onClick={(e) => { e.stopPropagation(); setActiveImg((p) => Math.min(allImages.length - 1, p + 1)); }}
                      disabled={activeImg === allImages.length - 1}
                      className="absolute right-3 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-white/80 border border-gray-200 flex items-center justify-center shadow-sm disabled:opacity-30 hover:bg-white transition"
                      aria-label="Next image"
                    >
                      <ChevronRight className="w-4 h-4 text-gray-700" />
                    </button>
                  </>
                )}
              </div>

              {/* Thumbnails */}
              {allImages.length > 1 && (
                <div className="flex gap-2 p-3 border-t border-gray-100 overflow-x-auto">
                  {allImages.map((url, idx) => (
                    <button
                      key={url || idx}
                      onClick={() => setActiveImg(idx)}
                      aria-label={`View image ${idx + 1}`}
                      className={`relative shrink-0 w-16 h-16 rounded-xl overflow-hidden border-2 bg-white transition-all ${
                        activeImg === idx
                          ? "border-primary shadow-sm scale-105"
                          : "border-transparent opacity-60 hover:opacity-100 hover:border-gray-200"
                      }`}
                    >
                      {/* object-contain, matching the main image. With
                          object-cover the thumbnail cropped what the main view
                          letterboxes, so the two disagreed about the product. */}
                      <Image src={url} alt={`thumb ${idx + 1}`} fill className="object-contain p-1" sizes="64px" />
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* The desktop-only trust badge row that used to sit here was a
                near-duplicate of the delivery strip in the buy panel: both were
                3-up icon cards, both visible at once on desktop, and both
                promised a 7-day return. One statement of each promise carries
                more weight than two competing ones. The delivery strip kept the
                slot because it says something concrete about *this* order. */}
          </div>

          {/* ════ RIGHT: Purchase panel ════ */}
          {/* Sticky on desktop: the price, variant pickers and Add to Cart used
              to scroll away as soon as the customer reached the details and
              reviews, leaving no way to buy without scrolling back up.
              `self-start` is required — a grid item is stretched to the row
              height by default, and a full-height box has nothing to scroll
              within, so `sticky` would silently do nothing. */}
          <div className="lg:col-span-6 xl:col-span-5 lg:sticky lg:top-24 lg:self-start">
            <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5 lg:p-7">

              {/* Category pill */}
              {productData.category?.name && (
                <Link
                  href={categoryHref(productData.category)}
                  className="inline-block text-xs font-semibold text-primary bg-primary/8 px-3 py-1 rounded-full mb-3 hover:bg-primary/15 transition-colors"
                >
                  {productData.category.name}
                </Link>
              )}

              {/* Product name — the largest element in the panel. It was
                  text-xl/2xl while the review average further down was text-6xl,
                  so the biggest thing on the page was a number, not the thing
                  being sold. */}
              <h1 className="text-2xl lg:text-3xl font-bold text-gray-900 leading-snug">
                {productData.name}
              </h1>

              {/* Rating row.
                  The "SKU" that used to sit here was the last six characters of
                  a UUID — not a stock code, not searchable by staff, and not
                  quotable by a customer on the phone. Removed rather than
                  reworded; when a real SKU column exists it belongs here. */}
              {reviewsCount > 0 ? (
                <button
                  type="button"
                  onClick={showReviews}
                  className="flex items-center gap-2 mt-3 group"
                >
                  <StarRow rating={parseFloat(averageRating)} />
                  <span className="text-sm font-semibold text-gray-800">{averageRating}</span>
                  <span className="text-sm text-gray-400 group-hover:text-primary group-hover:underline transition-colors">
                    ({reviewsCount} {reviewsCount === 1 ? "review" : "reviews"})
                  </span>
                </button>
              ) : (
                <p className="mt-3 text-sm text-gray-400">No reviews yet</p>
              )}

              {/* Divider. gray-50 (#f9fafb) on a white card is invisible, so the
                  three section breaks in this panel did not render at all and
                  price, variants and actions ran together as one block. */}
              <div className="border-t border-gray-100 my-4" />

              {/* Price block */}
              <div className="flex items-end gap-3">
                <span className="text-3xl lg:text-4xl font-extrabold text-gray-900 tracking-tight">
                  ৳{priceFormatted(productData.price)}
                </span>
                {productData.oldPrice > 0 && (
                  <span className="text-base text-gray-400 line-through mb-1">
                    ৳{priceFormatted(productData.oldPrice)}
                  </span>
                )}
                {discountPct > 0 && (
                  <span className="mb-1 ml-1 inline-flex items-center bg-red-50 text-red-600 text-xs font-bold px-2.5 py-1 rounded-full">
                    Save {discountPct}%
                  </span>
                )}
              </div>

              {/* Stock badge */}
              <div className="mt-3">
                {productData.stockAmount > 0 ? (
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-green-700 bg-green-50 border border-green-100 px-3 py-1.5 rounded-full">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    In Stock · {productData.stockAmount} units available
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-600 bg-red-50 border border-red-100 px-3 py-1.5 rounded-full">
                    <PackageX className="w-3.5 h-3.5" />
                    Out of Stock
                  </span>
                )}
              </div>

              {/* Short description */}
              {productData.shortdescription && (
                <p className="mt-4 text-sm text-gray-600 leading-relaxed line-clamp-3">
                  {productData.shortdescription}
                </p>
              )}

              <div className="border-t border-gray-100 my-5" />

              {/* Color selector */}
              {availableColors.length > 0 && (
                <div className="mb-5">
                  <div className="flex items-center justify-between mb-2.5">
                    <span className="text-sm font-semibold text-gray-800">Colour</span>
                  </div>
                  {/* The selected value is no longer echoed on the right: each
                      option now carries its own name, so repeating it was one
                      more thing to read and one more thing to keep in sync. */}
                  <div className="flex gap-2 flex-wrap">
                    {availableColors.map((color) => (
                      <ColorOption
                        key={color}
                        color={color}
                        selected={selectedColor === color}
                        onSelect={() => setSelectedColor(color)}
                      />
                    ))}
                  </div>
                </div>
              )}

              {/* Size selector */}
              {availableSizes.length > 0 && (
                <div className="mb-5">
                  <div className="flex items-center justify-between mb-2.5">
                    <span className="text-sm font-semibold text-gray-800">Size</span>
                    <span className="text-sm text-gray-400">{selectedSize || "—"}</span>
                  </div>
                  <div className="flex gap-2 flex-wrap">
                    {availableSizes.map((size) => (
                      <button
                        key={size}
                        onClick={() => setSelectedSize(size)}
                        className={`min-w-[44px] h-10 px-3 rounded-xl text-sm font-semibold border transition-all ${
                          selectedSize === size
                            ? "bg-primary text-white border-primary shadow-sm"
                            : "bg-white text-gray-700 border-gray-200 hover:border-primary hover:text-primary"
                        }`}
                      >
                        {size}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* ── Cart actions ── */}
              <div className="flex items-stretch gap-3 mt-2">
                {productData.stockAmount <= 0 ? (
                  <Button disabled className="flex-1 h-12 text-base rounded-xl opacity-60">
                    Sold Out
                  </Button>
                ) : isInCart ? (
                  <div className="flex-1 flex items-center justify-between bg-gray-50 border border-gray-200 rounded-xl px-3 h-12">
                    <button
                      onClick={() => handleUpdateQuantity(quantity - 1)}
                      disabled={isUpdating || quantity <= 1}
                      className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-gray-200 disabled:opacity-40 transition"
                      aria-label="Decrease quantity"
                    >
                      <Minus className="w-4 h-4" />
                    </button>
                    <span className="text-base font-bold w-10 text-center">
                      {isUpdating ? <Loader2 className="w-4 h-4 animate-spin mx-auto" /> : quantity}
                    </span>
                    <button
                      onClick={() => handleUpdateQuantity(quantity + 1)}
                      disabled={isUpdating || quantity >= productData.stockAmount}
                      className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-gray-200 disabled:opacity-40 transition"
                      aria-label="Increase quantity"
                    >
                      <Plus className="w-4 h-4" />
                    </button>
                  </div>
                ) : (
                  <Button
                    onClick={handleAddToCart}
                    disabled={addButtonDisabled}
                    className="flex-1 h-12 text-base font-semibold rounded-xl gap-2 transition-all active:scale-[0.98]"
                  >
                    {isAdding ? (
                      <><Loader2 className="w-4 h-4 animate-spin" /> Adding…</>
                    ) : (
                      <><ShoppingCart className="w-4 h-4" /> Add to Cart</>
                    )}
                  </Button>
                )}

                <button
                  onClick={handleToggleWishlist}
                  aria-label={isWishlisted ? "Remove from wishlist" : "Add to wishlist"}
                  className={`w-12 h-12 rounded-xl border flex items-center justify-center transition-all hover:scale-105 active:scale-95 ${
                    isWishlisted
                      ? "bg-red-50 border-red-200 text-red-500"
                      : "bg-white border-gray-200 text-gray-500 hover:border-red-200 hover:text-red-400"
                  }`}
                >
                  <Heart className={`w-5 h-5 ${isWishlisted ? "fill-current" : ""}`} />
                </button>

                <button
                  onClick={handleShare}
                  aria-label="Share product"
                  className="w-12 h-12 rounded-xl border border-gray-200 bg-white flex items-center justify-center text-gray-500 hover:border-gray-300 hover:text-gray-700 transition-all hover:scale-105 active:scale-95"
                >
                  <Share2 className="w-5 h-5" />
                </button>
              </div>

              {/* In-cart quick links */}
              {isInCart && (
                <div className="grid grid-cols-2 gap-3 mt-3">
                  <Link href="/cart">
                    <Button variant="outline" className="w-full h-11 rounded-xl text-sm">
                      View Cart
                    </Button>
                  </Link>
                  <Link href="/checkout">
                    <Button className="w-full h-11 rounded-xl text-sm">
                      Checkout
                    </Button>
                  </Link>
                </div>
              )}

              {!isLoggedIn && (
                <p className="text-center mt-3 text-xs text-gray-400">
                  <Link href="/auth/login" className="text-primary font-medium hover:underline">Log in</Link> to add to cart or wishlist.
                </p>
              )}

              <div className="border-t border-gray-100 my-5" />

              {/* Delivery / info strip */}
              <div className="grid grid-cols-3 gap-2 mb-5">
                {[
                  { icon: Truck, label: "Fast Delivery", sub: "2–5 Days" },
                  { icon: Banknote, label: "Cash on Delivery", sub: "Available" },
                  { icon: RotateCcw, label: "7 Day Return", sub: "Easy Process" },
                ].map(({ icon: Icon, label, sub }) => (
                  <div key={label} className="bg-gray-50 rounded-xl p-3 text-center">
                    <Icon className="w-5 h-5 text-primary mx-auto mb-1" />
                    <p className="text-[11px] font-semibold text-gray-800">{label}</p>
                    <p className="text-[10px] text-gray-400">{sub}</p>
                  </div>
                ))}
              </div>

              {/* EMI / loan.
                  Logged out, this used to render `className="… disabled …"` — the
                  word `disabled` sitting in the class string rather than as a
                  prop. The button was fully enabled, undimmed and wrapped in
                  nothing, so it looked live and did nothing when clicked, at the
                  exact moment a customer had decided to finance the purchase.
                  It now goes to login and returns here afterwards. */}
              <Button
                asChild
                variant="outline"
                className="w-full h-11 rounded-xl text-sm gap-2 mb-4 border-dashed"
              >
                <Link
                  href={
                    isLoggedIn
                      ? `/loans/apply?slug=${productData.slug}`
                      : `/auth/login?callbackUrl=${encodeURIComponent(
                          `/loans/apply?slug=${productData.slug}`
                        )}`
                  }
                >
                  <CreditCard className="w-4 h-4" />
                  Apply for EMI / Loan
                </Link>
              </Button>

              {/* Support card.
                  Rendered only when a real number is configured. The numbers
                  were hardcoded placeholders (tel:+8801XXXXXXXXX) — a customer
                  who taps one gets a failed call and concludes the store is
                  broken, which is strictly worse than not offering the button.
                  See lib/site-contact.js. */}
              {HAS_SUPPORT_CONTACT && (
                <div className="rounded-xl bg-gradient-to-r from-green-50 to-emerald-50 border border-green-100 p-4">
                  <p className="text-sm font-semibold text-gray-800">Need help?</p>
                  <p className="text-xs text-gray-500 mt-0.5">{SUPPORT_HOURS}</p>
                  <div
                    className={`grid gap-2 mt-3 ${
                      SUPPORT_PHONE && whatsappLink ? "grid-cols-2" : "grid-cols-1"
                    }`}
                  >
                    {SUPPORT_PHONE && (
                      <Button
                        asChild
                        variant="outline"
                        className="w-full h-10 rounded-xl text-xs gap-1.5 bg-white"
                      >
                        <a href={`tel:${SUPPORT_PHONE}`}>
                          <Phone className="w-3.5 h-3.5" /> Call Now
                        </a>
                      </Button>
                    )}
                    {whatsappLink && (
                      <Button
                        asChild
                        className="w-full h-10 rounded-xl text-xs gap-1.5 bg-green-500 hover:bg-green-600 text-white border-0"
                      >
                        <a href={whatsappLink} target="_blank" rel="noopener noreferrer">
                          <MessageCircle className="w-3.5 h-3.5" /> WhatsApp
                        </a>
                      </Button>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* ════ TABS: Details + Reviews ════ */}
        <div
          ref={tabsRef}
          className="mt-8 bg-white rounded-2xl border border-gray-100 shadow-sm overflow-hidden scroll-mt-24"
        >
          {/* Tab bar */}
          <div className="flex border-b border-gray-100">
            {[
              { id: "details", label: "Product Details" },
              { id: "reviews", label: `Reviews (${reviewsCount})` },
            ].map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`flex-1 sm:flex-none px-6 py-4 text-sm font-semibold transition-all border-b-2 ${
                  activeTab === tab.id
                    ? "border-primary text-primary"
                    : "border-transparent text-gray-500 hover:text-gray-800"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="p-5 lg:p-8">
            {/* ── Details tab ── */}
            {activeTab === "details" && (
              <div
                className="
                  prose prose-sm max-w-none text-gray-700
                  prose-headings:font-semibold prose-headings:text-gray-900
                  prose-a:text-primary prose-img:rounded-xl
                  prose-ul:text-gray-600 prose-li:my-0.5
                "
                dangerouslySetInnerHTML={{ __html: productData.description }}
              />
            )}

            {/* ── Reviews tab ── */}
            {activeTab === "reviews" && (
              <div>
                {/* Summary row */}
                {reviewsCount > 0 && (
                  <div className="flex flex-col sm:flex-row gap-8 mb-8 pb-8 border-b border-gray-100">
                    {/* Big number */}
                    <div className="text-center sm:text-left">
                      {/* text-4xl, not text-6xl. At 6xl this number was the
                          largest thing on the entire page — larger than the
                          product name and the price. */}
                      <div className="text-4xl font-extrabold text-gray-900 leading-none">{averageRating}</div>
                      <div className="mt-2">
                        <StarRow rating={parseFloat(averageRating)} size="lg" />
                      </div>
                      <p className="text-sm text-gray-400 mt-1">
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

                <ReviewForm productId={productData.id} userId={userId} />

                {/* Review cards */}
                <div className="mt-6 grid grid-cols-1 md:grid-cols-2 gap-4">
                  {reviewsData.slice(0, reviewsToShow).map((review, idx) => (
                    <article
                      key={review.id || idx}
                      className="bg-gray-50 border border-gray-100 rounded-xl p-5 hover:border-gray-200 transition"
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
                            <h4 className="text-sm font-semibold text-gray-900 truncate">
                              {review.user?.name || "Anonymous"}
                            </h4>
                            <time className="text-xs text-gray-400 shrink-0">
                              {formatDate(review.createdAt)}
                            </time>
                          </div>
                          <div className="mt-1">
                            <StarRow rating={review.rating} />
                          </div>
                        </div>
                      </div>

                      {review.content && (
                        <p className="text-sm text-gray-700 mt-3 leading-relaxed">{review.content}</p>
                      )}

                      {review.images?.length > 0 && (
                        <div className="flex gap-2 mt-3 flex-wrap">
                          {review.images.slice(0, 4).map((imgObj, i) => (
                            <button
                              key={imgObj.url || i}
                              // The reviewer's own photos, not the product
                              // gallery — see openLightbox.
                              onClick={() =>
                                openLightbox(
                                  review.images.map((img) => img.url).filter(Boolean),
                                  i
                                )
                              }
                              className="relative w-16 h-16 rounded-lg overflow-hidden border border-gray-200 hover:border-primary transition"
                              aria-label={`Review image ${i + 1}`}
                            >
                              <Image src={imgObj.url} alt={`review image ${i + 1}`} fill className="object-cover" sizes="64px" />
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

                {reviewsCount === 0 && (
                  <div className="text-center py-12 text-gray-400">
                    <Star className="w-10 h-10 mx-auto mb-3 text-gray-200" />
                    <p className="text-sm font-medium">No reviews yet</p>
                    <p className="text-xs mt-1">Be the first to review this product.</p>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ════ Mobile sticky buy bar ════
          On a phone the buy panel scrolls out of view after roughly a screen and
          a half and never comes back — the customer reaches the reviews, decides
          to buy, and has to scroll back up to do it. Desktop now keeps the panel
          sticky; this is the same guarantee for mobile, where most of this
          store's traffic is.

          `lg:hidden` so it never doubles up with the sticky panel. The page gets
          matching bottom padding below so the bar cannot cover the last of the
          content. */}
      <div className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur border-t border-gray-200 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-[0_-4px_16px_rgba(0,0,0,0.06)]">
        <div className="flex items-center gap-3">
          <div className="min-w-0">
            <div className="text-lg font-extrabold text-gray-900 leading-none">
              ৳{priceFormatted(productData.price)}
            </div>
            {productData.oldPrice > 0 && (
              <div className="text-xs text-gray-400 line-through mt-0.5">
                ৳{priceFormatted(productData.oldPrice)}
              </div>
            )}
          </div>

          {productData.stockAmount <= 0 ? (
            <Button disabled className="flex-1 h-12 rounded-xl opacity-60">
              Sold Out
            </Button>
          ) : isInCart ? (
            // Already in the basket: the useful action is no longer "add", it is
            // "go and pay".
            <Button asChild className="flex-1 h-12 rounded-xl gap-2">
              <Link href="/checkout">
                <ShoppingCart className="w-4 h-4" />
                Checkout
              </Link>
            </Button>
          ) : (
            <Button
              onClick={handleAddToCart}
              disabled={addButtonDisabled}
              className="flex-1 h-12 rounded-xl font-semibold gap-2 active:scale-[0.98] transition-transform"
            >
              {isAdding ? (
                <><Loader2 className="w-4 h-4 animate-spin" /> Adding…</>
              ) : (
                <><ShoppingCart className="w-4 h-4" /> Add to Cart</>
              )}
            </Button>
          )}

          <button
            onClick={handleToggleWishlist}
            aria-label={isWishlisted ? "Remove from wishlist" : "Add to wishlist"}
            className={`w-12 h-12 shrink-0 rounded-xl border flex items-center justify-center transition-colors ${
              isWishlisted
                ? "bg-red-50 border-red-200 text-red-500"
                : "bg-white border-gray-200 text-gray-500"
            }`}
          >
            <Heart className={`w-5 h-5 ${isWishlisted ? "fill-current" : ""}`} />
          </button>
        </div>
      </div>

      {/* Clearance for the bar above. */}
      <div className="lg:hidden h-20" aria-hidden="true" />

      {/* Image modal */}
      <ImageModal
        isOpen={isImageModalOpen}
        onClose={() => setIsImageModalOpen(false)}
        images={modalImages}
        initialIndex={modalIndex}
      />
    </div>
  );
}