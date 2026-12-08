import nodemailer from "nodemailer";

// Two different store names were hardcoded across the mail helpers
// ("D CHIN MART" and "BD STORE"). Set MAIL_FROM_NAME to pick one.
export const MAIL_FROM_NAME = process.env.MAIL_FROM_NAME || "BD STORE";

/** The From header every outgoing mail should use. */
export function mailFrom() {
  return `"${MAIL_FROM_NAME}" <${process.env.EMAIL_FROM}>`;
}

let transporter = null;

export function getMailTransporter() {
  if (transporter) return transporter;

  // `port` arrives from the environment as a string; nodemailer needs a
  // number to decide on implicit TLS, which 465 requires.
  const port = Number(process.env.EMAIL_SERVER_PORT) || 587;

  transporter = nodemailer.createTransport({
    host: process.env.EMAIL_SERVER_HOST,
    port,
    secure: port === 465,
    auth: {
      user: process.env.SMTPEMAIL,
      pass: process.env.SMTPASSWORD,
    },
  });

  return transporter;
}

export async function sendMail({ to, subject, html, text }) {
  if (!to) return { success: false, reason: "Missing recipient email" };

  try {
    const mailer = getMailTransporter();

    const info = await mailer.sendMail({
      from: mailFrom(),
      to,
      subject,
      html,
      text,
    });

    return { success: true, messageId: info.messageId };
  } catch (error) {
    console.error("[SEND_MAIL_ERROR]", error);
    return { success: false, reason: error.message };
  }
}