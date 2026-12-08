import { revalidateTag } from "next/cache";
import { NextResponse } from "next/server";

import { prisma } from "@/lib/prisma";

import { requireAuthenticatedUser } from "@/lib/authCheck";
import { slugify } from "@/lib/slug";
import { cleanText } from "@/lib/sanitize";
import { recordSlugChange } from "@/lib/slug-redirect";

export async function GET(request) {
  try {
    const categories = await prisma.category.findMany({
      select: {
        id: true,
        name: true,
        slug: true,
        imageUrl: true,
      },
      orderBy: { name: "asc" },
    });
    return NextResponse.json({ categories }, { status: 200 });
  } catch (error) {
    console.error("Error fetching categories:", error);
    return NextResponse.json(
      { error: "Failed to fetch categories" },
      { status: 500 }
    );
  }
}

const isImageUrl = (value) => typeof value === "string" && /^https:\/\/[^\s"'<>]+$/.test(value);

// Validates the form fields shared by create and update.
function readCategoryInput(body) {
  const name = cleanText(body?.name, 80);
  const slug = slugify(body?.slug || name);
  const imageUrl = body?.imageUrl ? String(body.imageUrl).trim() : null;

  if (!name) return { error: "Category name is required" };
  if (!slug) return { error: "Slug may only contain letters, numbers and hyphens" };
  if (imageUrl && !isImageUrl(imageUrl)) return { error: "Image must be an uploaded image URL" };
  return { data: { name, slug, imageUrl } };
}

async function handlePOST(request) {
  const authCheck = await requireAuthenticatedUser(request);

  if (authCheck) return authCheck;
  try {
    const { data, error } = readCategoryInput(await request.json().catch(() => ({})));
    if (error) return NextResponse.json({ error }, { status: 400 });

    const existingCategory = await prisma.category.findFirst({
      where: { OR: [{ name: data.name }, { slug: data.slug }] },
    });
    if (existingCategory) {
      return NextResponse.json(
        {
          error:
            existingCategory.name.toLowerCase() === data.name.toLowerCase()
              ? "Category name already exists"
              : "Slug already exists",
        },
        { status: 400 }
      );
    }

    const category = await prisma.category.create({
      data,
      select: { id: true, name: true, slug: true, imageUrl: true },
    });
    return NextResponse.json(category, { status: 201 });
  } catch (error) {
    console.error("Error creating category:", error);
    return NextResponse.json({ error: "Failed to create category" }, { status: 500 });
  }
}

async function handlePATCH(request) {
  const authCheck = await requireAuthenticatedUser(request);

  if (authCheck) return authCheck;
  try {
    const body = await request.json().catch(() => ({}));
    const id = body?.id;
    if (!id) return NextResponse.json({ error: "ID is required" }, { status: 400 });

    const { data, error } = readCategoryInput(body);
    if (error) return NextResponse.json({ error }, { status: 400 });

    const current = await prisma.category.findUnique({ where: { id }, select: { slug: true } });
    if (!current) return NextResponse.json({ error: "Category not found" }, { status: 404 });

    const existingCategory = await prisma.category.findFirst({
      where: { OR: [{ name: data.name }, { slug: data.slug }], NOT: { id } },
    });
    if (existingCategory) {
      return NextResponse.json(
        {
          error:
            existingCategory.name.toLowerCase() === data.name.toLowerCase()
              ? "Category name already exists"
              : "Slug already exists",
        },
        { status: 400 }
      );
    }

    const category = await prisma.$transaction(async (tx) => {
      const updated = await tx.category.update({
        where: { id },
        data,
        select: { id: true, name: true, slug: true, imageUrl: true },
      });
      // Keep the old category URL working.
      await recordSlugChange("category", current.slug, updated.slug, tx);
      return updated;
    });
    return NextResponse.json(category, { status: 200 });
  } catch (error) {
    console.error("Error updating category:", error);
    return NextResponse.json({ error: "Failed to update category" }, { status: 500 });
  }
}

async function handleDELETE(request) {
  const authCheck = await requireAuthenticatedUser(request);

  if (authCheck) return authCheck;

  try {
    const { id } = await request.json().catch(() => ({}));
    if (!id) {
      return NextResponse.json({ error: "ID is required" }, { status: 400 });
    }

    const productCount = await prisma.product.count({ where: { categoryId: id } });
    if (productCount > 0) {
      return NextResponse.json(
        {
          error: `This category still has ${productCount} product${productCount === 1 ? "" : "s"}. Move or delete them first.`,
        },
        { status: 409 }
      );
    }

    await prisma.category.delete({ where: { id } });
    return NextResponse.json({}, { status: 200 });
  } catch (error) {
    if (error?.code === "P2025") {
      return NextResponse.json({ error: "Category not found" }, { status: 404 });
    }
    console.error("Error deleting category:", error);
    return NextResponse.json({ error: "Failed to delete category" }, { status: 500 });
  }
}

// Refresh cached storefront data after a successful change.
export async function POST(...args) {
  const response = await handlePOST(...args);
  if (response?.ok) {
    revalidateTag("categories"); revalidateTag("products");
  }
  return response;
}

export async function PATCH(...args) {
  const response = await handlePATCH(...args);
  if (response?.ok) {
    revalidateTag("categories"); revalidateTag("products");
  }
  return response;
}

export async function DELETE(...args) {
  const response = await handleDELETE(...args);
  if (response?.ok) {
    revalidateTag("categories"); revalidateTag("products");
  }
  return response;
}
