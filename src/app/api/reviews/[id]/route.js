import { revalidateTag } from "next/cache";
import { requireAuthenticatedUser } from "@/lib/authCheck";
import { prisma } from "@/lib/prisma";
import { NextResponse } from "next/server";

// PATCH /api/reviews/{id} — approve (default) or hide a review: { isApproved }.
export async function PATCH(request, { params }) {
  const authCheck = await requireAuthenticatedUser(request);

  if (authCheck) return authCheck;
  const { id } = await params;
  try {
    const body = await request.json().catch(() => ({}));
    const isApproved = typeof body?.isApproved === "boolean" ? body.isApproved : true;

    const updatedReview = await prisma.review.update({
      where: { id },
      data: { isApproved },
    });
    // Ratings and review lists on the storefront are cached; refresh them.
    revalidateTag("products");
    return NextResponse.json(updatedReview);
  } catch (error) {
    if (error?.code === "P2025") {
      return NextResponse.json({ error: "Review not found" }, { status: 404 });
    }
    console.error("Failed to update review:", error);
    return NextResponse.json({ error: "Failed to update review" }, { status: 500 });
  }
}

export async function DELETE(request, { params }) {
  const authCheck = await requireAuthenticatedUser(request);

  if (authCheck) return authCheck;
  const { id } = await params;

  try {
    await prisma.$transaction([
      prisma.reviewImage.deleteMany({ where: { reviewId: id } }),
      prisma.review.delete({ where: { id } }),
    ]);
    revalidateTag("products");

    return NextResponse.json({ message: "Review deleted successfully" });
  } catch (error) {
    if (error?.code === "P2025") {
      return NextResponse.json({ error: "Review not found" }, { status: 404 });
    }
    console.error("Failed to delete review:", error);
    return NextResponse.json({ error: "Failed to delete review" }, { status: 500 });
  }
}
