import { NextResponse } from "next/server";
import { cartLineKey, resolveCartLines } from "@/lib/cart-lines";
import { limitRequest } from "@/lib/rate-limit";

/**
 * POST /api/cart/guest — public.
 *
 * A visitor who is not signed in keeps their cart in the browser as
 * { productId, quantity, selectedSize, selectedColor } lines. This endpoint
 * turns those lines into a displayable cart using live names, prices and
 * stock. Nothing is stored on the server.
 *
 * Body: { lines: [...] } → { items: [...], notices: [...] }
 */
export async function POST(request) {
  try {
    const limited = limitRequest(request, "guest-cart", { limit: 120, windowMs: 60 * 1000 });
    if (limited) return limited;

    const body = await request.json().catch(() => ({}));
    const { lines, notices } = await resolveCartLines(body?.lines);

    const items = lines.map((line) => ({
      id: cartLineKey(line.productId, line.selectedSize, line.selectedColor),
      productId: line.productId,
      name: line.product.name,
      price: line.product.price,
      quantity: line.quantity,
      stockAmount: line.product.stockAmount,
      selectedSize: line.selectedSize,
      selectedColor: line.selectedColor,
      image: line.product.mainImage,
      slug: line.product.slug,
    }));

    return NextResponse.json({ items, notices }, { status: 200 });
  } catch (error) {
    console.error("Error resolving guest cart:", error);
    return NextResponse.json({ error: "Failed to load cart." }, { status: 500 });
  }
}
