import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/user";
import { MAX_CART_LINES, MAX_QUANTITY_PER_LINE, resolveCartLines } from "@/lib/cart-lines";

/**
 * POST /api/cart/merge — signed-in customers.
 *
 * Moves the cart a visitor built before signing in into their saved cart.
 * Quantities of the same variant are added together and capped by stock.
 *
 * Body: { lines: [...] } → { merged: number, notices: [...] }
 */
export async function POST(request) {
  try {
    const user = await getCurrentUser();
    if (!user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json().catch(() => ({}));

    const cart =
      (await prisma.cart.findUnique({ where: { userId: user.id }, include: { items: true } })) ||
      (await prisma.cart.create({ data: { userId: user.id }, include: { items: true } }));

    const alreadyInCart = new Map();
    for (const item of cart.items) {
      alreadyInCart.set(item.productId, (alreadyInCart.get(item.productId) || 0) + item.quantity);
    }

    const { lines, notices } = await resolveCartLines(body?.lines, alreadyInCart);

    let merged = 0;
    let lineCount = cart.items.length;
    for (const line of lines) {
      const existing = cart.items.find(
        (item) =>
          item.productId === line.productId &&
          (item.selectedSize || null) === line.selectedSize &&
          (item.selectedColor || null) === line.selectedColor
      );

      if (existing) {
        await prisma.cartItem.update({
          where: { id: existing.id },
          data: { quantity: Math.min(existing.quantity + line.quantity, MAX_QUANTITY_PER_LINE) },
        });
      } else {
        if (lineCount >= MAX_CART_LINES) {
          notices.push("Your cart is full, so some items were not added.");
          break;
        }
        await prisma.cartItem.create({
          data: {
            cartId: cart.id,
            productId: line.productId,
            quantity: line.quantity,
            selectedSize: line.selectedSize,
            selectedColor: line.selectedColor,
          },
        });
        lineCount += 1;
      }
      merged += 1;
    }

    return NextResponse.json({ merged, notices }, { status: 200 });
  } catch (error) {
    console.error("Error merging guest cart:", error);
    return NextResponse.json({ error: "Failed to merge cart." }, { status: 500 });
  }
}
