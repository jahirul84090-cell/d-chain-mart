import nodemailer from "nodemailer";
import { SITE_NAME } from "./site";



let transporter;
function getTransporter() {
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: process.env.EMAIL_SERVER_HOST,
      port: Number(process.env.EMAIL_SERVER_PORT) || 587,
      // Port 465 uses TLS from the start; other ports upgrade with STARTTLS.
      secure: Number(process.env.EMAIL_SERVER_PORT) === 465,
      connectionTimeout: 15000,
      socketTimeout: 20000,
      auth: {
        user: process.env.SMTPEMAIL,
        pass: process.env.SMTPASSWORD,
      },
    });
  }
  return transporter;
}

// Single place that sends email, always branded with the store name.
export async function sendMail({ to, subject, html, text, replyTo, attachments, headers }) {
  if (!to) throw new Error("sendMail: missing recipient");
  await getTransporter().sendMail({
    from: `"${SITE_NAME.replace(/["\r\n]/g, "")}" <${process.env.EMAIL_FROM || process.env.SMTPEMAIL}>`,
    to,
    // Header values must stay on one line.
    subject: String(subject ?? "").replace(/[\r\n]+/g, " ").slice(0, 200),
    html,
    text,
    replyTo,
    attachments,
    // Used by campaigns for List-Unsubscribe, which mail clients turn into
    // their own one-click unsubscribe button.
    headers,
  });
}

export const escapeHtml = (value = "") =>
  String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
