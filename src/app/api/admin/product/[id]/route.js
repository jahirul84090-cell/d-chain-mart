// app/api/admin/products/[id]/route.js
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/user";
import { isAdminUser } from "@/lib/loan-utils";
import { productProjection } from "@/lib/productSelect";
import { NextResponse } from "next/server";

export async function GET(request, { params }) {
  const { id } = await params;

  try {
    // Public GET (see the whitelist in src/middleware.js): cost columns are
    // withheld unless the caller is staff. The dashboard product editor loads
    // this endpoint and needs buyingPrice to populate its form.
    const isAdmin = isAdminUser(await getCurrentUser());

    const product = await prisma.product.findUnique({
      where: { id },
      ...productProjection({
        isAdmin,
        relations: {
          category: { select: { name: true } },
          images: { select: { url: true } },
          reviews: { select: { rating: true } },
        },
      }),
    });

    if (!product) {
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
    return NextResponse.json(
      { error: "Failed to fetch product: " + error.message },
      { status: 500 }
    );
  }
}
