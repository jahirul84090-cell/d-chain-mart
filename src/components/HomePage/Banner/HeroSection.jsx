"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import Image from "next/image";
import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import useEmblaCarousel from "embla-carousel-react";
import Autoplay from "embla-carousel-autoplay";
import { Button } from "@/components/ui/button";
import { formatBDT } from "@/lib/format";

const ARROW_CLASS =
  "absolute top-1/2 z-10 hidden h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full border border-gray-200 bg-white/95 text-gray-700 shadow-md transition hover:text-primary md:flex";

/**
 * Homepage banner: one promoted product per slide, text on the left and the
 * product photo on the right (stacked on phones). The photo is shown whole
 * (never cropped) on a light background so ordinary product photos look right.
 */
export default function HeroSection({ sliderProducts }) {
  const autoplay = useRef(Autoplay({ delay: 6000, stopOnInteraction: true, stopOnMouseEnter: true }));
  const [emblaRef, emblaApi] = useEmblaCarousel({ loop: sliderProducts.length > 1 }, [autoplay.current]);
  const [selectedIndex, setSelectedIndex] = useState(0);
  // Bumped on every slide change (even back to a slide seen before), so the
  // text's `key` always changes and the fade/slide-in below replays instead
  // of only ever playing once on mount.
  const [selectCount, setSelectCount] = useState(0);

  const onSelect = useCallback(() => {
    if (emblaApi) {
      setSelectedIndex(emblaApi.selectedScrollSnap());
      setSelectCount((n) => n + 1);
    }
  }, [emblaApi]);

  useEffect(() => {
    if (!emblaApi) return undefined;
    onSelect();
    emblaApi.on("select", onSelect);
    emblaApi.on("reInit", onSelect);
    return () => {
      emblaApi.off("select", onSelect);
      emblaApi.off("reInit", onSelect);
    };
  }, [emblaApi, onSelect]);

  const scrollPrev = useCallback(() => emblaApi && emblaApi.scrollPrev(), [emblaApi]);
  const scrollNext = useCallback(() => emblaApi && emblaApi.scrollNext(), [emblaApi]);
  const many = sliderProducts.length > 1;

  return (
    <section className="container mx-auto" aria-roledescription="carousel" aria-label="Featured offers">
      <div className="relative overflow-hidden rounded-2xl border border-gray-200 bg-gradient-to-br from-sky-50 via-white to-blue-100">
        <div className="overflow-hidden" ref={emblaRef}>
          <div className="flex">
            {sliderProducts.map((slide, index) => {
              const onSale = Number(slide.oldPrice) > Number(slide.price);
              return (
                <div
                  key={slide.id}
                  className="min-w-0 flex-[0_0_100%]"
                  role="group"
                  aria-roledescription="slide"
                  aria-label={`${index + 1} of ${sliderProducts.length}`}
                >
                  <div className="grid items-center gap-2 md:h-[420px] md:grid-cols-2 lg:h-[460px]">
                    {/* Text. Keyed to selectCount so the entrance animation
                        replays every time this slide becomes active again,
                        not just once on mount. */}
                    <div
                      key={index === selectedIndex ? `active-${selectCount}` : "inactive"}
                      className="order-2 px-5 pb-10 pt-2 text-center motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-4 motion-safe:duration-700 md:order-1 md:py-10 md:pl-16 md:pr-4 md:text-left lg:pl-20"
                    >
                      {onSale && (
                        <span className="inline-block rounded-full bg-red-600 px-3 py-1 text-xs font-bold text-white">
                          Save {formatBDT(slide.oldPrice - slide.price)}
                        </span>
                      )}
                      {/* h2: the page already has one h1 */}
                      <h2 className="mt-3 line-clamp-2 text-2xl font-bold leading-tight tracking-tight text-gray-900 sm:text-3xl lg:text-4xl">
                        {slide.name}
                      </h2>
                      {slide.shortdescription && (
                        <p className="mt-3 line-clamp-2 text-sm text-gray-600 md:text-base">
                          {slide.shortdescription}
                        </p>
                      )}
                      <div className="mt-4 flex items-baseline justify-center gap-3 md:justify-start">
                        <span className="text-2xl font-extrabold text-gray-900 sm:text-3xl">
                          {formatBDT(slide.price)}
                        </span>
                        {onSale && (
                          <span className="text-base text-gray-500 line-through">
                            {formatBDT(slide.oldPrice)}
                          </span>
                        )}
                      </div>
                      <Button asChild className="mt-5 h-11 rounded-lg px-7 text-sm font-semibold">
                        <Link href={`/${slide.slug}`} aria-label={`Shop now: ${slide.name}`}>
                          Shop Now
                        </Link>
                      </Button>
                    </div>

                    {/* Photo */}
                    <Link
                      href={`/${slide.slug}`}
                      tabIndex={-1}
                      aria-hidden="true"
                      className="relative order-1 block h-56 sm:h-72 md:order-2 md:h-full"
                    >
                      <Image
                        src={slide.mainImage || "/placeholder.png"}
                        alt={slide.name}
                        fill
                        // Only the first slide is visible on load; the rest lazy-load.
                        priority={index === 0}
                        sizes="(max-width: 768px) 100vw, 640px"
                        className="object-contain p-5 mix-blend-multiply md:p-8"
                      />
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {many && (
          <>
            <button type="button" onClick={scrollPrev} aria-label="Previous slide" className={`${ARROW_CLASS} left-3`}>
              <ChevronLeft className="h-5 w-5" />
            </button>
            <button type="button" onClick={scrollNext} aria-label="Next slide" className={`${ARROW_CLASS} right-3`}>
              <ChevronRight className="h-5 w-5" />
            </button>
            <div className="absolute bottom-3 left-1/2 flex -translate-x-1/2 gap-1.5">
              {sliderProducts.map((slide, index) => (
                <button
                  key={slide.id}
                  type="button"
                  onClick={() => emblaApi && emblaApi.scrollTo(index)}
                  aria-label={`Go to slide ${index + 1}`}
                  aria-current={index === selectedIndex}
                  // The active dot stretches to a pill. width is the one
                  // thing that can carry that (there is no transform that
                  // widens a 2px dot without squashing it), and four dots
                  // make the layout cost nothing. 200ms ease-in-out, since
                  // this is movement on screen rather than an entrance.
                  className={`h-2 rounded-full transition-[width,background-color] duration-200 ease-in-out ${
                    index === selectedIndex ? "w-6 bg-primary" : "w-2 bg-gray-400/70 hover:bg-gray-500"
                  }`}
                />
              ))}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
