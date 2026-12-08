import { getMailTransporter, mailFrom } from "@/lib/mail";

/**
 * Sends a transactional order email.
 *
 * Never throws: a mail outage must not roll back an order that is already
 * committed. It returns a result instead of failing silently, so callers can
 * surface or log the failure rather than assuming delivery.
 */
export async function sendOrderEmail({ email, subject, html }) {
  if (!email) {
    return { success: false, error: "Missing recipient email" };
  }

  try {
    const info = await getMailTransporter().sendMail({
      from: mailFrom(),
      to: email,
      subject,
      html,
    });

    return { success: true, messageId: info.messageId };
  } catch (error) {
    console.error("sendOrderEmail: failed to send order email", {
      email,
      subject,
      message: error.message,
      timestamp: new Date().toISOString(),
    });

    return { success: false, error: error.message };
  }
}
