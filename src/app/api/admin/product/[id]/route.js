import { prisma } from "@/lib/prisma";
import { isStaffSession } from "@/lib/authCheck";
import { NextResponse } from "next/server";

// GET /api/admin/product/{id}
// Public for active products. Staff also get hidden products and the cost price.
export async function GET(request, { params }) {
  const { id } = await params;

  try {
    const isStaff = await isStaffSession();

    const product = await prisma.product.findUnique({
      where: { id },
      ...(isStaff ? { omit: { buyingPrice: false } } : {}),
      include: {
        category: { select: { name: true } },
        images: { select: { url: true } },
        reviews: { where: { isApproved: true }, select: { rating: true } },
      },
    });

    if (!product || (!product.isActive && !isStaff)) {
      return NextResponse.json({ error: "Product not found" }, { status: 404 });
    }

    const productWithRating = {
      ...product,
      rating:
        product.reviews.length > 0
          ? (
              product.reviews.reduce((sum, review) => sum + review.rating, 0) /
              product.reviews.length
            ).toFixed(1)
          : "N/A",
    };

    return NextResponse.json({ product: productWithRating }, { status: 200 });
  } catch (error) {
    console.error("Error fetching product:", error);
    return NextResponse.json({ error: "Failed to fetch product" }, { status: 500 });
  }
}
