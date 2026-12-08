import React from "react";
import HeroSection from "./HeroSection";
import { fetchProductsByFilter } from "@/lib/apihelper";

const Banner = async () => {
  const { products: sliderProducts } = await fetchProductsByFilter({
    isSlider: true,
  });

  // The wrapper used to be `min-h-screen` (100vh) around a 90vh hero, leaving
  // a permanent 10vh strip of blank page underneath. It now sizes to the hero.
  if (sliderProducts.length === 0) {
    // `h-full` inside an auto-height parent resolves to auto, so the old
    // message sat at the top of a full-screen block rather than centred.
    return (
      <div className="flex h-[40svh] min-h-[240px] items-center justify-center bg-muted/40 px-6 text-center">
        <p className="text-sm text-muted-foreground">
          Featured products are being updated. Please check back shortly.
        </p>
      </div>
    );
  }

  return <HeroSection sliderProducts={sliderProducts} />;
};

export default Banner;
