/**
 * Storefront support contact details.
 *
 * The product page shipped `tel:+8801XXXXXXXXX` and `wa.me/8801XXXXXXXXX`
 * hardcoded into the "Need help?" card — the most prominent call to action in
 * the buy panel after Add to Cart, and both were dead. A customer who taps a
 * placeholder number gets a failed call, which is worse than seeing no button:
 * they have already decided to ask for help and now believe the store is
 * broken.
 *
 * Numbers live in the environment because they differ between the live store
 * and any staging copy, and because a placeholder committed to the repository
 * is exactly how the original ones survived to production.
 *
 * Set in .env (both are optional — the UI adapts to whichever are present):
 *
 *   NEXT_PUBLIC_SUPPORT_PHONE=+8801712345678
 *   NEXT_PUBLIC_SUPPORT_WHATSAPP=8801712345678
 *   NEXT_PUBLIC_SUPPORT_HOURS=10 AM – 10 PM daily
 *
 * NEXT_PUBLIC_ is required: these are read in client components.
 */

/** Digits, optionally a leading +. Anything else is treated as unconfigured. */
const PHONE_PATTERN = /^\+?\d{6,15}$/;

/**
 * Placeholders that were live in the codebase. Matched explicitly so that a
 * stale .env carrying one of them fails closed — hiding the button — instead of
 * rendering a dead link again.
 */
const PLACEHOLDER_PATTERN = /X{3,}/i;

function clean(value) {
  const raw = String(value || "").trim();

  if (!raw || PLACEHOLDER_PATTERN.test(raw)) return null;

  // Spaces and dashes are how people write phone numbers; tel: and wa.me want
  // them gone.
  const compact = raw.replace(/[\s()-]/g, "");

  return PHONE_PATTERN.test(compact) ? compact : null;
}

/** E.164-ish number for a `tel:` href, or null when not configured. */
export const SUPPORT_PHONE = clean(process.env.NEXT_PUBLIC_SUPPORT_PHONE);

/**
 * wa.me expects the number without a leading `+`, so it is stripped here rather
 * than at each call site.
 */
export const SUPPORT_WHATSAPP = (() => {
  const value = clean(process.env.NEXT_PUBLIC_SUPPORT_WHATSAPP);

  return value ? value.replace(/^\+/, "") : null;
})();

/** Shown under the "Need help?" heading. */
export const SUPPORT_HOURS =
  String(process.env.NEXT_PUBLIC_SUPPORT_HOURS || "").trim() ||
  "Support available 10 AM – 10 PM daily.";

/** True when there is at least one working way to reach support. */
export const HAS_SUPPORT_CONTACT = Boolean(SUPPORT_PHONE || SUPPORT_WHATSAPP);

/** Prefilled WhatsApp link for a specific product, or null. */
export function whatsappProductLink(productName) {
  if (!SUPPORT_WHATSAPP) return null;

  const text = productName
    ? `Hi, I have a question about "${productName}".`
    : "Hi, I have a question about a product.";

  return `https://wa.me/${SUPPORT_WHATSAPP}?text=${encodeURIComponent(text)}`;
}
