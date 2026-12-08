// app/api/reviews/route.js

import { prisma } from "@/lib/prisma";
import ImageKit from "imagekit";
import { NextResponse } from "next/server";
import { requireAuthenticatedUser } from "@/lib/authCheck";
import { getCurrentUser } from "@/lib/user";
import { detectImageType } from "@/lib/image-file";
import { cleanText } from "@/lib/sanitize";
import { limitRequest } from "@/lib/rate-limit";

export const runtime = "nodejs";

const MAX_REVIEW_LENGTH = 2000;
const MAX_TITLE_LENGTH = 100;

export async function POST(request) {
  try {
    const current = await getCurrentUser();
    if (!current) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const limited = limitRequest(request, "review", {
      key: current.id,
      limit: 10,
      windowMs: 60 * 60 * 1000,
    });
    if (limited) return limited;

    const formData = await request.formData();
    const rawText = String(formData.get("reviewText") ?? "").trim();
    if (rawText.length > MAX_REVIEW_LENGTH) {
      return NextResponse.json(
        { error: `Your review is too long. Please keep it under ${MAX_REVIEW_LENGTH} characters.` },
        { status: 400 }
      );
    }
    const reviewText = cleanText(rawText, MAX_REVIEW_LENGTH);
    const title = cleanText(formData.get("title"), MAX_TITLE_LENGTH);
    const rating = parseInt(formData.get("rating"));
    const productId = String(formData.get("productId") ?? "");
    // Always review as the signed-in user, never a client-supplied id.
    const userId = current.id;
    const files = formData.getAll("images").filter((f) => f && typeof f !== "string");

    // Validate input
    if (!reviewText && files.length === 0) {
      return NextResponse.json(
        { error: "Review text or images required" },
        { status: 400 }
      );
    }
    if (!productId) {
      return NextResponse.json(
        { error: "Product ID is required" },
        { status: 400 }
      );
    }

    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      return NextResponse.json(
        { error: "Rating must be between 1 and 5" },
        { status: 400 }
      );
    }

    // Only customers with a delivered, paid order for this product may review it.
    const [purchase, existingReview] = await Promise.all([
      prisma.order.findFirst({
        where: {
          userId,
          status: "DELIVERED",
          isPaid: true,
          items: { some: { productId } },
        },
        select: { id: true },
      }),
      prisma.review.findFirst({
        where: { productId, userId },
        select: { id: true },
      }),
    ]);

    if (!purchase) {
      return NextResponse.json(
        { error: "You can only review products you have purchased." },
        { status: 403 }
      );
    }
    if (existingReview) {
      return NextResponse.json(
        { error: "You have already reviewed this product." },
        { status: 409 }
      );
    }

    // Validate number of files
    const maxFiles = 5;
    if (files.length > maxFiles) {
      return NextResponse.json(
        { error: `Maximum ${maxFiles} images allowed.` },
        { status: 400 }
      );
    }

    // Validate file sizes and real file types (from the bytes, not the name).
    const maxSize = 10 * 1024 * 1024; // 10MB
    const prepared = [];
    for (const file of files) {
      if (file.size > maxSize) {
        return NextResponse.json(
          { error: "File size too large. Each image must be under 10MB." },
          { status: 400 }
        );
      }
      const buffer = Buffer.from(await file.arrayBuffer());
      const type = detectImageType(buffer);
      if (!type) {
        return NextResponse.json(
          { error: "File type not allowed. Only JPG, PNG and WebP images are supported." },
          { status: 400 }
        );
      }
      prepared.push({ buffer, ext: type.ext });
    }

    // Initialize ImageKit
    const imagekit = new ImageKit({
      publicKey: process.env.IMAGEKIT_PUBLIC_KEY,
      privateKey: process.env.IMAGEKIT_PRIVATE_KEY,
      urlEndpoint: process.env.IMAGEKIT_URL_ENDPOINT,
    });

    // Upload files to ImageKit
    const uploadedImages = [];
    for (const [index, item] of prepared.entries()) {
      const uploadResponse = await imagekit.upload({
        file: item.buffer,
        fileName: `review-${productId.slice(0, 8)}-${index + 1}.${item.ext}`,
        folder: "/reviews",
        useUniqueFileName: true,
      });

      uploadedImages.push({
        url: uploadResponse.url,
      });
    }

    // Save review and images to database
    const review = await prisma.review.create({
      data: {
        productId,
        userId,
        rating,
        title: title || null,
        content: reviewText,
        images: {
          create: uploadedImages.map((image) => ({ url: image.url })),
        },
      },
    });

    return NextResponse.json(
      { message: "Review submitted successfully", review },
      { status: 201 }
    );
  } catch (error) {
    if (error?.code === "P2002") {
      return NextResponse.json(
        { error: "You have already reviewed this product." },
        { status: 409 }
      );
    }
    console.error("Error submitting review:", error);
    return NextResponse.json(
      { error: "Failed to submit review" },
      { status: 500 }
    );
  }
}

export async function GET(request) {
  const authCheck = await requireAuthenticatedUser(request);

  if (authCheck) return authCheck;
  const { searchParams } = new URL(request.url);
  const page = Math.max(1, parseInt(searchParams.get("page")) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(searchParams.get("limit")) || 10));
  const filter = searchParams.get("filter");
  const email = searchParams.get("email");

  const skip = (page - 1) * limit;

  const where = {};
  if (filter === "approved") {
    where.isApproved = true;
  } else if (filter === "pending") {
    where.isApproved = false;
  }

  if (email) {
    where.user = {
      email: {
        contains: email,
      },
    };
  }

  try {
    const [reviews, totalCount] = await prisma.$transaction([
      prisma.review.findMany({
        skip: skip,
        take: limit,
        where: where,
        include: {
          product: { select: { name: true } },
          user: { select: { name: true, email: true } },
          images: { select: { url: true } },
        },
        orderBy: {
          createdAt: "desc",
        },
      }),
      prisma.review.count({ where: where }),
    ]);

    return NextResponse.json({
      reviews,
      totalCount,
      currentPage: page,
      totalPages: Math.ceil(totalCount / limit),
    });
  } catch (error) {
    console.error("Failed to fetch reviews:", error);
    return NextResponse.json(
      { error: "Failed to fetch reviews" },
      { status: 500 }
    );
  }
}
