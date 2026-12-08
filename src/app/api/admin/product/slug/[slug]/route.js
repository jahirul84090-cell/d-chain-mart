import { prisma } from "@/lib/prisma";
import { isStaffSession } from "@/lib/authCheck";
import { sanitizeRichText } from "@/lib/sanitize";
import { NextResponse } from "next/server";

// GET /api/admin/product/slug/{slug}
// Public for active products; hidden products are only returned to staff.
// A GET must not change data, so view counting does not happen here.
export async function GET(request, { params }) {
  const { slug } = await params;

  try {
    const product = await prisma.product.findUnique({
      where: { slug },
      include: {
        category: { select: { name: true, slug: true } },
        images: { select: { url: true } },
        reviews: {
          where: { isApproved: true },
          orderBy: { createdAt: "desc" },
          select: {
            rating: true,
            content: true,
            createdAt: true,
            user: { select: { name: true, image: true } },
            images: { select: { url: true } },
          },
        },
      },
    });

    if (!product || (!product.isActive && !(await isStaffSession()))) {
      return NextResponse.json({ message: "Product not found." }, { status: 404 });
    }

    const reviewsData = product.reviews || [];
    const averageRating =
      reviewsData.length > 0
        ? parseFloat(
            (
              reviewsData.reduce((sum, review) => sum + review.rating, 0) /
              reviewsData.length
            ).toFixed(1)
          )
        : null;

    return NextResponse.json(
      {
        product: {
          ...product,
          description: sanitizeRichText(product.description),
          averageRating,
        },
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("Error fetching product:", error);
    return NextResponse.json({ message: "Failed to fetch product data." }, { status: 500 });
  }
}
