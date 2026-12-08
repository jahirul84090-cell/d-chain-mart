// Validation shared by the guest cart (kept in the visitor's browser) and the
// "merge after sign-in" step. The browser only stores product id, variant and
// quantity; names, prices and stock always come from the database here.

import { prisma } from "./prisma";
import { parseOptions } from "./product-options";

export const MAX_QUANTITY_PER_LINE = 99;
export const MAX_CART_LINES = 50;

export const cartLineKey = (productId, size, color) =>
  `${productId}-${size || "no-size"}-${color || "no-color"}`;

// Keeps only well-formed lines and merges duplicates of the same variant.
export function normalizeLines(input) {
  if (!Array.isArray(input)) return [];
  const byKey = new Map();
  for (const raw of input.slice(0, MAX_CART_LINES * 2)) {
    const productId = typeof raw?.productId === "string" ? raw.productId.slice(0, 64) : "";
    const quantity = Math.floor(Number(raw?.quantity));
    if (!productId || !Number.isFinite(quantity) || quantity < 1) continue;
    const selectedSize = raw.selectedSize ? String(raw.selectedSize).slice(0, 60) : null;
    const selectedColor = raw.selectedColor ? String(raw.selectedColor).slice(0, 60) : null;
    const key = cartLineKey(productId, selectedSize, selectedColor);
    const existing = byKey.get(key);
    if (existing) existing.quantity += quantity;
    else byKey.set(key, { productId, quantity, selectedSize, selectedColor });
  }
  return Array.from(byKey.values()).slice(0, MAX_CART_LINES);
}

/**
 * Checks cart lines against the live catalogue.
 *
 * `alreadyInCart` maps productId → quantity the customer already has in a
 * saved cart, so merged lines cannot push a product past its stock.
 *
 * Returns { lines, notices }:
 *   lines   — valid lines with the product attached and quantities reduced
 *             to what is in stock
 *   notices — short messages about anything that was removed or reduced
 */
export async function resolveCartLines(input, alreadyInCart = new Map()) {
  const wanted = normalizeLines(input);
  if (wanted.length === 0) return { lines: [], notices: [] };

  const products = await prisma.product.findMany({
    where: { id: { in: [...new Set(wanted.map((l) => l.productId))] } },
    select: {
      id: true,
      name: true,
      slug: true,
      price: true,
      mainImage: true,
      stockAmount: true,
      isActive: true,
      availableSizes: true,
      availableColors: true,
    },
  });
  const byId = new Map(products.map((p) => [p.id, p]));

  const lines = [];
  const notices = [];
  // Stock is per product, shared by all of its sizes/colours.
  const used = new Map(alreadyInCart);

  for (const line of wanted) {
    const product = byId.get(line.productId);
    if (!product || !product.isActive) {
      notices.push("An item in your cart is no longer available and was removed.");
      continue;
    }

    const sizes = parseOptions(product.availableSizes);
    const colors = parseOptions(product.availableColors);
    const selectedSize = sizes.length ? line.selectedSize : null;
    const selectedColor = colors.length ? line.selectedColor : null;
    if ((sizes.length && !sizes.includes(selectedSize)) || (colors.length && !colors.includes(selectedColor))) {
      notices.push(`Please choose a size/colour for ${product.name} again.`);
      continue;
    }

    const left = Math.max(0, product.stockAmount - (used.get(product.id) || 0));
    const quantity = Math.min(line.quantity, left, MAX_QUANTITY_PER_LINE);
    if (quantity <= 0) {
      notices.push(`${product.name} is out of stock and was removed.`);
      continue;
    }
    if (quantity < line.quantity) {
      notices.push(`Only ${quantity} of ${product.name} available; your cart was updated.`);
    }
    used.set(product.id, (used.get(product.id) || 0) + quantity);

    lines.push({ productId: product.id, quantity, selectedSize, selectedColor, product });
  }

  return { lines, notices: [...new Set(notices)] };
}
