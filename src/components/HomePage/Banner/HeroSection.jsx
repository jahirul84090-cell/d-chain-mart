"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import Image from "next/image";
import { Button } from "@/components/ui/button";
import { ChevronLeft, ChevronRight } from "lucide-react";
import useEmblaCarousel from "embla-carousel-react";
import Autoplay from "embla-carousel-autoplay";
import Link from "next/link";
import { motion } from "framer-motion";
import { formatBdt } from "@/lib/format";

// Animation variants for the text content
const contentVariants = {
  hidden: { opacity: 0, y: 50 },
  visible: {
    opacity: 1,
    y: 0,
    transition: {
      duration: 0.8,
      ease: "easeOut",
      staggerChildren: 0.1,
    },
  },
};

// Animation variants for individual text elements (h1, p, div)
const itemVariants = {
  hidden: { opacity: 0, y: 20 },
  visible: { opacity: 1, y: 0 },
};

// Updated DotButton for primary theme consistency
// Every dot used to carry the same "Go to slide" label, so a screen reader
// heard an indistinguishable list.
const DotButton = ({ selected, onClick, index, total }) => (
  <button
    type="button"
    className={`w-2.5 h-2.5 rounded-full mx-1.5 transition-all duration-300 ring-2 ring-white/70 ${
      selected
        ? "bg-primary scale-125 ring-offset-2 ring-offset-black/50"
        : "bg-gray-300/70 hover:bg-white/90"
    }`}
    onClick={onClick}
    aria-label={`Go to slide ${index + 1} of ${total}`}
    aria-current={selected ? "true" : undefined}
  />
);

export default function HeroSection({ sliderProducts }) {
  // `stopOnInteraction: true` killed autoplay permanently after any click,
  // including a dot. Pausing on hover/interaction and resuming is the usual
  // expectation for a promotional hero.
  const autoplayOptions = useRef({
    delay: 5000,
    stopOnInteraction: false,
    stopOnMouseEnter: true,
  });
  const [emblaRef, emblaApi] = useEmblaCarousel({ loop: true }, [
    Autoplay(autoplayOptions.current),
  ]);
  const [selectedIndex, setSelectedIndex] = useState(0);

  const onSelect = useCallback(() => {
    if (!emblaApi) return;
    setSelectedIndex(emblaApi.selectedScrollSnap());
  }, [emblaApi]);

  // The old effect registered a resize listener, then returned early when
  // `emblaApi` was still null — so the cleanup never ran and the listener
  // leaked on every mount. It maintained a `--vh` custom property that
  // nothing ever read; the container hardcoded `90vh`. `svh` solves the
  // mobile-chrome jump directly, so the handler is gone entirely.
  useEffect(() => {
    if (!emblaApi) return;

    onSelect();
    emblaApi.on("select", onSelect);
    emblaApi.on("reInit", onSelect);

    return () => {
      emblaApi.off("select", onSelect);
      emblaApi.off("reInit", onSelect);
    };
  }, [emblaApi, onSelect]);

  const scrollPrev = useCallback(
    () => emblaApi && emblaApi.scrollPrev(),
    [emblaApi]
  );
  const scrollNext = useCallback(
    () => emblaApi && emblaApi.scrollNext(),
    [emblaApi]
  );
  const scrollTo = useCallback(
    (index) => emblaApi && emblaApi.scrollTo(index),
    [emblaApi]
  );

  return (
    // `90vh` jumps as mobile browser chrome shows and hides; `svh` is stable.
    // The 600px floor made the hero taller than a landscape phone viewport.
    <div className="relative w-full overflow-hidden h-[85svh] min-h-[460px] max-h-[900px]">
      {/* Slider */}
      <div
        className="embla__viewport h-full"
        ref={emblaRef}
        role="region"
        aria-roledescription="carousel"
        aria-label="Product and promotion gallery"
      >
        {/* `aria-live="polite"` announced every autoplay transition, forever. */}
        <div className="embla__container h-full flex">
          {sliderProducts.map((slide, index) => (
            <div
              className="embla__slide flex-[0_0_100%] h-full relative"
              key={slide.id}
            >
              {/* Background Image - Use motion.div wrapper for hover animation */}
              {/* The zoom is gated to devices that can actually hover — on
                  touch there is no hover-out, so it stuck mid-zoom. */}
              <motion.div
                className="absolute inset-0"
                whileHover={
                  typeof window !== "undefined" &&
                  window.matchMedia("(hover: hover)").matches
                    ? { scale: 1.05 }
                    : undefined
                }
                transition={{ duration: 0.5, ease: "easeInOut" }}
              >
                <Image
                  src={slide.mainImage}
                  alt={slide.name}
                  fill
                  // `priority` on every slide preloaded the whole carousel,
                  // competing with the image actually on screen and hurting
                  // LCP rather than helping it.
                  priority={index === 0}
                  loading={index === 0 ? undefined : "lazy"}
                  sizes="100vw"
                  className="object-cover object-center"
                />
              </motion.div>

              {/* Darker, softer overlay for better text contrast */}
              <div className="absolute inset-0 bg-gradient-to-r from-black/60 via-black/30 to-transparent"></div>

              {/* Text Content - Apply entrance animation via motion.div */}
              <motion.div
                className="absolute inset-0 flex items-center px-8 md:px-24"
                initial="hidden"
                animate={index === selectedIndex ? "visible" : "hidden"} // Only animate content if slide is active
                variants={contentVariants}
              >
                <div className="max-w-3xl text-white space-y-7 z-10">
                  {/* Title */}
                  <motion.h1
                    className="text-3xl sm:text-5xl lg:text-7xl font-extrabold leading-tight tracking-tight drop-shadow-lg"
                    variants={itemVariants}
                  >
                    {slide.name}
                  </motion.h1>

                  {/* Description */}
                  {/* Was `slide.shortDescription`. The column is
                      `shortdescription`, so this rendered empty on every
                      slide while still reserving its vertical space. */}
                  {slide.shortdescription && (
                    <motion.p
                      className="text-base sm:text-xl md:text-2xl text-gray-100 font-light drop-shadow line-clamp-3"
                      variants={itemVariants}
                    >
                      {slide.shortdescription}
                    </motion.p>
                  )}

                  {/* Button and Price */}
                  <motion.div
                    className="flex flex-col sm:flex-row items-start gap-6 pt-6"
                    variants={itemVariants}
                  >
                    {/* `legacyBehavior` rendered <button href="…">: invalid
                        HTML, no middle-click, no open-in-new-tab, and nothing
                        for a crawler to follow on the homepage's main CTA. */}
                    <Button
                      asChild
                      className="w-fit bg-primary text-primary-foreground px-10 py-3 md:py-7 rounded-lg text-lg font-bold uppercase tracking-wider shadow-xl hover:bg-primary/90 transition-all duration-300 ring-2 ring-transparent hover:ring-white/50"
                    >
                      <Link href={`/${slide.slug}`}>Shop Now</Link>
                    </Button>

                    {/* Price styling refined for emphasis */}
                    <div className="flex items-center text-white font-sans">
                      <span className="text-2xl sm:text-4xl font-extrabold">
                        {formatBdt(slide.price)}
                      </span>
                      {slide.oldPrice > 0 && (
                        <span className="line-through text-gray-300 text-lg sm:text-xl ml-4 opacity-80">
                          {formatBdt(slide.oldPrice)}
                        </span>
                      )}
                    </div>
                  </motion.div>
                </div>
              </motion.div>
            </div>
          ))}
        </div>
      </div>

      {/* Navigation Arrows */}
      <div className="absolute inset-x-0 top-1/2 z-20 flex -translate-y-1/2 justify-between px-4 md:px-10">
        <Button
          onClick={scrollPrev}
          className="p-3 md:p-4 rounded-full bg-black/40 backdrop-blur-sm text-white hover:bg-black/60 transition-colors duration-300 shadow-xl opacity-75 hover:opacity-100"
          aria-label="Previous Slide"
        >
          <ChevronLeft className="h-6 w-6 md:h-8 md:w-8" />
        </Button>
        <Button
          onClick={scrollNext}
          className="p-3 md:p-4 rounded-full bg-black/40 backdrop-blur-sm text-white hover:bg-black/60 transition-colors duration-300 shadow-xl opacity-75 hover:opacity-100"
          aria-label="Next Slide"
        >
          <ChevronRight className="h-6 w-6 md:h-8 md:w-8" />
        </Button>
      </div>

      {/* Dots */}
      <div className="absolute bottom-8 left-1/2 -translate-x-1/2 z-20 flex p-2 rounded-full bg-black/20 backdrop-blur-[1px]">
        {sliderProducts.map((_, index) => (
          <DotButton
            key={index}
            index={index}
            total={sliderProducts.length}
            selected={index === selectedIndex}
            onClick={() => scrollTo(index)}
          />
        ))}
      </div>
    </div>
  );
}
