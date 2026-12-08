// app/api/admin/products/route.js
import { requireAuthenticatedUser } from "@/lib/authCheck";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/user";
import { isAdminUser } from "@/lib/loan-utils";
import { productProjection } from "@/lib/productSelect";
import { NextResponse } from "next/server";

/**
 * Validates a money field.
 *
 * `!price` was used before, which rejects a legitimate price of 0 — a free
 * item or a giveaway could not be saved — while accepting the string "abc",
 * since parseFloat("abc") only became NaN further down at write time.
 */
function parseMoney(value) {
  if (value === undefined || value === null || value === "") return null;
  const amount = Number(value);
  return Number.isFinite(amount) && amount >= 0 ? amount : null;
}

function parseCount(value) {
  if (value === undefined || value === null || value === "") return 0;
  const count = Number(value);
  return Number.isInteger(count) && count >= 0 ? count : null;
}

/**
 * Turns a write failure into a message the operator can act on.
 *
 * `slug` is unique in the schema. Both handlers checked for a clash with a
 * separate findFirst first, which is a race — two saves in the same instant
 * both see a free slug — and when the constraint then fired, the raw Prisma
 * text was returned to the browser instead of the friendly message the check
 * was there to produce.
 */
function describeWriteError(error) {
  if (error?.code === "P2002") {
    const target = String(error?.meta?.target ?? "");
    if (target.includes("slug")) {
      return {
        status: 400,
        error: "That slug is already in use. Please choose a different one.",
      };
    }
    return { status: 400, error: "That value must be unique." };
  }

  if (error?.code === "P2025") {
    return { status: 404, error: "Product not found." };
  }

  if (error?.code === "P2003") {
    return { status: 400, error: "The selected category no longer exists." };
  }

  return { status: 500, error: "The product could not be saved." };
}

export async function POST(request) {
  try {
    const authCheck = await requireAuthenticatedUser(request);

    if (authCheck) return authCheck;
    const data = await request.json();
    const {
      name,
      slug,
      description,
      shortdescription, // New field
      price,
      buyingPrice,
      oldPrice, // New field
      discount, // New field
      stockAmount,
      availableSizes,
      availableColors,
      isFeatured,
      isActive,
      isPopular,
      isNewArrival,
      isSlider,
      categoryId,
      mainImage,
      images,
    } = data;

    if (!name || !slug || !shortdescription || !categoryId || !mainImage) {
      return NextResponse.json(
        { error: "Missing required fields" },
        { status: 400 }
      );
    }

    const sellingPrice = parseMoney(price);
    if (sellingPrice === null) {
      return NextResponse.json(
        { error: "Price must be a number of 0 or more." },
        { status: 400 }
      );
    }

    // Optional, but must be a valid amount when supplied. Defaults to 0, which
    // is what the column did before any UI captured it.
    const costPrice = buyingPrice === undefined ? 0 : parseMoney(buyingPrice);
    if (costPrice === null) {
      return NextResponse.json(
        { error: "Buying price must be a number of 0 or more." },
        { status: 400 }
      );
    }

    const stock = parseCount(stockAmount);
    if (stock === null) {
      return NextResponse.json(
        { error: "Stock amount must be a whole number of 0 or more." },
        { status: 400 }
      );
    }

    const product = await prisma.product.create({
      data: {
        name,
        slug,
        description,
        shortdescription, // New field
        price: sellingPrice,
        // The purchase cost. Nothing wrote this column before, so it sat at its
        // 0 default on every product — which meant the cost, revenue and profit
        // figures snapshotted onto each OrderItem at checkout were all zero and
        // every margin report read as pure profit.
        buyingPrice: costPrice,
        oldPrice: parseMoney(oldPrice),
        discount: discount ? parseInt(discount) : 0, // New field, handle optional
        stockAmount: stock,
        availableSizes,
        availableColors,
        isFeatured: !!isFeatured,
        isPopular: !!isPopular,
        isNewArrival: !!isNewArrival,
        isSlider: !!isSlider,
        isActive: !!isActive,
        categoryId,
        mainImage,
        images: {
          create: images ? images.map((url) => ({ url })) : [],
        },
      },
      include: { images: true },
    });

    return NextResponse.json(product, { status: 201 });
  } catch (error) {
    console.error("Error creating product:", error);
    const { status, error: message } = describeWriteError(error);
    return NextResponse.json({ error: message }, { status });
  }
}

export async function PATCH(request) {
  try {
    const authCheck = await requireAuthenticatedUser(request);

    if (authCheck) return authCheck;
    const data = await request.json();
    const {
      id,
      name,
      slug,
      isActive,
      description,
      shortdescription, // New field
      price,
      buyingPrice,
      oldPrice, // New field
      discount, // New field
      stockAmount,
      availableSizes,
      availableColors,
      isFeatured,
      isPopular,
      isNewArrival,
      isSlider,
      categoryId,
      mainImage,
      images,
    } = data;

    if (!id || !name || !slug || !shortdescription || !categoryId || !mainImage) {
      return NextResponse.json(
        { error: "Missing required fields" },
        { status: 400 }
      );
    }

    const sellingPrice = parseMoney(price);
    if (sellingPrice === null) {
      return NextResponse.json(
        { error: "Price must be a number of 0 or more." },
        { status: 400 }
      );
    }

    const costPrice = buyingPrice === undefined ? 0 : parseMoney(buyingPrice);
    if (costPrice === null) {
      return NextResponse.json(
        { error: "Buying price must be a number of 0 or more." },
        { status: 400 }
      );
    }

    const stock = parseCount(stockAmount);
    if (stock === null) {
      return NextResponse.json(
        { error: "Stock amount must be a whole number of 0 or more." },
        { status: 400 }
      );
    }

    const product = await prisma.product.update({
      where: { id },
      data: {
        name,
        slug,
        description,
        shortdescription, // New field
        price: sellingPrice,
        buyingPrice: costPrice,
        oldPrice: parseMoney(oldPrice),
        discount: discount ? parseInt(discount) : 0, // New field, handle optional
        stockAmount: stock,
        availableSizes,
        availableColors,
        isFeatured: !!isFeatured,
        isPopular: !!isPopular,
        isNewArrival: !!isNewArrival,
        isSlider: !!isSlider,
        isActive: !!isActive,
        categoryId,
        mainImage,
        images: {
          deleteMany: {}, // Clear existing images
          create: images ? images.map((url) => ({ url })) : [],
        },
      },
      include: { images: true },
    });

    return NextResponse.json(product, { status: 200 });
  } catch (error) {
    console.error("Error updating product:", error);
    const { status, error: message } = describeWriteError(error);
    return NextResponse.json({ error: message }, { status });
  }
}

export async function DELETE(request) {
  try {
    const authCheck = await requireAuthenticatedUser(request);
    if (authCheck) return authCheck;

    const { id } = await request.json();
    if (!id) {
      return NextResponse.json({ error: "Missing product ID" }, { status: 400 });
    }

    // Check orders
    const orderCount = await prisma.orderItem.count({
      where: { productId: id },
    });
    if (orderCount > 0) {
      return NextResponse.json(
        { error: "Cannot delete: this product has existing orders." },
        { status: 400 }
      );
    }

    // Check active loan applications
    const loanCount = await prisma.loanApplication.count({
      where: {
        productId: id,
        status: {
          notIn: ["REJECTED", "CANCELLED"],
        },
      },
    });
    if (loanCount > 0) {
      return NextResponse.json(
        { error: "Cannot delete: this product has active loan applications." },
        { status: 400 }
      );
    }

    // Safe to delete — clear dependents in order
    await prisma.$transaction([
      prisma.stockLedger.deleteMany({ where: { productId: id } }),
      // Only delete REJECTED/CANCELLED loans (active ones are blocked above)
      prisma.loanApplication.deleteMany({
        where: {
          productId: id,
          status: { in: ["REJECTED", "CANCELLED"] },
        },
      }),
      prisma.cartItem.deleteMany({ where: { productId: id } }),
      prisma.product.update({
        where: { id },
        data: { wishlists: { set: [] } },
      }),
      prisma.reviewImage.deleteMany({
        where: { review: { productId: id } },
      }),
      prisma.review.deleteMany({ where: { productId: id } }),
      prisma.productImage.deleteMany({ where: { productId: id } }),
      prisma.product.delete({ where: { id } }),
    ]);

    return NextResponse.json({ message: "Product deleted successfully." }, { status: 200 });
  } catch (error) {
    console.error("Error deleting product:", error);
    return NextResponse.json(
      { error: "Failed to delete product: " + error.message },
      { status: 500 }
    );
  }
}

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const search = searchParams.get("search") || "";

  const categoryIds = searchParams.getAll("categoryId") || [];

  const isFeatured =
    searchParams.get("isFeatured") === "true"
      ? true
      : searchParams.get("isFeatured") === "false"
      ? false
      : undefined;
  const isPopular =
    searchParams.get("isPopular") === "true"
      ? true
      : searchParams.get("isPopular") === "false"
      ? false
      : undefined;
  const isNewArrival =
    searchParams.get("isNewArrival") === "true"
      ? true
      : searchParams.get("isNewArrival") === "false"
      ? false
      : undefined;
  const isSlider =
    searchParams.get("isSlider") === "true"
      ? true
      : searchParams.get("isSlider") === "false"
      ? false
      : undefined;
  const isActive =
    searchParams.get("isActive") === "true"
      ? true
      : searchParams.get("isActive") === "false"
      ? false
      : undefined;
  const minPrice = searchParams.get("minPrice")
    ? parseFloat(searchParams.get("minPrice"))
    : undefined;
  const maxPrice = searchParams.get("maxPrice")
    ? parseFloat(searchParams.get("maxPrice"))
    : undefined;
  const minRating = searchParams.get("minRating")
    ? parseFloat(searchParams.get("minRating"))
    : undefined;

  const sortBy = searchParams.get("sortBy") || "newest";
  const orderBy = {};

  switch (sortBy) {
    case "price-asc":
      orderBy.price = "asc";
      break;
    case "price-desc":
      orderBy.price = "desc";
      break;
    case "stock-asc":
      orderBy.stockAmount = "asc";
      break;
    case "stock-desc":
      orderBy.stockAmount = "desc";
      break;
    case "oldest":
      orderBy.createdAt = "asc";
      break;
    case "newest":
    default:
      orderBy.createdAt = "desc";
      break;
  }

  const page = parseInt(searchParams.get("page")) || 1;
  const limit = parseInt(searchParams.get("limit")) || 20;

  try {
    const where = {
      AND: [
        search ? { name: { contains: search } } : {},

        // FIX: Use 'in' operator when categoryIds is an array
        categoryIds.length > 0 ? { categoryId: { in: categoryIds } } : {},

        isFeatured !== undefined ? { isFeatured } : {},
        isPopular !== undefined ? { isPopular } : {},
        isNewArrival !== undefined ? { isNewArrival } : {},
        isSlider !== undefined ? { isSlider } : {},
        isActive !== undefined ? { isActive } : {},
        minPrice !== undefined && maxPrice !== undefined
          ? { price: { gte: minPrice, lte: maxPrice } }
          : minPrice !== undefined
          ? { price: { gte: minPrice } }
          : maxPrice !== undefined
          ? { price: { lte: maxPrice } }
          : {},
      ],
    };

    // This GET is whitelisted as public in src/middleware.js, so the caller may
    // be anonymous. Staff get the full row because the dashboard product table
    // and the editor read buyingPrice and views; everyone else gets the
    // storefront projection, which omits them.
    const isAdmin = isAdminUser(await getCurrentUser());

    const [products, total] = await Promise.all([
      prisma.product.findMany({
        where,
        ...productProjection({
          isAdmin,
          relations: {
            category: { select: { name: true } },
            images: { select: { url: true } },
            reviews: { select: { rating: true } },
          },
        }),
        orderBy,
        skip: (page - 1) * limit,
        take: limit,
      }),
      prisma.product.count({ where }),
    ]);

    const productsWithRating = products.map((product) => ({
      ...product,
      rating:
        product.reviews.length > 0
          ? (
              product.reviews.reduce((sum, review) => sum + review.rating, 0) /
              product.reviews.length
            ).toFixed(1)
          : "N/A",
    }));

    const filteredProductsByRating = minRating
      ? productsWithRating.filter((product) => {
          if (product.rating === "N/A") {
            return false;
          }
          return parseFloat(product.rating) >= minRating;
        })
      : productsWithRating;

    return NextResponse.json(
      {
        products: filteredProductsByRating,
        total,
        totalPages: Math.ceil(total / limit),
        currentPage: page,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("Error fetching products:", error);
    return NextResponse.json(
      { error: "Failed to fetch products: " + error.message },
      { status: 500 }
    );
  }
}
