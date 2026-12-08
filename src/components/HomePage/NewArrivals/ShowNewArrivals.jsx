"use client";

import React, { useCallback, useEffect, useState } from "react";
import useEmblaCarousel from "embla-carousel-react";
import { ChevronLeft, ChevronRight } from "lucide-react";

import MergedProductCard from "@/components/productCard/MargedProductCard";
import SectionHeading from "@/components/others/SectionHeading";

const ARROW_CLASS =
  "absolute top-[38%] z-10 hidden h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-gray-200 bg-white text-gray-700 shadow-md transition hover:text-primary disabled:hidden sm:flex";

/**
 * A swipeable row of product cards (new arrivals, related products, a
 * featured category). It does not move on its own: the customer swipes or
 * uses the arrows.
 */
export default function ShowNewArrivals({
  products,
  isHeading,
  title = "New Arrivals",
  subtitle = "The latest products added to our store.",
  href = "/allproducts",
}) {
  const [emblaRef, emblaApi] = useEmblaCarousel({
    loop: false,
    align: "start",
    containScroll: "trimSnaps",
    dragFree: true,
  });
  const [canPrev, setCanPrev] = useState(false);
  const [canNext, setCanNext] = useState(false);

  const scrollPrev = useCallback(() => emblaApi && emblaApi.scrollPrev(), [emblaApi]);
  const scrollNext = useCallback(() => emblaApi && emblaApi.scrollNext(), [emblaApi]);

  useEffect(() => {
    if (!emblaApi) return undefined;
    const update = () => {
      setCanPrev(emblaApi.canScrollPrev());
      setCanNext(emblaApi.canScrollNext());
    };
    update();
    emblaApi.on("select", update);
    emblaApi.on("reInit", update);
    return () => {
      emblaApi.off("select", update);
      emblaApi.off("reInit", update);
    };
  }, [emblaApi]);

  // An empty row is left out of the page.
  if (!products?.length) return null;

  return (
    <div className="container mx-auto py-8">
      {isHeading && <SectionHeading title={title} subtitle={subtitle} href={href} />}

      <div className="relative">
        <button type="button" onClick={scrollPrev} disabled={!canPrev} aria-label="Previous products" className={`${ARROW_CLASS} -left-2 lg:-left-4`}>
          <ChevronLeft className="h-5 w-5" />
        </button>

        <div className="overflow-hidden" ref={emblaRef}>
          <div className="-m-1.5 flex sm:-m-2">
            {products.map((product) => (
              <MergedProductCard
                key={product.id}
                tags={product.isNewArrival ? "New" : undefined}
                product={product}
                isSlider={true}
              />
            ))}
          </div>
        </div>

        <button type="button" onClick={scrollNext} disabled={!canNext} aria-label="Next products" className={`${ARROW_CLASS} -right-2 lg:-right-4`}>
          <ChevronRight className="h-5 w-5" />
        </button>
      </div>
    </div>
  );
}
