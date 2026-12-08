import { escapeHtml } from "../mailer";
import { SITE_NAME, SITE_URL, SUPPORT_EMAIL, SUPPORT_PHONE_DISPLAY as SUPPORT_PHONE } from "../site";

// Shared wrapper for every transactional email, so they all carry the same
// branding, colours and footer. `body` must already be safe HTML.
export function emailLayout({ title, intro, body, accent = "#111827" }) {
  const year = new Date().getFullYear();
  const contact = [
    SUPPORT_PHONE ? `Call ${escapeHtml(SUPPORT_PHONE)}` : "",
    SUPPORT_EMAIL ? `<a href="mailto:${escapeHtml(SUPPORT_EMAIL)}" style="color:#6b7280;">${escapeHtml(SUPPORT_EMAIL)}</a>` : "",
  ]
    .filter(Boolean)
    .join(" &middot; ");

  return `<!DOCTYPE html>
<html lang="en">
  <head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${escapeHtml(title)}</title>
  </head>
  <body style="margin:0;padding:0;font-family:Arial,Helvetica,sans-serif;line-height:1.6;color:#333333;background-color:#f4f4f5;">
    <table role="presentation" align="center" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;margin:20px auto;background-color:#ffffff;border-radius:8px;overflow:hidden;">
      <tr>
        <td style="background-color:${accent};color:#ffffff;padding:24px;text-align:center;">
          <p style="margin:0 0 4px;font-size:13px;letter-spacing:1px;text-transform:uppercase;opacity:.85;">${escapeHtml(SITE_NAME)}</p>
          <h1 style="margin:0;font-size:24px;">${escapeHtml(title)}</h1>
          ${intro ? `<p style="margin:6px 0 0;font-size:15px;">${escapeHtml(intro)}</p>` : ""}
        </td>
      </tr>
      <tr>
        <td style="padding:24px;">${body}</td>
      </tr>
      <tr>
        <td style="background-color:#f9fafb;padding:16px;text-align:center;font-size:12px;color:#6b7280;">
          ${contact ? `<p style="margin:0 0 6px;">${contact}</p>` : ""}
          <p style="margin:0;">&copy; ${year} <a href="${SITE_URL}" style="color:#6b7280;">${escapeHtml(SITE_NAME)}</a>. All rights reserved.</p>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

export function emailButton(href, label, color = "#111827") {
  return `<p style="text-align:center;margin:28px 0 8px;">
    <a href="${href}" style="display:inline-block;padding:12px 24px;background-color:${color};color:#ffffff;text-decoration:none;border-radius:6px;font-weight:bold;">${escapeHtml(label)}</a>
  </p>`;
}
