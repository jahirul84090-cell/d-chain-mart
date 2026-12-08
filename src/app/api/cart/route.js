import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/user";
import { PUBLIC_PRODUCT_SELECT } from "@/lib/productSelect";

export async function GET(request) {
  try {
    const current = await getCurrentUser();
    const userId = current?.id;
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const cart = await prisma.cart.findUnique({
      where: { userId },
      include: {
        items: {
          include: {
            // `product: true` returned buyingPrice to the customer.
            product: { select: PUBLIC_PRODUCT_SELECT },
          },
        },
      },
    });

    if (!cart) {
      const newCart = await prisma.cart.create({
        data: { userId },
        include: {
          items: { include: { product: { select: PUBLIC_PRODUCT_SELECT } } },
        },
      });
      return NextResponse.json(newCart, { status: 200 });
    }
    return NextResponse.json(cart, { status: 200 });
  } catch (error) {
    console.error("Error fetching cart:", error);
    return NextResponse.json(
      { error: "Failed to fetch cart." },
      { status: 500 }
    );
  }
}

// A cart line is not a wholesale order. Anything above this is a mistake or
// an attempt to probe the endpoint.
const MAX_LINE_QUANTITY = 99;

export async function POST(request) {
  try {
    const current = await getCurrentUser();
    const userId = current?.id;
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { productId, quantity, selectedSize, selectedColor } =
      await request.json();
    if (!productId || typeof quantity !== "number" || quantity < 1) {
      return NextResponse.json(
        { error: "Product ID and a positive quantity are required." },
        { status: 400 }
      );
    }

    if (quantity > MAX_LINE_QUANTITY) {
      return NextResponse.json(
        {
          error: `You can order at most ${MAX_LINE_QUANTITY} of an item at a time.`,
          code: "QUANTITY_LIMIT",
        },
        { status: 400 }
      );
    }

    // The cart API used to accept any productId and any quantity: an unknown
    // id surfaced as a raw foreign-key 500, a deactivated product could still
    // be added, and stock was only ever checked in the browser. A basket that
    // cannot actually be fulfilled must not be allowed to form.
    const product = await prisma.product.findUnique({
      where: { id: productId },
      select: {
        id: true,
        name: true,
        price: true,
        mainImage: true,
        slug: true,
        stockAmount: true,
        isActive: true,
      },
    });

    if (!product) {
      return NextResponse.json(
        { error: "That product no longer exists.", code: "PRODUCT_NOT_FOUND" },
        { status: 404 }
      );
    }

    if (!product.isActive) {
      return NextResponse.json(
        {
          error: `${product.name} is no longer available.`,
          code: "PRODUCT_UNAVAILABLE",
        },
        { status: 409 }
      );
    }

    let cart = await prisma.cart.findUnique({ where: { userId } });
    if (!cart) {
      cart = await prisma.cart.create({ data: { userId } });
    }

    // --- CRITICAL FIX: Find the item based on all properties ---
    const existingCartItem = await prisma.cartItem.findFirst({
      where: {
        cartId: cart.id,
        productId,
        selectedSize: selectedSize,
        selectedColor: selectedColor,
      },
    });

    // Validate the total the line will hold, not just the amount being added.
    const resultingQuantity = (existingCartItem?.quantity || 0) + quantity;

    if (resultingQuantity > product.stockAmount) {
      return NextResponse.json(
        {
          error:
            product.stockAmount > 0
              ? `Only ${product.stockAmount} of ${product.name} left in stock.`
              : `${product.name} is out of stock.`,
          code: "INSUFFICIENT_STOCK",
          available: product.stockAmount,
          productName: product.name,
        },
        { status: 409 }
      );
    }

    if (resultingQuantity > MAX_LINE_QUANTITY) {
      return NextResponse.json(
        {
          error: `You can order at most ${MAX_LINE_QUANTITY} of an item at a time.`,
          code: "QUANTITY_LIMIT",
        },
        { status: 400 }
      );
    }

    let updatedCartItem;
    if (existingCartItem) {
      // If the exact variation exists, update its quantity
      updatedCartItem = await prisma.cartItem.update({
        where: { id: existingCartItem.id },
        data: {
          quantity: resultingQuantity,
        },
      });
    } else {
      // If no matching variation is found, create a new cart item
      updatedCartItem = await prisma.cartItem.create({
        data: {
          cartId: cart.id,
          productId,
          quantity,
          selectedSize,
          selectedColor,
        },
      });
    }

    // The client reconciles just this line from the response, so it no longer
    // needs to refetch the whole cart after every add.
    return NextResponse.json(
      { ...updatedCartItem, cartId: cart.id, product },
      { status: 200 }
    );
  } catch (error) {
    console.error("Error adding/updating cart item:", error);
    return NextResponse.json(
      { error: "Failed to add/update cart item." },
      { status: 500 }
    );
  }
}

export async function PUT(request) {
  try {
    const current = await getCurrentUser();
    const userId = current?.id;
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { itemId, quantity } = await request.json();
    if (!itemId || typeof quantity !== "number" || quantity < 1) {
      return NextResponse.json(
        { error: "Item ID and a positive quantity are required." },
        { status: 400 }
      );
    }

    const existingItem = await prisma.cartItem.findUnique({
      where: { id: itemId },
      include: {
        cart: true,
        product: {
          select: {
            name: true,
            stockAmount: true,
            isActive: true,
          },
        },
      },
    });
    if (!existingItem || existingItem.cart.userId !== userId) {
      return NextResponse.json(
        { error: "Cart item not found or unauthorized." },
        { status: 403 }
      );
    }

    // Stock moves while a cart sits open, so the new quantity is checked here
    // as well as at add time.
    if (!existingItem.product.isActive) {
      return NextResponse.json(
        {
          error: `${existingItem.product.name} is no longer available.`,
          code: "PRODUCT_UNAVAILABLE",
        },
        { status: 409 }
      );
    }

    if (quantity > existingItem.product.stockAmount) {
      return NextResponse.json(
        {
          error: `Only ${existingItem.product.stockAmount} of ${existingItem.product.name} left in stock.`,
          code: "INSUFFICIENT_STOCK",
          available: existingItem.product.stockAmount,
          productName: existingItem.product.name,
        },
        { status: 409 }
      );
    }

    if (quantity > MAX_LINE_QUANTITY) {
      return NextResponse.json(
        {
          error: `You can order at most ${MAX_LINE_QUANTITY} of an item at a time.`,
          code: "QUANTITY_LIMIT",
        },
        { status: 400 }
      );
    }

    const updatedItem = await prisma.cartItem.update({
      where: { id: itemId },
      data: { quantity },
    });
    return NextResponse.json(updatedItem, { status: 200 });
  } catch (error) {
    console.error("Error updating cart item quantity:", error);
    return NextResponse.json(
      { error: "Failed to update cart item quantity." },
      { status: 500 }
    );
  }
}

export async function DELETE(request) {
  try {
    const current = await getCurrentUser();
    const userId = current?.id;
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { itemId } = await request.json();
    if (!itemId) {
      // Logic for clearing the entire cart
      const userCart = await prisma.cart.findUnique({ where: { userId } });
      if (userCart) {
        await prisma.cartItem.deleteMany({ where: { cartId: userCart.id } });
      }
      return NextResponse.json({ message: "Cart cleared." }, { status: 200 });
    } else {
      // Logic for deleting a single item
      const existingItem = await prisma.cartItem.findUnique({
        where: { id: itemId },
        include: { cart: true },
      });
      if (!existingItem || existingItem.cart.userId !== userId) {
        return NextResponse.json(
          { error: "Cart item not found or unauthorized." },
          { status: 403 }
        );
      }

      await prisma.cartItem.delete({ where: { id: itemId } });
      return NextResponse.json(
        { message: "Item removed from cart." },
        { status: 200 }
      );
    }
  } catch (error) {
    console.error("Error removing cart item(s):", error);
    return NextResponse.json(
      { error: "Failed to remove cart item(s)." },
      { status: 500 }
    );
  }
}
