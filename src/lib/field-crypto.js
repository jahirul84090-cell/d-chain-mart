import { createCipheriv, createDecipheriv, createHash, randomBytes } from "crypto";

// Encryption for sensitive database fields (e.g. national ID numbers).
// AES-256-GCM with a random IV per value; the stored text looks like
//   enc:v1:<iv>:<auth tag>:<ciphertext>   (base64url parts)
//
// Set DATA_ENCRYPTION_KEY to a long random secret and keep it safe: values
// cannot be read without it. If it is not set, a key derived from
// NEXTAUTH_SECRET is used, so never rotate that secret without re-encrypting.

const PREFIX = "enc:v1:";

function getKey() {
  const secret = process.env.DATA_ENCRYPTION_KEY || process.env.NEXTAUTH_SECRET;
  if (!secret) {
    throw new Error("DATA_ENCRYPTION_KEY (or NEXTAUTH_SECRET) must be set to store sensitive data.");
  }
  return createHash("sha256").update(`field-encryption:${secret}`).digest();
}

export const isEncrypted = (value) => typeof value === "string" && value.startsWith(PREFIX);

export function encryptField(plain) {
  if (plain == null || plain === "") return null;
  if (isEncrypted(plain)) return plain;
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", getKey(), iv);
  const data = Buffer.concat([cipher.update(String(plain), "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${PREFIX}${iv.toString("base64url")}:${tag.toString("base64url")}:${data.toString("base64url")}`;
}

// Returns the plain text. Values saved before encryption was added are
// returned unchanged. Returns null if the value cannot be decrypted.
export function decryptField(stored) {
  if (stored == null || stored === "") return null;
  if (!isEncrypted(stored)) return stored;
  try {
    const [iv, tag, data] = stored.slice(PREFIX.length).split(":");
    const decipher = createDecipheriv("aes-256-gcm", getKey(), Buffer.from(iv, "base64url"));
    decipher.setAuthTag(Buffer.from(tag, "base64url"));
    return Buffer.concat([
      decipher.update(Buffer.from(data, "base64url")),
      decipher.final(),
    ]).toString("utf8");
  } catch (error) {
    console.error("decryptField: could not decrypt a stored value", error.message);
    return null;
  }
}

// "•••••••1234" — enough for a person to recognise their own number.
export function maskValue(plain, visible = 4) {
  const value = String(plain ?? "");
  if (!value) return null;
  if (value.length <= visible) return value;
  return `${"•".repeat(value.length - visible)}${value.slice(-visible)}`;
}
