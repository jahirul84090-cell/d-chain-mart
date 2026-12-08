// app/api/admin/payment-methods/route.js

import { isStaffSession, requireAuthenticatedUser } from "@/lib/authCheck";
import { prisma } from "@/lib/prisma";
import { cleanText } from "@/lib/sanitize";
import { NextResponse } from "next/server";

const select = {
  id: true,
  name: true,
  accountNumber: true,
  instructions: true,
  isCashOnDelivery: true,
  isActive: true,
  createdAt: true,
  updatedAt: true,
};

// Customers see the methods they can pay with; staff also see switched-off
// methods so they can turn them back on.
export async function GET() {
  try {
    const staff = await isStaffSession();
    const paymentMethods = await prisma.paymentMethod.findMany({
      where: staff ? {} : { isActive: true },
      select,
      orderBy: { createdAt: "asc" },
    });
    return NextResponse.json({ paymentMethods }, { status: 200 });
  } catch (error) {
    console.error("Error fetching payment methods:", error);
    return NextResponse.json({ error: "Failed to fetch payment methods" }, { status: 500 });
  }
}

// Reads the editable fields that are present in the body.
function readInput(body, { partial = false } = {}) {
  const data = {};
  if (!partial || body.name !== undefined) {
    data.name = cleanText(body.name, 60);
    if (!data.name) return { error: "Name is required" };
  }
  if (body.accountNumber !== undefined) data.accountNumber = cleanText(body.accountNumber, 60) || null;
  if (body.instructions !== undefined) data.instructions = cleanText(body.instructions, 1000) || null;
  for (const key of ["isActive", "isCashOnDelivery"]) {
    if (body[key] === undefined) continue;
    if (typeof body[key] !== "boolean") return { error: `${key} must be true or false` };
    data[key] = body[key];
  }
  return { data };
}

const duplicateName = () =>
  NextResponse.json({ error: "A payment method with this name already exists." }, { status: 409 });

export async function POST(request) {
  try {
    const authCheck = await requireAuthenticatedUser(request);
    if (authCheck) return authCheck;

    const { data, error } = readInput(await request.json().catch(() => ({})));
    if (error) return NextResponse.json({ error }, { status: 400 });

    const newPaymentMethod = await prisma.paymentMethod.create({ data, select });
    return NextResponse.json(newPaymentMethod, { status: 201 });
  } catch (error) {
    if (error?.code === "P2002") return duplicateName();
    console.error("Error creating payment method:", error);
    return NextResponse.json({ error: "Failed to create payment method" }, { status: 500 });
  }
}

// Only the fields that are sent are changed, so toggling "active" does not
// reset the other settings.
export async function PUT(request) {
  try {
    const authCheck = await requireAuthenticatedUser(request);
    if (authCheck) return authCheck;

    const body = await request.json().catch(() => ({}));
    if (!body.id) {
      return NextResponse.json({ error: "ID is required to update" }, { status: 400 });
    }
    const { data, error } = readInput(body, { partial: true });
    if (error) return NextResponse.json({ error }, { status: 400 });
    if (!Object.keys(data).length) {
      return NextResponse.json({ error: "Nothing to update" }, { status: 400 });
    }

    const updatedPaymentMethod = await prisma.paymentMethod.update({
      where: { id: body.id },
      data,
      select,
    });
    return NextResponse.json(updatedPaymentMethod, { status: 200 });
  } catch (error) {
    if (error?.code === "P2002") return duplicateName();
    if (error?.code === "P2025") {
      return NextResponse.json({ error: "Payment method not found" }, { status: 404 });
    }
    console.error("Error updating payment method:", error);
    return NextResponse.json({ error: "Failed to update payment method" }, { status: 500 });
  }
}

export const PATCH = PUT;

export async function DELETE(request) {
  try {
    const authCheck = await requireAuthenticatedUser(request);
    if (authCheck) return authCheck;

    const { id } = await request.json().catch(() => ({}));
    if (!id) {
      return NextResponse.json({ error: "ID is required to delete" }, { status: 400 });
    }

    // Past orders point at their payment method, so a used method is switched
    // off instead of deleted.
    const used = await prisma.order.count({ where: { paymentMethodId: id } });
    if (used > 0) {
      await prisma.paymentMethod.update({ where: { id }, data: { isActive: false } });
      return NextResponse.json(
        {
          message: `This method is used by ${used} order${used === 1 ? "" : "s"}, so it was switched off instead of deleted.`,
          deactivated: true,
        },
        { status: 200 }
      );
    }

    await prisma.paymentMethod.delete({ where: { id } });
    return NextResponse.json({ message: "Payment method deleted successfully" }, { status: 200 });
  } catch (error) {
    if (error?.code === "P2025") {
      return NextResponse.json({ error: "Payment method not found" }, { status: 404 });
    }
    console.error("Error deleting payment method:", error);
    return NextResponse.json({ error: "Failed to delete payment method" }, { status: 500 });
  }
}
