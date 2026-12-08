"use client";

import { useEffect, useRef, useState } from "react";

/**
 * The little number on the cart and wishlist icons.
 *
 * Adding to the cart from a product card gives no other confirmation — the
 * card's own button swaps to "In cart", but by then the customer is usually
 * looking at the grid, not at the button they just pressed. The badge is the
 * thing that has to say "it landed", and a number that changes silently from
 * 2 to 3 is very easy to miss. So it pops: up to 1.3 and back, 160ms each
 * way.
 *
 * Why a transition and not keyframes: the cart is one of the few counters a
 * customer can change twice in a second (add, add again, remove). Keyframes
 * restart from the beginning on every re-trigger, so a fast second add snaps
 * the badge back to 1 before growing again. A transition retargets from
 * wherever the scale currently is, so rapid changes read as one continuous
 * bounce instead of a stutter.
 *
 * The first appearance (0 → 1, when the badge mounts) is a separate case:
 * it grows in from 0.5 with the opacity, rather than popping, so it reads as
 * arriving rather than reacting.
 */
export default function CountBadge({ count, className = "" }) {
  // "enter" until the first frame is painted, then "rest"; "bump" for the
  // 160ms after the number changes.
  const [phase, setPhase] = useState("enter");
  const previous = useRef(count);

  // Mount: paint once at the entrance values, then release to rest so the
  // transition actually has two states to move between.
  useEffect(() => {
    const frame = requestAnimationFrame(() => setPhase("rest"));
    return () => cancelAnimationFrame(frame);
  }, []);

  useEffect(() => {
    if (previous.current === count) return;
    previous.current = count;
    setPhase("bump");
    const timer = setTimeout(() => setPhase("rest"), 160);
    return () => clearTimeout(timer);
  }, [count]);

  return (
    <span
      // Live, so a screen reader hears the new count even though the visual
      // confirmation is a motion the user may not be looking at.
      aria-live="polite"
      className={`${className} motion-safe:transition-[transform,opacity] motion-safe:duration-[160ms] motion-safe:ease-out ${
        phase === "enter"
          ? "scale-[0.5] opacity-0"
          : phase === "bump"
          ? "scale-[1.3] opacity-100"
          : "scale-[1] opacity-100"
      }`}
    >
      {count}
    </span>
  );
}
