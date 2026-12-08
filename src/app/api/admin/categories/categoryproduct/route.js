import { prisma } from "@/lib/prisma";
import { PUBLIC_PRODUCT_DETAIL_SELECT } from "@/lib/productSelect";
import { NextResponse } from "next/server";

export async function GET(request) {
  try {
    const categoryWithProducts = await prisma.category.findFirst({
      where: {},
      select: {
        id: true,
        name: true,
        slug: true,
        imageUrl: true,
        // Unprojected, this relation returned whole Product rows — buyingPrice
        // included — on an endpoint that src/middleware.js publishes to
        // anonymous callers. There is no admin variant to serve here: the
        // homepage category strip is the only consumer.
        products: {
          where: {
            isActive: true,
          },
          select: PUBLIC_PRODUCT_DETAIL_SELECT,
          take: 20,
        },
      },
    });

    if (!categoryWithProducts) {
      return NextResponse.json(
        { message: "No categories found" },
        { status: 404 }
      );
    }

    return NextResponse.json(
      { category: categoryWithProducts },
      { status: 200 }
    );
  } catch (error) {
    console.error("Error fetching category and products:", error);
    return NextResponse.json(
      { error: "Failed to fetch category and products" },
      { status: 500 }
    );
  }
}
