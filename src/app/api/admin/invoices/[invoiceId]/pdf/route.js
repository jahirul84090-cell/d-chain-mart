// src/app/api/admin/invoices/[invoiceId]/pdf/route.js

import { getInvoiceWithOrderDetails } from "@/lib/ordershelper/orderhelper";
import { sendInvoiceEmail } from "@/lib/otpinvoice";
import { generatePdfBuffer } from "@/lib/pdfgeneratehelper";

import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/user";

const ADMIN_ROLES = ["ADMIN", "SUPER_ADMIN"];

/**
 * Loads an invoice and authorizes the caller for it.
 *
 * Invoices carry the customer's name, email, full shipping address and every
 * line item, so this must never be reachable by invoice id alone: the ids are
 * enumerable and middleware only proves that *some* session exists.
 *
 * Returns { invoice } on success or { response } to return to the caller.
 */
async function loadAuthorizedInvoice(invoiceId) {
  const currentUser = await getCurrentUser();

  if (!currentUser) {
    return {
      response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
    };
  }

  const invoice = await getInvoiceWithOrderDetails(invoiceId);

  if (!invoice || !invoice.order) {
    return {
      response: NextResponse.json(
        { error: "Invoice or Order not found" },
        { status: 404 }
      ),
    };
  }

  if (
    !ADMIN_ROLES.includes(currentUser.role) &&
    invoice.order.userId !== currentUser.id
  ) {
    return {
      response: NextResponse.json({ error: "Forbidden" }, { status: 403 }),
    };
  }

  return { invoice };
}

export async function GET(request, { params }) {
  try {
    const { invoiceId } = await params;
    const { invoice, response } = await loadAuthorizedInvoice(invoiceId);
    if (response) return response;

    const pdfBuffer = await generatePdfBuffer(invoice);

    return new NextResponse(pdfBuffer, {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="invoice-${invoice.invoiceNumber}.pdf"`,
      },
    });
  } catch (error) {
    console.error("Error generating invoice PDF:", error);
    return NextResponse.json(
      { error: "Failed to generate PDF." },
      { status: 500 }
    );
  }
}

export async function POST(request, { params }) {
  try {
    const { invoiceId } = await params;

    // Sending mail on demand is a staff action — a customer has no reason to
    // trigger it, and letting them would turn this into a mail relay.
    const currentUser = await getCurrentUser();
    if (!currentUser || !ADMIN_ROLES.includes(currentUser.role)) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const invoice = await getInvoiceWithOrderDetails(invoiceId);

    if (!invoice || !invoice.order) {
      return NextResponse.json(
        { error: "Invoice or Order not found" },
        { status: 404 }
      );
    }

    const pdfBuffer = await generatePdfBuffer(invoice);
    const emailResult = await sendInvoiceEmail({
      recipientEmail: invoice.order.user.email,
      recipientName: invoice.order.user.name,
      invoiceNumber: invoice.invoiceNumber,
      orderId: invoice.order.id,
      orderTotal: invoice.order.orderTotal,
      pdfBuffer,
    });

    if (emailResult.success) {
      return NextResponse.json(
        { message: "Invoice email sent successfully" },
        { status: 200 }
      );
    } else {
      return NextResponse.json(
        { error: emailResult.error || "Failed to send invoice email." },
        { status: 500 }
      );
    }
  } catch (error) {
    console.error("Error sending invoice email:", error);
    return NextResponse.json(
      { error: "Failed to send invoice email." },
      { status: 500 }
    );
  }
}
