// src/app/api/admin/invoices/[invoiceId]/pdf/route.js

import { getInvoiceWithOrderDetails } from "@/lib/ordershelper/orderhelper";
import { sendInvoiceEmail } from "@/lib/otpinvoice";
import { generatePdfBuffer } from "@/lib/pdfgeneratehelper";

import { requireSignedInUser } from "@/lib/authCheck";
import { NextResponse } from "next/server";
import { limitRequest } from "@/lib/rate-limit";

export const runtime = "nodejs";

// Building a PDF starts a headless browser, which is expensive. Customers
// get a small allowance; staff get a larger one for daily work.
function limitPdf(request, auth, action) {
  return limitRequest(request, `invoice-${action}`, {
    key: auth.user.id,
    limit: auth.isAdmin ? 120 : action === "email" ? 3 : 10,
    windowMs: 60 * 60 * 1000,
    message: "Too many invoice requests. Please try again later.",
  });
}

// Loads the invoice and confirms the caller is its owner or an admin.
async function loadAuthorizedInvoice(request, params, action) {
  const auth = await requireSignedInUser();
  if (auth.response) return { response: auth.response };

  const limited = limitPdf(request, auth, action);
  if (limited) return { response: limited };

  const { invoiceId } = await params;
  const invoice = await getInvoiceWithOrderDetails(invoiceId);

  if (
    !invoice ||
    !invoice.order ||
    (!auth.isAdmin && invoice.order.userId !== auth.user.id)
  ) {
    return {
      response: NextResponse.json(
        { error: "Invoice or Order not found" },
        { status: 404 }
      ),
    };
  }

  return { invoice };
}

export async function GET(request, { params }) {
  try {
    const { invoice, response } = await loadAuthorizedInvoice(request, params, "download");
    if (response) return response;
    const pdfBuffer = await generatePdfBuffer(invoice);

    return new NextResponse(pdfBuffer, {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="invoice-${String(invoice.invoiceNumber).replace(/[^A-Za-z0-9._-]/g, "")}.pdf"`,
        "Cache-Control": "private, no-store",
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
    const { invoice, response } = await loadAuthorizedInvoice(request, params, "email");
    if (response) return response;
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
        { error: "Failed to send invoice email." },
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
