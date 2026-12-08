import { revalidateTag } from "next/cache";
import { requireAuthenticatedUser } from "@/lib/authCheck";
import { prisma } from "@/lib/prisma";
import { cleanText } from "@/lib/sanitize";
import { NextResponse } from "next/server";

const select = {
  id: true,
  city: true,
  country: true,
  amount: true,
  createdAt: true,
  updatedAt: true,
};

const MAX_FEE = 100000;

export async function GET(request) {
  try {
    const { searchParams } = new URL(request.url);
    const country = (searchParams.get("country") || "").trim().slice(0, 60) || null;

    const where = country ? { country: { contains: country } } : {};
    const deliveryFees = await prisma.deliveryFee.findMany({
      where,
      select,
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json({ deliveryFees }, { status: 200 });
  } catch (error) {
    console.error("Error fetching delivery fees:", error);
    return NextResponse.json({ error: "Failed to fetch delivery fees" }, { status: 500 });
  }
}

function readInput(body) {
  const country = cleanText(body?.country, 60);
  const city = cleanText(body?.city, 60) || null;
  const amount = Number.parseFloat(body?.amount);
  if (!country) return { error: "Country is required" };
  if (!Number.isFinite(amount) || amount < 0 || amount > MAX_FEE) {
    return { error: "Amount must be a number of 0 or more" };
  }
  return { data: { country, city, amount: Math.round(amount * 100) / 100 } };
}

const duplicate = () =>
  NextResponse.json({ error: "A delivery fee for this area already exists." }, { status: 409 });

export async function POST(request) {
  try {
    const authCheck = await requireAuthenticatedUser(request);
    if (authCheck) return authCheck;

    const { data, error } = readInput(await request.json().catch(() => ({})));
    if (error) return NextResponse.json({ error }, { status: 400 });

    // MySQL treats NULLs as distinct in unique indexes, so the country-wide
    // row (city empty) is checked by hand.
    if (!data.city) {
      const existing = await prisma.deliveryFee.findFirst({
        where: { country: data.country, city: null },
        select: { id: true },
      });
      if (existing) return duplicate();
    }

    const deliveryFee = await prisma.deliveryFee.create({ data, select });
    revalidateTag("delivery-fees");
    return NextResponse.json({ deliveryFee }, { status: 201 });
  } catch (error) {
    if (error?.code === "P2002") return duplicate();
    console.error("Error creating delivery fee:", error);
    return NextResponse.json({ error: "Failed to create delivery fee" }, { status: 500 });
  }
}

export async function PATCH(request) {
  try {
    const authCheck = await requireAuthenticatedUser(request);
    if (authCheck) return authCheck;

    const body = await request.json().catch(() => ({}));
    if (!body?.id) return NextResponse.json({ error: "Missing id" }, { status: 400 });
    const { data, error } = readInput(body);
    if (error) return NextResponse.json({ error }, { status: 400 });

    if (!data.city) {
      const existing = await prisma.deliveryFee.findFirst({
        where: { country: data.country, city: null, NOT: { id: body.id } },
        select: { id: true },
      });
      if (existing) return duplicate();
    }

    const deliveryFee = await prisma.deliveryFee.update({ where: { id: body.id }, data, select });
    revalidateTag("delivery-fees");
    return NextResponse.json({ deliveryFee }, { status: 200 });
  } catch (error) {
    if (error?.code === "P2002") return duplicate();
    if (error?.code === "P2025") {
      return NextResponse.json({ error: "Delivery fee not found" }, { status: 404 });
    }
    console.error("Error updating delivery fee:", error);
    return NextResponse.json({ error: "Failed to update delivery fee" }, { status: 500 });
  }
}

export async function DELETE(request) {
  try {
    const authCheck = await requireAuthenticatedUser(request);
    if (authCheck) return authCheck;

    const { id } = await request.json().catch(() => ({}));
    if (!id) {
      return NextResponse.json({ error: "Missing id" }, { status: 400 });
    }

    await prisma.deliveryFee.delete({ where: { id } });
    revalidateTag("delivery-fees");

    return NextResponse.json({ message: "Delivery fee deleted successfully" }, { status: 200 });
  } catch (error) {
    if (error?.code === "P2025") {
      return NextResponse.json({ error: "Delivery fee not found" }, { status: 404 });
    }
    console.error("Error deleting delivery fee:", error);
    return NextResponse.json({ error: "Failed to delete delivery fee" }, { status: 500 });
  }
}
