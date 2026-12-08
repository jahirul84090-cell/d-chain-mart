"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Fades and lifts its content in the first time it scrolls into view, then
 * leaves it alone — this is a one-shot entrance, not a repeating effect.
 * Works with async Server Component children (e.g. wrapping a <Suspense>
 * block): this component only toggles classes on a wrapping <div>, it never
 * reads or needs to know what's inside.
 *
 * `prefers-reduced-motion` users still get the content (the IntersectionObserver
 * logic is unrelated to that setting) — they just see it appear instantly
 * instead of animating in, since the transition/transform utilities below are
 * all `motion-safe:`-gated.
 */
export default function Reveal({ children, className = "", delay = 0 }) {
  const ref = useRef(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { threshold: 0.15, rootMargin: "0px 0px -10% 0px" }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      style={visible && delay ? { transitionDelay: `${delay}ms` } : undefined}
      // 500ms, not 700: a reveal has to finish before the reader reaches
      // it, and at 700 the section was still arriving while they were
      // already reading it. 12px of travel, not 32 — far enough to register
      // as a movement, not so far that the page looks like it is assembling
      // itself. And the named property list in place of transition-all,
      // which was also animating the children's inherited layout.
      className={`motion-safe:transition-[opacity,transform] motion-safe:duration-500 motion-safe:ease-out ${
        visible ? "opacity-100 translate-y-0" : "opacity-0 translate-y-3"
      } ${className}`}
    >
      {children}
    </div>
  );
}
