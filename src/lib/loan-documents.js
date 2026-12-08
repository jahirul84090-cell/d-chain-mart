/**
 * Access control for loan KYC documents.
 *
 * These are NID front/back scans, selfies and nominee photographs — the most
 * sensitive data the application holds. They were uploaded to ImageKit with
 * `isPrivateFile: false` and `useUniqueFileName: false`, into
 *
 *     /loans/{userId}/loan_{documentType}_{userId}_{timestamp}.jpg
 *
 * which made every one of them readable by anyone who had the URL, forever, with
 * no session and no expiry. The structure is guessable apart from the
 * millisecond timestamp, and a URL that leaks by any of the ordinary routes — a
 * referrer header, a screenshot, an admin pasting a link into chat, a browser
 * sync — stays live indefinitely because there is nothing to revoke.
 *
 * Files are now uploaded private. ImageKit then refuses the plain URL outright,
 * and the only way to read one is a URL signed with the private key, which never
 * leaves the server. The API layers call `withSignedDocumentUrls` on the way out
 * so a viewer gets a link that works for a few minutes and is useless after.
 *
 * Two things follow from that, and both matter:
 *
 *   - The signed URL is minted per response. Nothing durable should ever store
 *     one; `LoanDocument.url` keeps the canonical unsigned URL, which is what
 *     gets signed later.
 *   - Documents uploaded before this change are still public objects on
 *     ImageKit. Signing their URLs changes nothing about that — a signature on a
 *     public file is decoration. They have to be flipped to private on the
 *     ImageKit side; see the backfill note in `signLoanDocumentUrl` below.
 */

import ImageKit from "imagekit";

/**
 * How long a minted link stays good.
 *
 * Long enough to open a loan file, scroll the documents tab and click through
 * every image without a stale link; short enough that a leaked URL is worthless
 * by the time it travels anywhere. Renewal costs a page refresh.
 */
export const LOAN_DOCUMENT_URL_TTL_SECONDS = 10 * 60;

/** Folder every loan document lives under, relative to the URL endpoint. */
const LOAN_FOLDER_PREFIX = "loans";

let client;

/**
 * Built lazily rather than at module load.
 *
 * `new ImageKit({...})` throws when a key is missing, and at module scope that
 * turns a missing env var into a build-time crash in any route that transitively
 * imports this file — including ones that never touch a document.
 */
function getClient() {
  if (!client) {
    client = new ImageKit({
      publicKey: process.env.IMAGEKIT_PUBLIC_KEY,
      privateKey: process.env.IMAGEKIT_PRIVATE_KEY,
      urlEndpoint: process.env.IMAGEKIT_URL_ENDPOINT,
    });
  }

  return client;
}

/** Endpoint without a trailing slash, so path joins do not double up. */
function urlEndpoint() {
  return String(process.env.IMAGEKIT_URL_ENDPOINT || "").replace(/\/+$/, "");
}

/**
 * The folder a given user's documents must live in.
 *
 * Exported so the upload and apply routes agree on one definition — the check
 * at submission time is only worth anything if it names the same path the
 * upload actually writes to.
 */
export function loanDocumentFolder(userId) {
  return `/${LOAN_FOLDER_PREFIX}/${userId}`;
}

/**
 * Is `url` a document this application uploaded, for this user?
 *
 * The apply route accepts document URLs from the request body, and previously
 * tested them with `startsWith("https://")`. That let an applicant submit a link
 * to any host they controlled: staff open documents from the loans dashboard, so
 * the applicant chose what an admin's browser fetched, could swap the image
 * after approval, and learned when each review happened from their own access
 * log. Pinning to our endpoint *and* to the caller's own folder also stops one
 * applicant referencing another applicant's NID scan.
 */
export function isOwnLoanDocumentUrl(url, userId) {
  const endpoint = urlEndpoint();

  if (!endpoint || !url) return false;

  const value = String(url);
  const expectedPrefix = `${endpoint}${loanDocumentFolder(userId)}/`;

  // Compared as a plain prefix on purpose. A URL-parsing comparison would have
  // to re-derive the same rule and would accept things this rejects, such as a
  // path that reaches the folder via `..` segments.
  return value.startsWith(expectedPrefix);
}

/**
 * Mints a short-lived signed URL for one stored document URL.
 *
 * Returns the input unchanged when signing is not possible — a missing private
 * key, or a URL that does not belong to our endpoint (legacy rows, or anything
 * that predates the validation above). Returning the raw URL is the honest
 * outcome: the alternative is handing the dashboard a broken link and hiding a
 * misconfiguration behind it.
 *
 * Backfill: this signs the URL, it does not make the underlying object private.
 * Files uploaded before this change remain publicly readable on ImageKit until
 * they are updated there. See scripts/make-loan-documents-private.mjs.
 */
export function signLoanDocumentUrl(url) {
  const endpoint = urlEndpoint();

  if (!url || !endpoint || !process.env.IMAGEKIT_PRIVATE_KEY) return url;

  const value = String(url);

  if (!value.startsWith(`${endpoint}/${LOAN_FOLDER_PREFIX}/`)) return value;

  try {
    return getClient().url({
      src: value,
      signed: true,
      expireSeconds: LOAN_DOCUMENT_URL_TTL_SECONDS,
    });
  } catch (error) {
    console.error("[signLoanDocumentUrl] failed to sign document URL", {
      message: error?.message,
    });

    return value;
  }
}

/**
 * Maps a LoanDocument list to the same list with signed URLs.
 *
 * Every API path that returns documents to a browser goes through this. Tolerant
 * of a missing or non-array value so call sites can pass `loan.documents`
 * straight through without a guard of their own.
 */
export function withSignedDocumentUrls(documents) {
  if (!Array.isArray(documents)) return documents;

  return documents.map((doc) => ({
    ...doc,
    url: signLoanDocumentUrl(doc?.url),
  }));
}

/**
 * Signs the documents on a loan object in place of the raw ones.
 *
 * Convenience for the common `return NextResponse.json({ loan })` shape.
 */
export function withSignedLoanDocuments(loan) {
  if (!loan || !loan.documents) return loan;

  return { ...loan, documents: withSignedDocumentUrls(loan.documents) };
}
