// app/api/upload/route.js — admin media library (staff only).
import { NextResponse } from "next/server";
import ImageKit from "imagekit";
import { prisma } from "@/lib/prisma";
import { requireAuthenticatedUser } from "@/lib/authCheck";
import { detectImageType, safeFileName } from "@/lib/image-file";
import { cleanText } from "@/lib/sanitize";

export const runtime = "nodejs";

const MAX_SIZE = 10 * 1024 * 1024; // 10MB
const MAX_FILES = 10;

export async function GET(request) {
  const authCheck = await requireAuthenticatedUser(request);

  if (authCheck) return authCheck;
  const { searchParams } = new URL(request.url);
  const page = Math.max(1, parseInt(searchParams.get("page")) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(searchParams.get("limit")) || 20));
  const search = (searchParams.get("search") || "").trim().slice(0, 100);

  try {
    const where = search
      ? {
          OR: [
            { title: { contains: search } },
            { altText: { contains: search } },
          ],
        }
      : {};

    const [images, total] = await Promise.all([
      prisma.media.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { createdAt: "desc" },
      }),
      prisma.media.count({ where }),
    ]);

    return NextResponse.json({ images, total }, { status: 200 });
  } catch (error) {
    console.error("Error fetching images:", error);
    return NextResponse.json({ error: "Failed to fetch images" }, { status: 500 });
  }
}

export async function POST(request) {
  const authCheck = await requireAuthenticatedUser(request);

  if (authCheck) return authCheck;
  try {
    const formData = await request.formData();
    const files = formData.getAll("files").filter((f) => f && typeof f !== "string");
    const titles = formData.getAll("titles");
    const altTexts = formData.getAll("altTexts");

    if (files.length === 0) {
      return NextResponse.json({ error: "No images were selected." }, { status: 400 });
    }
    if (files.length > MAX_FILES) {
      return NextResponse.json(
        { error: `Maximum ${MAX_FILES} images allowed.` },
        { status: 400 }
      );
    }

    // Check every file before uploading any of them. The type comes from the
    // file's own bytes, not from the name or MIME type the browser sent.
    const prepared = [];
    for (const file of files) {
      if (file.size > MAX_SIZE) {
        return NextResponse.json(
          { error: "File size too large. Each file must be under 10MB." },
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
      prepared.push({ buffer, fileName: safeFileName(file.name, type.ext) });
    }

    const imagekit = new ImageKit({
      publicKey: process.env.IMAGEKIT_PUBLIC_KEY,
      privateKey: process.env.IMAGEKIT_PRIVATE_KEY,
      urlEndpoint: process.env.IMAGEKIT_URL_ENDPOINT,
    });

    const uploadedMedia = [];
    for (let i = 0; i < prepared.length; i++) {
      const uploadResponse = await imagekit.upload({
        file: prepared[i].buffer,
        fileName: prepared[i].fileName,
        folder: "/Uploads",
        useUniqueFileName: true,
      });

      uploadedMedia.push({
        url: uploadResponse.url,
        title: cleanText(titles[i], 255) || null,
        altText: cleanText(altTexts[i], 255) || null,
      });
    }

    await prisma.media.createMany({ data: uploadedMedia });

    return NextResponse.json({ uploaded: uploadedMedia }, { status: 201 });
  } catch (error) {
    console.error("Error uploading images:", error);
    return NextResponse.json({ error: "Failed to upload images" }, { status: 500 });
  }
}
