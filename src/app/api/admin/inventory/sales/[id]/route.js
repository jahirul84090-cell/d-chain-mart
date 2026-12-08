import { NextResponse } from "next/server";
import { requireStaff } from "@/lib/authCheck";
import { prisma } from "@/lib/prisma";

export async function DELETE(req, { params }) {
  try {
    // Shop inventory is internal business data: staff only.
    const { user: current, response } = await requireStaff();
    if (response) return response;

    const { id } = await params;
    const sale = await prisma.inventorySale.findUnique({
      where: { id },
    });

    if (!sale) {
      return NextResponse.json(
        { error: "Sale not found." },
        { status: 404 }
      );
    }

    await prisma.$transaction([
      prisma.inventorySale.delete({
        where: { id },
      }),

      prisma.inventoryProduct.update({
        where: {
          id: sale.productId,
        },
        data: {
          stock: {
            increment: sale.qty,
          },
        },
      }),
    ]);

    return NextResponse.json({
      message: "Sale deleted and stock restored.",
    });
  } catch (error) {
    console.error("[DELETE /api/admin/inventory/sales/[id]]", error);

    return NextResponse.json(
      { error: "Internal server error." },
      { status: 500 }
    );
  }
}