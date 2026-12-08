import { revalidateTag } from "next/cache";
// app/api/admin/products/route.js
import { isStaffSession, requireAuthenticatedUser } from "@/lib/authCheck";
import { prisma } from "@/lib/prisma";
import { NextResponse } from "next/server";
import { normalizeProductInput } from "@/lib/product-input";
import { LOW_STOCK, searchProducts } from "@/lib/product-search";
import { recordSlugChange } from "@/lib/slug-redirect";

const isImageUrl = (value) => typeof value === "string" && /^https:\/\/[^\s"'<>]+$/.test(value);
const MAX_GALLERY = 10;
const galleryFrom = (images) =>
  Array.isArray(images) ? images.filter(isImageUrl).slice(0, MAX_GALLERY) : [];

// Prisma error for a missing related record (e.g. a deleted category).
const isMissingRelation = (error) => error?.code === "P2003";

async function handlePOST(request) {
  try {
    const authCheck = await requireAuthenticatedUser(request);

    if (authCheck) return authCheck;
    const body = await request.json();
    const { data, error } = normalizeProductInput(body);
    if (error) {
      return NextResponse.json({ error }, { status: 400 });
    }

    const existing = await prisma.product.findUnique({
      where: { slug: data.slug },
      select: { id: true },
    });
    if (existing) {
      return NextResponse.json(
        { error: "A product with this slug already exists. Choose another slug." },
        { status: 409 }
      );
    }

    const images = galleryFrom(body.images);
    const product = await prisma.$transaction(async (tx) => {
      const created = await tx.product.create({
        data: {
          ...data,
          images: { create: images.map((url) => ({ url })) },
        },
        include: { images: true },
      });
      if (created.stockAmount > 0) {
        await tx.stockLedger.create({
          data: {
            productId: created.id,
            type: "STOCK_IN",
            quantity: created.stockAmount,
            note: "Opening stock",
          },
        });
      }
      // A product now lives at this slug, so it must not redirect elsewhere.
      await tx.slugRedirect.deleteMany({ where: { type: "product", fromSlug: created.slug } });
      return created;
    });

    return NextResponse.json(product, { status: 201 });
  } catch (error) {
    if (isMissingRelation(error)) {
      return NextResponse.json({ error: "The selected category no longer exists." }, { status: 400 });
    }
    console.error("Error creating product:", error);
    return NextResponse.json(
      { error: "Failed to create product" },
      { status: 500 }
    );
  }
}

async function handlePATCH(request) {
  try {
    const authCheck = await requireAuthenticatedUser(request);

    if (authCheck) return authCheck;
    const body = await request.json();
    if (!body.id) {
      return NextResponse.json({ error: "Missing product ID" }, { status: 400 });
    }

    // Quick toggles from the product list: { id, flags: { isActive: false } }.
    if (body.flags && typeof body.flags === "object") {
      const FLAGS = ["isActive", "isFeatured", "isPopular", "isNewArrival", "isSlider"];
      const flags = Object.fromEntries(
        Object.entries(body.flags).filter(([k, v]) => FLAGS.includes(k) && typeof v === "boolean")
      );
      if (!Object.keys(flags).length) {
        return NextResponse.json({ error: "No valid flags to update" }, { status: 400 });
      }
      const product = await prisma.product.update({
        where: { id: body.id },
        data: flags,
        select: { id: true, ...Object.fromEntries(FLAGS.map((k) => [k, true])) },
      });
      return NextResponse.json(product, { status: 200 });
    }

    const { data, error } = normalizeProductInput(body);
    if (error) {
      return NextResponse.json({ error }, { status: 400 });
    }

    const clash = await prisma.product.findFirst({
      where: { slug: data.slug, NOT: { id: body.id } },
      select: { id: true },
    });
    if (clash) {
      return NextResponse.json(
        { error: "Another product already uses this slug. Choose another slug." },
        { status: 409 }
      );
    }

    const images = galleryFrom(body.images);
    const product = await prisma.$transaction(async (tx) => {
      const before = await tx.product.findUnique({
        where: { id: body.id },
        select: { slug: true, stockAmount: true },
      });
      if (!before) return null;

      const updated = await tx.product.update({
        where: { id: body.id },
        data: {
          ...data,
          images: {
            deleteMany: {}, // replace the gallery with the submitted list
            create: images.map((url) => ({ url })),
          },
        },
        include: { images: true },
      });

      // Stock edited by hand in the form is recorded in the stock history.
      const diff = updated.stockAmount - before.stockAmount;
      if (diff !== 0) {
        await tx.stockLedger.create({
          data: {
            productId: updated.id,
            type: "ADJUSTMENT",
            quantity: diff,
            note: `Stock changed from ${before.stockAmount} to ${updated.stockAmount} in the product form`,
          },
        });
      }

      // Keep the old product URL working.
      await recordSlugChange("product", before.slug, updated.slug, tx);
      return updated;
    });

    if (!product) {
      return NextResponse.json({ error: "Product not found" }, { status: 404 });
    }
    return NextResponse.json(product, { status: 200 });
  } catch (error) {
    if (isMissingRelation(error)) {
      return NextResponse.json({ error: "The selected category no longer exists." }, { status: 400 });
    }
    if (error?.code === "P2025") {
      return NextResponse.json({ error: "Product not found" }, { status: 404 });
    }
    console.error("Error updating product:", error);
    return NextResponse.json(
      { error: "Failed to update product" },
      { status: 500 }
    );
  }
}

async function handleDELETE(request) {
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
      { error: "Failed to delete product" },
      { status: 500 }
    );
  }
}

const readFlag = (searchParams, name) =>
  searchParams.get(name) === "true" ? true : searchParams.get(name) === "false" ? false : undefined;
const readNumber = (searchParams, name) =>
  searchParams.get(name) ? parseFloat(searchParams.get(name)) : undefined;

export async function GET(request) {
  const { searchParams } = new URL(request.url);

  try {
    // Customers only ever see live products; staff can also list hidden ones.
    const staff = await isStaffSession();

    const result = await searchProducts(
      {
        search: searchParams.get("search"),
        categoryIds: searchParams.getAll("categoryId"),
        isFeatured: readFlag(searchParams, "isFeatured"),
        isPopular: readFlag(searchParams, "isPopular"),
        isNewArrival: readFlag(searchParams, "isNewArrival"),
        isSlider: readFlag(searchParams, "isSlider"),
        isActive: staff ? readFlag(searchParams, "isActive") : true,
        // Admin stock filter: "out" (none left) or "low" (1-5 left).
        stock: staff ? searchParams.get("stock") : undefined,
        minPrice: readNumber(searchParams, "minPrice"),
        maxPrice: readNumber(searchParams, "maxPrice"),
        minRating: readNumber(searchParams, "minRating"),
        sortBy: searchParams.get("sortBy") || "newest",
        page: searchParams.get("page"),
        limit: searchParams.get("limit"),
      },
      { includeCost: staff }
    );

    // Tab counts for the admin product list.
    const counts = staff
      ? Object.fromEntries(
          await Promise.all(
            Object.entries({
              all: {},
              active: { isActive: true },
              hidden: { isActive: false },
              out: { stockAmount: { lte: 0 } },
              low: { stockAmount: { gt: 0, lte: LOW_STOCK } },
            }).map(async ([key, extra]) => [key, await prisma.product.count({ where: extra })])
          )
        )
      : undefined;

    return NextResponse.json(
      {
        products: result.products,
        total: result.total,
        ...(counts && { counts }),
        totalPages: result.totalPages,
        currentPage: result.currentPage,
      },
      { status: 200 }
    );
  } catch (error) {
    console.error("Error fetching products:", error);
    return NextResponse.json(
      { error: "Failed to fetch products" },
      { status: 500 }
    );
  }
}

// Refresh cached storefront data after a successful change.
export async function POST(...args) {
  const response = await handlePOST(...args);
  if (response?.ok) {
    revalidateTag("products");
  }
  return response;
}

export async function PATCH(...args) {
  const response = await handlePATCH(...args);
  if (response?.ok) {
    revalidateTag("products");
  }
  return response;
}

export async function DELETE(...args) {
  const response = await handleDELETE(...args);
  if (response?.ok) {
    revalidateTag("products");
  }
  return response;
}
