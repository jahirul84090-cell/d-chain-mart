import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/user";
import ImageKit from "imagekit";
import { NextResponse } from "next/server";

export async function GET() {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const userData = await prisma.user.findUnique({
      where: { id: user.id },
      select: { id: true, email: true, name: true, image: true },
    });

    if (!userData) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    return NextResponse.json({ user: userData }, { status: 200 });
  } catch (error) {
    console.error("Error fetching profile:", error);
    return NextResponse.json(
      { error: "Failed to fetch profile: " + error.message },
      { status: 500 }
    );
  }
}

// Mirrors the client-side rules in the profile form. The browser checks were
// the only ones that existed, so a direct request could push a file of any
// size and any type straight into ImageKit.
const MAX_AVATAR_BYTES = 1 * 1024 * 1024;
const ALLOWED_AVATAR_TYPES = ["image/jpeg", "image/jpg", "image/png"];
const MAX_NAME_LENGTH = 80;

const EXTENSION_BY_TYPE = {
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/png": "png",
};

// Ensure you have initialized your ImageKit client
const imagekit = new ImageKit({
  publicKey: process.env.IMAGEKIT_PUBLIC_KEY,
  privateKey: process.env.IMAGEKIT_PRIVATE_KEY,
  urlEndpoint: process.env.IMAGEKIT_URL_ENDPOINT,
});

export async function PATCH(request) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const formData = await request.formData();
    const name = formData.get("name");
    const image = formData.get("image");

    const trimmedName = String(name || "").trim();

    if (!trimmedName) {
      return NextResponse.json({ error: "Name is required" }, { status: 400 });
    }

    if (trimmedName.length > MAX_NAME_LENGTH) {
      return NextResponse.json(
        { error: `Name must be ${MAX_NAME_LENGTH} characters or fewer.` },
        { status: 400 }
      );
    }

    // Prepare the data object for the update
    const updateData = {
      name: trimmedName,
      updatedAt: new Date(),
    };

    if (image && image instanceof File && image.size > 0) {
      if (!ALLOWED_AVATAR_TYPES.includes(image.type)) {
        return NextResponse.json(
          { error: "Profile photos must be a JPEG or PNG image." },
          { status: 400 }
        );
      }

      if (image.size > MAX_AVATAR_BYTES) {
        return NextResponse.json(
          { error: "Profile photos must be under 1MB." },
          { status: 400 }
        );
      }

      const arrayBuffer = await image.arrayBuffer();
      const buffer = Buffer.from(arrayBuffer);

      const uploadResponse = await imagekit.upload({
        file: buffer,
        // The extension used to be hardcoded to .jpg regardless of the
        // actual format.
        fileName: `profile-${user.id}-${Date.now()}.${
          EXTENSION_BY_TYPE[image.type] || "jpg"
        }`,
        folder: "/profiles",
      });
      // Only set the new image URL if an image was uploaded
      updateData.image = uploadResponse.url;
    }

    const updatedUser = await prisma.user.update({
      where: { id: user.id },
      data: updateData,
      select: { id: true, email: true, name: true, image: true },
    });

    return NextResponse.json({ user: updatedUser }, { status: 200 });
  } catch (error) {
    console.error("Error updating profile:", error);
    return NextResponse.json(
      { error: "Failed to update profile: " + error.message },
      { status: 500 }
    );
  }
}
