import { revalidateTag } from "next/cache";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAuthenticatedUser, requireSignedInUser } from "@/lib/authCheck";
import { updateOrderAsAdmin } from "@/lib/order-update";

export async function GET(request, { params }) {
  try {
    const auth = await requireSignedInUser();
    if (auth.response) return auth.response;

    const { id } = await params;
    if (!id) {
      return NextResponse.json({ error: "Missing orderId" }, { status: 400 });
    }
    const order = await prisma.order.findUnique({
      where: { id: id },
      include: {
        user: { select: { id: true, email: true, name: true } },
        shippingAddress: true,
        paymentMethod: {
          select: {
            id: true,
            name: true,
            accountNumber: true,
            instructions: true,
            isCashOnDelivery: true,
          },
        },
        items: {
          include: {
            product: {
              select: {
                id: true,
                name: true,
                price: true,
                mainImage: true,
                slug: true,
              },
            },
          },
        },
        invoice: { select: { id: true } },
      },
    });
    // Customers may only view their own orders.
    if (!order || (!auth.isAdmin && order.userId !== auth.user.id)) {
      return NextResponse.json({ error: "Order not found" }, { status: 404 });
    }

    // Cost and profit figures are for staff only.
    if (!auth.isAdmin) {
      order.items = order.items.map(
        ({ buyingPrice, sellingPrice, totalCost, totalRevenue, totalProfit, ...item }) => item
      );
      delete order.idempotencyKey;
    }
    return NextResponse.json({ order }, { status: 200 });
  } catch (error) {
    console.error("Error fetching order:", error);
    return NextResponse.json(
      { error: "Failed to fetch order" },
      { status: 500 }
    );
  }
}

export async function PATCH(request, { params }) {
  const authCheck = await requireAuthenticatedUser(request);
  if (authCheck) return authCheck;

  const { id: orderId } = await params;
  const body = await request.json().catch(() => ({}));
  const response = await updateOrderAsAdmin(orderId, body, { wrap: true });
  // Stock may have changed (cancel/reopen); refresh cached storefront data.
  if (response.ok) revalidateTag("products");
  return response;
}
