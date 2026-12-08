import { getMailTransporter, mailFrom, MAIL_FROM_NAME } from "@/lib/mail";
import { escapeHtml, formatBdt } from "@/lib/format";

/**
 * Emails a rendered invoice PDF to the customer.
 *
 * Never throws: the order and invoice are already committed by the time this
 * runs, so a mail failure is reported back rather than raised.
 */
export async function sendInvoiceEmail({
  recipientEmail,
  recipientName,
  invoiceNumber,
  orderId,
  orderTotal,
  pdfBuffer,
}) {
  if (!recipientEmail) {
    return { success: false, error: "Missing recipient email" };
  }

  try {
    await getMailTransporter().sendMail({
      // This used to read EMAIL_FROM_NAME and EMAIL_USER, neither of which is
      // defined in the environment, so every invoice went out with a From
      // header of `"Your Store" <undefined>`.
      from: mailFrom(),
      to: recipientEmail,
      subject: `Invoice for Order #${orderId}`,
      html: `
        <p>Dear ${escapeHtml(recipientName || "Customer")},</p>
        <p>Thank you for your recent purchase. Please find the attached invoice for your order.</p>
        <p>Order details:</p>
        <ul>
          <li>Order ID: ${escapeHtml(orderId)}</li>
          <li>Invoice Number: ${escapeHtml(invoiceNumber)}</li>
          <li>Total: ${formatBdt(orderTotal)}</li>
        </ul>
        <p>Best regards,<br/>${escapeHtml(MAIL_FROM_NAME)}</p>
      `,
      attachments: [
        {
          filename: `invoice-${invoiceNumber}.pdf`,
          content: pdfBuffer,
          contentType: "application/pdf",
        },
      ],
    });

    return { success: true };
  } catch (error) {
    console.error("sendInvoiceEmail: failed to send invoice email", {
      recipientEmail,
      invoiceNumber,
      message: error.message,
      timestamp: new Date().toISOString(),
    });

    return { success: false, error: error.message };
  }
}
