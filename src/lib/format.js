/**
 * Shared formatting helpers for anything rendered outside React.
 *
 * React escapes interpolated values automatically; the invoice PDF and the
 * transactional emails are hand-built HTML strings, so they do not. Every
 * user- or admin-supplied value in those templates must go through
 * `escapeHtml` — product names, customer names and addresses are all
 * attacker-influenced, and the PDF is rendered by a real headless browser.
 */

const HTML_ENTITIES = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

/**
 * Escapes a value for safe interpolation into an HTML template.
 * Nullish values render as an empty string.
 */
export function escapeHtml(value) {
  if (value === null || value === undefined) return "";
  return String(value).replace(/[&<>"']/g, (char) => HTML_ENTITIES[char]);
}

/**
 * Formats an amount as Bangladeshi Taka, e.g. `৳1,250.00`.
 *
 * The store prices, charges and reports in BDT throughout, so invoices and
 * emails must not render totals with a dollar sign.
 */
export function formatBdt(amount) {
  const value = Number(amount);
  const safe = Number.isFinite(value) ? value : 0;

  return `৳${safe.toLocaleString("en-BD", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

/**
 * Builds a URL-safe slug from a product or category name.
 *
 * `Product.slug` is unique and is what the storefront routes on, but the admin
 * forms required it to be typed by hand: a stray capital, space or apostrophe
 * produced a URL that either broke or clashed, and a clash was only discovered
 * when the save came back rejected. Deriving it from the name — while still
 * allowing an override — removes a whole class of avoidable failed saves.
 *
 * Accents are folded to ASCII first (NFD, then strip combining marks), so
 * "Café Latté" becomes "cafe-latte" rather than "caf-latt".
 */
export function slugify(value) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 120);
}
