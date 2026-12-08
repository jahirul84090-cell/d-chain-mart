import { createHmac, timingSafeEqual } from "node:crypto";

import { SITE_URL } from "../site";

// A one-click unsubscribe link has to work without the customer logging in,
// so the link itself has to prove who it is for. The id is signed with the
// app's own secret: nothing extra is stored, the link cannot be guessed, and
// editing the id in the URL invalidates the signature instead of
// unsubscribing somebody else.
function secret() {
  const value = process.env.NEXTAUTH_SECRET || process.env.DATA_ENCRYPTION_KEY;
  if (!value) {
    throw new Error("Unsubscribe links need NEXTAUTH_SECRET to be set");
  }
  return value;
}

const sign = (userId) =>
  createHmac("sha256", secret()).update(`unsubscribe:${userId}`).digest("base64url");

export function unsubscribeToken(userId) {
  return `${Buffer.from(String(userId)).toString("base64url")}.${sign(userId)}`;
}

/** The user id a token is for, or null when it has been tampered with. */
export function readUnsubscribeToken(token) {
  const [encodedId, signature] = String(token || "").split(".");
  if (!encodedId || !signature) return null;

  let userId;
  try {
    userId = Buffer.from(encodedId, "base64url").toString("utf8");
  } catch {
    return null;
  }
  if (!userId) return null;

  const expected = Buffer.from(sign(userId));
  const given = Buffer.from(signature);
  // Compared in constant time, and only when the lengths already match.
  if (expected.length !== given.length) return null;
  return timingSafeEqual(expected, given) ? userId : null;
}

const base = () => SITE_URL.replace(/\/$/, "");

/**
 * The link a person clicks. It opens a page with a confirm button rather
 * than opting out on sight, because mail scanners and link previewers fetch
 * every URL in an email and would otherwise unsubscribe people who never
 * touched it.
 */
export function unsubscribeUrl(userId) {
  return `${base()}/unsubscribe/${unsubscribeToken(userId)}`;
}

/**
 * The address for the List-Unsubscribe header. Mail clients POST here for
 * their own one-click unsubscribe button (RFC 8058), so this one acts
 * immediately — a POST is a deliberate action, not a scanner following a link.
 */
export function unsubscribePostUrl(userId) {
  return `${base()}/api/unsubscribe/${unsubscribeToken(userId)}`;
}
