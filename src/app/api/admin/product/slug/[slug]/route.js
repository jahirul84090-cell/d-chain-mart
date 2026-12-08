import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/user";
import { isAdminUser } from "@/lib/loan-utils";
import { productProjection } from "@/lib/productSelect";
import { NextResponse } from "next/server";

export async function GET(request, { params }) {
  // Next 15 hands route handlers an async params object.
  const { slug } = await params;

  try {
    // Public GET (see the whitelist in src/middleware.js). This is the product
    // page endpoint, so it is the one that was handing the store's purchase cost
    // to every visitor.
    const isAdmin = isAdminUser(await getCurrentUser());

    const product = await prisma.product.findUnique({
      where: { slug },
      ...productProjection({
        isAdmin,
        relations: {
          category: {
            select: { name: true },
          },
          images: {
            select: { url: true },
          },
          reviews: {
            where: { isApproved: true },
            select: {
              rating: true,
              content: true,
              createdAt: true,
              user: {
                select: {
                  name: true,
                  image: true,
                },
              },
              images: {
                select: {
                  url: true,
                },
              },
            },
          },
        },
      }),
    });

    if (!product) {
      return NextResponse.json(
        { message: "Product not found." },
        { status: 404 }
      );
    }
    await prisma.product.update({
      where: { slug },
      data: {
        views: {
          increment: 1,
        },
      },
    });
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

    const productWithRating = {
      ...product,
      averageRating: averageRating,
    };

    return NextResponse.json({ product: productWithRating }, { status: 200 });
  } catch (error) {
    console.error("Error fetching product:", error);
    return NextResponse.json(
      { message: "Failed to fetch product data." },
      { status: 500 }
    );
  }
}
