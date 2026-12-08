import { prisma } from "../prisma";

// Invoice with everything the PDF needs.
export async function getInvoiceWithOrderDetails(invoiceId) {
  try {
    return await prisma.invoice.findUnique({
      where: { id: invoiceId },
      include: {
        order: {
          include: {
            user: { select: { id: true, name: true, email: true, phoneNumber: true } },
            shippingAddress: true,
            paymentMethod: { select: { name: true, isCashOnDelivery: true } },
            items: {
              include: { product: { select: { name: true } } },
            },
          },
        },
      },
    });
  } catch (error) {
    console.error("Error fetching invoice details:", error);
    return null;
  }
}
