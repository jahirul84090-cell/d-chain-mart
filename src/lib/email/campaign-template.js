import { escapeHtml } from "../mailer";
import { emailLayout } from "../template/layout";
import { SITE_NAME } from "../site";
import { unsubscribeUrl } from "./unsubscribe";

// Staff type plain text, not HTML, so nothing they paste can inject markup
// into the email or break the layout. Blank lines become paragraphs, single
// newlines become line breaks, and bare URLs become links.
function bodyToHtml(text) {
  const linkify = (line) =>
    escapeHtml(line).replace(
      /(https?:\/\/[^\s<]+)/g,
      (url) =>
        `<a href="${url}" style="color:#0b72c4;text-decoration:underline;">${url}</a>`
    );

  return String(text || "")
    .replace(/\r\n/g, "\n")
    .split(/\n{2,}/)
    .map((paragraph) => paragraph.split("\n").map(linkify).join("<br>"))
    .filter((paragraph) => paragraph.trim())
    .map(
      (paragraph) =>
        `<p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#374151;">${paragraph}</p>`
    )
    .join("");
}

/** The plain-text alternative, which spam filters expect alongside HTML. */
export function campaignText({ body, name, userId }) {
  const greeting = name ? `Hello ${name},\n\n` : "";
  return `${greeting}${String(body || "").trim()}\n\n—\n${SITE_NAME}\nTo stop receiving these emails: ${unsubscribeUrl(
    userId
  )}\n`;
}

/**
 * One customer's copy of a campaign.
 *
 * `preview` renders the same thing without a working unsubscribe link, for
 * the composer's preview pane where there is no real recipient.
 */
export function campaignHtml({ subject, body, name, userId, preview = false }) {
  const greeting = name
    ? `<p style="margin:0 0 16px;font-size:15px;color:#374151;">Hello ${escapeHtml(
        name
      )},</p>`
    : "";

  const link = preview ? "#" : unsubscribeUrl(userId);

  // The unsubscribe line is part of the body, not an optional footer, so it
  // cannot be removed by editing the campaign.
  const footer = `
    <hr style="border:none;border-top:1px solid #e5e7eb;margin:28px 0 16px;">
    <p style="margin:0;font-size:12px;line-height:1.5;color:#6b7280;">
      You are receiving this because you have an account with ${escapeHtml(SITE_NAME)}.
      <a href="${link}" style="color:#6b7280;text-decoration:underline;">Unsubscribe from offers</a>.
      Order and delivery emails are not affected.
    </p>`;

  return emailLayout({
    title: subject,
    body: `${greeting}${bodyToHtml(body)}${footer}`,
  });
}
