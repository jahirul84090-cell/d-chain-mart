// components/QuickViewModal.js
"use client";

import React, { useState, useEffect } from "react";
import Image from "next/image";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  ShoppingCart,
  Minus,
  Plus,
  Star,
  Facebook,
  X,
  Pin,
  Link as LinkIcon,
  ArrowRight,
  Check,
  Heart,
  Loader2,
} from "lucide-react";
import { cartItemKey, useCartWithSession } from "@/lib/cartStore";
import { useWishlistWithSession } from "@/lib/wishlistStore";
import { useSession, signIn } from "next-auth/react";
import { toast } from "react-toastify";
import { formatBDT } from "@/lib/format";
import { parseOptions } from "@/lib/product-options";
import { ColorOptions, SizeOptions } from "./VariantSelector";
import { useRouter, usePathname } from "next/navigation";

const calculateAverageRating = (reviews) => {
  if (!reviews || reviews.length === 0) {
    return 0;
  }
  const totalRating = reviews.reduce((sum, review) => sum + review.rating, 0);
  return parseFloat((totalRating / reviews.length).toFixed(1));
};

// The same stepper the cart uses: one bordered group, not two loose buttons.
const QuantitySelector = ({
  stockAmount,
  quantity,
  setQuantity,
  isUpdating,
}) => {
  const maxQuantity = stockAmount || 100;

  const handleQuantityChange = (delta) => {
    setQuantity((prev) => {
      const newQty = prev + delta;
      if (newQty < 1) return 1;
      if (newQty > maxQuantity) return maxQuantity;
      return newQty;
    });
  };

  const handleInputChange = (e) => {
    let newQty = parseInt(e.target.value, 10);
    if (isNaN(newQty) || newQty < 1) {
      newQty = 1;
    } else if (newQty > maxQuantity) {
      newQty = maxQuantity;
    }
    setQuantity(newQty);
  };

  const stepButton =
    "flex size-9 items-center justify-center text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-40";

  return (
    <div className="flex h-9 items-center overflow-hidden rounded-md border border-border">
      <button
        type="button"
        aria-label="Decrease quantity"
        onClick={() => handleQuantityChange(-1)}
        disabled={quantity <= 1 || isUpdating}
        className={stepButton}
      >
        <Minus className="size-4" />
      </button>

      {isUpdating ? (
        <div className="w-12 text-center">
          <Loader2 className="mx-auto size-4 animate-spin text-muted-foreground" />
        </div>
      ) : (
        <Input
          type="number"
          aria-label="Quantity"
          value={quantity}
          onChange={handleInputChange}
          min="1"
          max={maxQuantity}
          className="h-9 w-12 rounded-none border-0 bg-transparent p-0 text-center text-sm tabular-nums shadow-none focus-visible:ring-0 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
        />
      )}

      <button
        type="button"
        aria-label="Increase quantity"
        onClick={() => handleQuantityChange(1)}
        disabled={quantity >= maxQuantity || isUpdating}
        className={stepButton}
      >
        <Plus className="size-4" />
      </button>
    </div>
  );
};

const ProductShare = ({ productSlug, productName }) => {
  const productUrl =
    typeof window !== "undefined"
      ? `${window.location.origin}/${productSlug}`
      : `/${productSlug}`;

  const shareOptions = [
    {
      name: "Facebook",
      icon: Facebook,
      url: `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(
        productUrl
      )}`,
    },
    {
      name: "X",
      icon: X,
      url: `https://twitter.com/intent/tweet?url=${encodeURIComponent(
        productUrl
      )}&text=${encodeURIComponent(productName || "")}`,
    },
    {
      name: "Pinterest",
      icon: Pin,
      url: `https://pinterest.com/pin/create/button/?url=${encodeURIComponent(
        productUrl
      )}`,
    },
  ];

  const handleCopyLink = () => {
    if (typeof navigator !== "undefined") {
      navigator.clipboard.writeText(productUrl);
      toast.success("Link copied");
    }
  };

  const shareButton =
    "flex size-9 items-center justify-center rounded-full border border-border text-muted-foreground transition-colors hover:text-foreground";

  return (
    <div className="border-t border-border pt-4">
      <p className="text-xs text-muted-foreground">Share</p>
      <div className="mt-2 flex items-center gap-2">
        {shareOptions.map((option) => (
          <a
            key={option.name}
            href={option.url}
            target="_blank"
            rel="noopener noreferrer"
            className={shareButton}
            aria-label={`Share on ${option.name}`}
          >
            <option.icon className="size-4" />
          </a>
        ))}
        <button
          type="button"
          onClick={handleCopyLink}
          className={shareButton}
          aria-label="Copy product link"
        >
          <LinkIcon className="size-4" />
        </button>
      </div>
    </div>
  );
};

const QuickViewContent = ({ product, setIsDialogOpen }) => {
  const router = useRouter();
  const pathname = usePathname();

  const { data: session, status } = useSession();
  const isLoggedIn = status === "authenticated";
  const {
    cartItems,
    addToCart,
    updateCartItemQuantity,
    hasLoaded: cartLoaded,
  } = useCartWithSession();
  const { wishlist, toggleWishlist } = useWishlistWithSession();

  const availableSizes = parseOptions(product.availableSizes);
  const availableColors = parseOptions(product.availableColors);

  const [selectedColor, setSelectedColor] = useState(
    availableColors[0] || null
  );
  const [selectedSize, setSelectedSize] = useState(availableSizes[0] || null);
  const [localQuantity, setLocalQuantity] = useState(1);
  const [isAdding, setIsAdding] = useState(false);

  const itemIdentifier = `${product.id}-${selectedSize || "no-size"}-${
    selectedColor || "no-color"
  }`;
  const currentCartItem = cartItems.find((it) => it.id === itemIdentifier);
  // Not known until the cart has loaded; see the note in SingleProduct.
  const isInCart = cartLoaded && !!currentCartItem;
  const isWishlisted = wishlist.some((it) => it.id === product.id);

  const quantity = isInCart ? currentCartItem.quantity : localQuantity;
  const isUpdating = currentCartItem?.isUpdating || false;

  const isSoldOut = product.stockAmount <= 0;
  const averageRating = calculateAverageRating(product.reviews);
  const reviewCount = product.reviews ? product.reviews.length : 0;

  const isAddButtonDisabled =
    isSoldOut ||
    isAdding ||
    isInCart ||
    !cartLoaded ||
    (availableSizes.length > 0 && !selectedSize) ||
    (availableColors.length > 0 && !selectedColor);

  useEffect(() => {
    if (isInCart) {
      setLocalQuantity(currentCartItem.quantity);
    } else {
      if (localQuantity !== 1) setLocalQuantity(1);
    }
  }, [isInCart, currentCartItem?.quantity, currentCartItem?.id]);


  // Guests can add to the cart too; they sign in at checkout.
  const handleAddToCart = async () => {

    if (product.stockAmount <= 0) {
      toast.warn("This product is sold out");
      return;
    }
    if (availableSizes.length > 0 && !selectedSize) {
      toast.warn("Please select a size");
      return;
    }
    if (availableColors.length > 0 && !selectedColor) {
      toast.warn("Please select a colour");
      return;
    }

    setIsAdding(true);
    try {
      await addToCart(product.id, localQuantity, selectedSize, selectedColor);
    } finally {
      setIsAdding(false);
    }
  };

  const handleUpdateQuantity = async (newQty) => {
    if (!currentCartItem || newQty < 1 || newQty > product.stockAmount) return;
    if (newQty === currentCartItem.quantity) return;

    await updateCartItemQuantity(
      currentCartItem.dbItemId,
      newQty,
      currentCartItem.id
    );
  };

  const handleToggleWishlist = () => {
    if (!isLoggedIn) {
      toast.info("Please log in to use the wishlist");
      setIsDialogOpen(false);
      signIn(undefined, { callbackUrl: pathname });
      return;
    }
    toggleWishlist(product, isWishlisted).then((ok) => {
      if (ok) {
        toast.success(isWishlisted ? "Removed from your wishlist" : "Added to your wishlist");
      } else {
        toast.error("Could not update your wishlist");
      }
    });
  };

  const getQuantitySetter = () => {
    if (isInCart) {
      return (newQtyOrUpdater) => {
        let finalNewQty;

        if (typeof newQtyOrUpdater === "function") {
          finalNewQty = newQtyOrUpdater(quantity);
        } else {
          finalNewQty = newQtyOrUpdater;
        }

        const max = product.stockAmount || 100;
        finalNewQty = Math.max(1, Math.min(finalNewQty, max));

        setLocalQuantity(finalNewQty);

        if (finalNewQty !== currentCartItem.quantity) {
          handleUpdateQuantity(finalNewQty);
        }
      };
    } else {
      return setLocalQuantity;
    }
  };

  const handleBuyNow = async () => {

    if (product.stockAmount <= 0) {
      toast.warn("This product is sold out");
      return;
    }
    if (availableSizes.length > 0 && !selectedSize) {
      toast.warn("Please select a size");
      return;
    }
    if (availableColors.length > 0 && !selectedColor) {
      toast.warn("Please select a colour");
      return;
    }

    if (!isInCart) {
      setIsAdding(true);
      const ok = await addToCart(product.id, localQuantity, selectedSize, selectedColor, { silent: true });
      setIsAdding(false);
      if (!ok) return; // the error toast was already shown by the cart
    }

    setIsDialogOpen(false);
    // Check out this item only; the rest of the cart is left as it is.
    router.push(
      `/checkout?buy=${encodeURIComponent(cartItemKey(product.id, selectedSize, selectedColor))}`
    );
  };

  const {
    name,
    price,
    oldPrice,
    mainImage,
    slug,
    stockAmount,
    shortdescription,
  } = product;

  const onSale = Number(oldPrice) > Number(price);
  const discount =
    product.discount > 0
      ? Math.round(product.discount)
      : onSale
      ? Math.round(((oldPrice - price) / oldPrice) * 100)
      : 0;

  return (
    <div className="grid gap-6 p-5 sm:p-6 md:grid-cols-2 md:gap-8">
      {/* The picture is the one rich thing here; everything else stays quiet. */}
      {/* Square on a phone; on a wide dialog it fills the row so the details
          column does not leave a gap beside it. */}
      <div className="relative aspect-square overflow-hidden rounded-xl border border-border bg-muted md:aspect-auto md:min-h-[360px]">
        <Image
          src={mainImage || "/placeholder.png"}
          alt={name}
          fill
          className="object-contain p-4"
          sizes="(max-width: 768px) 90vw, 420px"
        />

        <button
          type="button"
          onClick={handleToggleWishlist}
          aria-label={isWishlisted ? "Remove from wishlist" : "Add to wishlist"}
          aria-pressed={isWishlisted}
          className="absolute right-3 top-3 flex size-9 items-center justify-center rounded-full border border-border bg-background/95 text-muted-foreground transition-colors hover:text-foreground"
        >
          <Heart className={`size-4 ${isWishlisted ? "fill-wishlist text-wishlist" : ""}`} />
        </button>
      </div>

      <div className="flex flex-col">
        <DialogTitle className="pr-8 text-xl font-medium leading-snug">
          {name}
        </DialogTitle>

        <div className="mt-2 flex items-center gap-2 text-[13px]">
          {averageRating > 0 ? (
            <>
              <Star className="size-3.5 fill-rating text-rating" aria-hidden="true" />
              <span className="tabular-nums text-foreground">{averageRating}</span>
              <span className="tabular-nums text-muted-foreground">
                {reviewCount} {reviewCount === 1 ? "review" : "reviews"}
              </span>
            </>
          ) : (
            <span className="text-muted-foreground">No reviews yet</span>
          )}
        </div>

        {/* Same price tag as the listing cards, so a figure reads the same
            wherever it appears. */}
        <div className="mt-4">
          <div className="text-2xl font-medium tabular-nums text-foreground">
            {formatBDT(price)}
          </div>
          <div className="flex min-h-4 items-baseline gap-2 text-xs tabular-nums">
            {onSale && (
              <>
                <span className="text-muted-foreground line-through">
                  {formatBDT(oldPrice)}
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

        {shortdescription && (
          <p className="mt-4 text-sm leading-relaxed text-muted-foreground">
            {shortdescription}
          </p>
        )}

        <p className="mt-3 text-[13px] tabular-nums">
          {isSoldOut ? (
            <span className="text-destructive">Sold out</span>
          ) : (
            <span className="text-muted-foreground">{stockAmount} in stock</span>
          )}
        </p>

        <div className="mt-5 border-t border-border pt-5">
          {!isSoldOut ? (
            <>
              <ColorOptions
                colors={availableColors}
                value={selectedColor}
                onChange={setSelectedColor}
                size="sm"
              />
              <SizeOptions
                sizes={availableSizes}
                value={selectedSize}
                onChange={setSelectedSize}
                size="sm"
              />

              <div className="flex items-center gap-4">
                <span className="text-sm text-muted-foreground">Quantity</span>
                <QuantitySelector
                  stockAmount={stockAmount}
                  quantity={quantity}
                  setQuantity={getQuantitySetter()}
                  isUpdating={isUpdating}
                />
              </div>

              <div className="mt-5 flex flex-col gap-2 sm:flex-row">
                <Button
                  className="h-11 flex-1 gap-2 text-sm font-medium"
                  disabled={isAddButtonDisabled}
                  onClick={handleAddToCart}
                >
                  {isAdding ? (
                    <>
                      <Loader2 className="size-4 animate-spin" />
                      Adding
                    </>
                  ) : isInCart ? (
                    <>
                      <Check className="size-4" />
                      In cart
                    </>
                  ) : (
                    <>
                      <ShoppingCart className="size-4" />
                      Add to cart
                    </>
                  )}
                </Button>

                <Button
                  variant="outline"
                  className="h-11 flex-1 text-sm font-medium"
                  disabled={isSoldOut || !cartLoaded}
                  onClick={handleBuyNow}
                >
                  Buy now
                </Button>
              </div>
            </>
          ) : (
            <Button asChild variant="outline" className="h-11 w-full text-sm">
              <Link href={`/${slug}`} onClick={() => setIsDialogOpen(false)}>
                View details
              </Link>
            </Button>
          )}
        </div>

        {!isSoldOut && (
          <Link
            href={`/${slug}`}
            onClick={() => setIsDialogOpen(false)}
            className="mt-4 inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
          >
            View full details
            <ArrowRight className="size-4" />
          </Link>
        )}

        <div className="mt-auto pt-6">
          <ProductShare productSlug={slug} productName={name} />

          {product.category?.name && (
            <p className="mt-4 text-xs text-muted-foreground">
              Category{" "}
              <span className="text-foreground">{product.category.name}</span>
            </p>
          )}
        </div>
      </div>
    </div>
  );
};

export const QuickViewModal = ({ product, isDialogOpen, setIsDialogOpen }) => {
  if (!product) return null;

  return (
    <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
      <DialogContent className="max-h-[90vh] w-[95vw] max-w-4xl gap-0 overflow-y-auto p-0 shadow-lg sm:max-w-4xl">
        <QuickViewContent
          product={product}
          setIsDialogOpen={setIsDialogOpen}
        />
      </DialogContent>
    </Dialog>
  );
};
