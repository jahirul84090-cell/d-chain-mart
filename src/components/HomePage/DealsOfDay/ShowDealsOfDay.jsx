"use client";

import React, { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { Star, ShoppingCart, Plus, Minus, Loader2 } from "lucide-react";

import { parseOptions } from "@/lib/product-options";
import { formatBDT } from "@/lib/format";
import { useCartWithSession, cartItemKey } from "@/lib/cartStore";
import { ColorOptions, SizeOptions } from "@/components/productCard/VariantSelector";
import { Button } from "@/components/ui/button";
import SectionHeading from "@/components/others/SectionHeading";

const averageOf = (reviews) => {
  if (!reviews?.length) return 0;
  return reviews.reduce((sum, review) => sum + review.rating, 0) / reviews.length;
};

const Rating = ({ reviews }) => {
  const count = reviews?.length || 0;
  if (!count) return null;
  const average = averageOf(reviews);
  return (
    <div className="flex items-center gap-1 text-xs" aria-label={`Rated ${average.toFixed(1)} out of 5`}>
      <Star className="h-3.5 w-3.5 fill-rating text-rating" aria-hidden="true" />
      <span className="font-medium text-gray-700">{average.toFixed(1)}</span>
      <span className="text-gray-500">({count})</span>
    </div>
  );
};

const Price = ({ product, large = false }) => (
  <div className="flex flex-wrap items-baseline gap-x-2">
    <span className={`font-bold text-gray-900 ${large ? "text-2xl" : "text-base"}`}>
      {formatBDT(product.price)}
    </span>
    {Number(product.oldPrice) > Number(product.price) && (
      <span className={`text-gray-500 line-through ${large ? "text-base" : "text-xs"}`}>
        {formatBDT(product.oldPrice)}
      </span>
    )}
  </div>
);

const DiscountBadge = ({ product }) => {
  if ((product.stockAmount ?? 0) <= 0) {
    return (
      <span className="absolute left-3 top-3 z-10 rounded-md bg-gray-800 px-2 py-0.5 text-[11px] font-semibold text-white">
        Sold out
      </span>
    );
  }
  if (!(product.discount > 0)) return null;
  return (
    <span className="absolute left-3 top-3 z-10 rounded-md bg-red-600 px-2 py-0.5 text-[11px] font-bold text-white">
      -{Math.round(product.discount)}%
    </span>
  );
};

/* The main deal: options and add to cart right on the homepage. */
const FeaturedDeal = ({ product, cart, cartLoaded, onAdd, onUpdateQuantity }) => {
  const sizes = parseOptions(product.availableSizes);
  const colors = parseOptions(product.availableColors);
  const [selectedSize, setSelectedSize] = useState(sizes[0] || null);
  const [selectedColor, setSelectedColor] = useState(colors[0] || null);
  const [adding, setAdding] = useState(false);

  const key = cartItemKey(product.id, selectedSize, selectedColor);
  // Until the cart is in, whether this deal is already in it is unknown.
  const line = cartLoaded ? cart.find((item) => item.id === key) : null;
  const soldOut = (product.stockAmount ?? 0) <= 0;
  const lowStock = !soldOut && product.stockAmount <= 5;
  const href = `/${product.slug}`;

  const add = async () => {
    setAdding(true);
    try {
      await onAdd(product.id, 1, selectedSize, selectedColor);
    } finally {
      setAdding(false);
    }
  };

  return (
    <article className="relative grid overflow-hidden rounded-xl border border-gray-200 bg-white md:grid-cols-2">
      <DiscountBadge product={product} />
      <Link href={href} aria-label={product.name} className="relative block aspect-square bg-gray-50 md:aspect-auto md:min-h-80">
        <Image
          src={product.mainImage || "/placeholder.png"}
          alt={product.name}
          fill
          sizes="(max-width: 768px) 100vw, 420px"
          className="object-contain p-5"
        />
      </Link>

      <div className="flex flex-col p-5 md:p-6">
        <h3 className="line-clamp-2 text-lg font-semibold leading-snug text-gray-900 md:text-xl">
          <Link href={href} className="hover:text-primary">
            {product.name}
          </Link>
        </h3>
        <div className="mt-2">
          <Rating reviews={product.reviews} />
        </div>
        <div className="mt-3">
          <Price product={product} large />
        </div>
        {product.shortdescription && (
          <p className="mt-3 line-clamp-3 text-sm leading-6 text-gray-600">{product.shortdescription}</p>
        )}

        {(colors.length > 0 || sizes.length > 0) && (
          <div className="mt-4 space-y-2">
            <ColorOptions colors={colors} value={selectedColor} onChange={setSelectedColor} size="sm" />
            <SizeOptions sizes={sizes} value={selectedSize} onChange={setSelectedSize} size="sm" />
          </div>
        )}

        {lowStock && (
          <p className="mt-3 text-sm font-semibold text-amber-700">Only {product.stockAmount} left in stock</p>
        )}

        <div className="mt-auto flex flex-col gap-2 pt-5 sm:flex-row">
          {soldOut ? (
            <Button asChild variant="outline" className="h-11 flex-1 rounded-lg">
              <Link href={href}>View Details</Link>
            </Button>
          ) : line ? (
            <div className="flex h-11 flex-1 items-center justify-between rounded-lg border border-gray-300 px-1">
              <Button
                variant="ghost"
                size="icon"
                aria-label="Decrease quantity"
                onClick={() => onUpdateQuantity(line.dbItemId, line.quantity - 1, key)}
                disabled={line.isUpdating || line.quantity <= 1}
              >
                <Minus className="h-4 w-4" />
              </Button>
              <span className="text-sm font-semibold" aria-live="polite">
                {line.isUpdating ? <Loader2 className="h-4 w-4 animate-spin text-primary" /> : `${line.quantity} in cart`}
              </span>
              <Button
                variant="ghost"
                size="icon"
                aria-label="Increase quantity"
                onClick={() => onUpdateQuantity(line.dbItemId, line.quantity + 1, key)}
                disabled={line.isUpdating}
              >
                <Plus className="h-4 w-4" />
              </Button>
            </div>
          ) : (
            <Button onClick={add} disabled={adding || !cartLoaded} className="h-11 flex-1 gap-2 rounded-lg font-semibold">
              {adding ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShoppingCart className="h-4 w-4" />}
              Add to Cart
            </Button>
          )}
          {!soldOut && (
            <Button asChild variant="outline" className="h-11 flex-1 rounded-lg">
              <Link href={href}>View Details</Link>
            </Button>
          )}
        </div>
      </div>
    </article>
  );
};

/* Secondary deals: the whole card is one link to the product. */
const SmallDeal = ({ product }) => (
  <Link
    href={`/${product.slug}`}
    className="group relative flex flex-1 items-center gap-4 rounded-xl border border-gray-200 bg-white p-3 transition-shadow hover:shadow-md"
  >
    <DiscountBadge product={product} />
    <span className="relative block h-24 w-24 shrink-0 rounded-lg bg-gray-50 sm:h-28 sm:w-28">
      <Image
        src={product.mainImage || "/placeholder.png"}
        alt={product.name}
        fill
        sizes="112px"
        className="object-contain p-2"
      />
    </span>
    <span className="min-w-0 flex-1 space-y-1.5">
      <span className="line-clamp-2 block text-sm font-medium leading-5 text-gray-900 group-hover:text-primary">
        {product.name}
      </span>
      <Rating reviews={product.reviews} />
      <Price product={product} />
    </span>
  </Link>
);

const ShowDealsOfDay = ({ products }) => {
  const {
    cartItems,
    addToCart,
    updateCartItemQuantity,
    hasLoaded: cartLoaded,
  } = useCartWithSession();

  // An empty section is left out of the page.
  if (!products?.length) return null;
  const [main, ...rest] = products;
  const side = rest.slice(0, 2);

  return (
    <section className="container mx-auto py-8" aria-labelledby="deals-heading">
      <SectionHeading
        id="deals-heading"
        title="Deals of the Day"
        subtitle="Limited-time prices on our most popular products."
        href="/allproducts"
      />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className={side.length ? "lg:col-span-2" : "lg:col-span-3"}>
          <FeaturedDeal
            product={main}
            cart={cartItems}
            cartLoaded={cartLoaded}
            onAdd={addToCart}
            onUpdateQuantity={updateCartItemQuantity}
          />
        </div>
        {side.length > 0 && (
          <div className="flex flex-col gap-4">
            {side.map((product) => (
              <SmallDeal key={product.id} product={product} />
            ))}
          </div>
        )}
      </div>
    </section>
  );
};

export default ShowDealsOfDay;
