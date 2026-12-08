"use client";

import { useEffect, useState } from "react";
import { ArrowUp } from "lucide-react";
import { Button } from "@/components/ui/button";

const ClickToTop = () => {
  const [isVisible, setIsVisible] = useState(false);

  useEffect(() => {
    const handleScroll = () => {
      setIsVisible(window.scrollY > 350);
    };

    window.addEventListener("scroll", handleScroll, { passive: true });
    handleScroll();

    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  const scrollToTop = () => {
    window.scrollTo({
      top: 0,
      behavior: "smooth",
    });
  };

  return (
    <Button
      type="button"
      size="icon"
      onClick={scrollToTop}
      aria-label="Scroll to top"
      // Desktop only: on phones it covered the bottom navigation and the buy bar.
      // bottom-24 stacks it above the WhatsApp button, which sits at bottom-6.
      // transition-all here also overrode the Button base transition via
      // tailwind-merge, which took the press feedback with it. Named list,
      // and 200ms: this appears and disappears on scroll, so it has to keep
      // up with the scroll rather than trail it.
      className={`fixed bottom-24 right-6 z-40 hidden h-11 w-11 rounded-full bg-primary text-primary-foreground shadow-lg transition-[opacity,transform,background-color] duration-200 ease-out hover:bg-primary/90 md:inline-flex ${
        isVisible
          ? "visible translate-y-0 opacity-100"
          : "invisible translate-y-4 opacity-0"
      }`}
    >
      <ArrowUp className="h-5 w-5" />
    </Button>
  );
};

export default ClickToTop;