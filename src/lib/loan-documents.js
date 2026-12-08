import ImageKit from "imagekit";

// Loan documents (national ID, selfies) are stored as private ImageKit files.
// They can only be viewed through short-lived signed URLs created here.

const SIGNED_URL_TTL_SECONDS = 60 * 60; // 1 hour

let imagekit;
function getImageKit() {
  if (!imagekit) {
    imagekit = new ImageKit({
      publicKey: process.env.IMAGEKIT_PUBLIC_KEY,
      privateKey: process.env.IMAGEKIT_PRIVATE_KEY,
      urlEndpoint: process.env.IMAGEKIT_URL_ENDPOINT,
    });
  }
  return imagekit;
}

export function signDocumentUrl(url) {
  if (!url) return url;
  try {
    return getImageKit().url({
      src: url,
      signed: true,
      expireSeconds: SIGNED_URL_TTL_SECONDS,
    });
  } catch (error) {
    console.error("signDocumentUrl: Error", error);
    return url;
  }
}

export function withSignedDocuments(loan) {
  if (!loan?.documents) return loan;
  return {
    ...loan,
    documents: loan.documents.map((doc) => ({
      ...doc,
      url: signDocumentUrl(doc.url),
    })),
  };
}

// True when the URL points at a file in the uploader's own loan folder in
// ImageKit: exact host, no query string, and no path tricks such as "..".
export function isOwnLoanDocumentUrl(url, userId) {
  const endpoint = (process.env.IMAGEKIT_URL_ENDPOINT || "").replace(/\/+$/, "");
  if (!endpoint || typeof url !== "string" || url.length > 500) return false;

  let parsed;
  let base;
  try {
    parsed = new URL(url);
    base = new URL(endpoint);
  } catch {
    return false;
  }
  if (parsed.protocol !== "https:" || parsed.origin !== base.origin) return false;
  if (parsed.search || parsed.hash || parsed.username || parsed.password) return false;
  if (/%2f|%5c|\\/i.test(url)) return false;

  const prefix = `${base.pathname.replace(/\/+$/, "")}/loans/${userId}/`;
  if (!parsed.pathname.startsWith(prefix)) return false;

  // Exactly one file name after the folder: no sub-folders, no "..".
  const fileName = parsed.pathname.slice(prefix.length);
  return /^[A-Za-z0-9._-]+$/.test(fileName) && !fileName.includes("..");
}
