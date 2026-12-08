import { createCipheriv, createDecipheriv, randomBytes, scryptSync, timingSafeEqual } from "crypto";
import bcrypt from "bcryptjs";
import { authenticator } from "otplib";
import QRCode from "qrcode";

const ISSUER = "D Chin Mart Admin";
const BACKUP_CODE_COUNT = 8;

// Codes are valid within one 30s step either side of "now", so a slow typer
// or a slightly-off phone clock still gets in.
authenticator.options = { window: 1 };

function encryptionKey() {
  const secret = process.env.NEXTAUTH_SECRET || "dev-secret-not-for-production";
  // scrypt turns the app secret into a fixed 32-byte AES-256 key.
  return scryptSync(secret, "2fa-secret-at-rest", 32);
}

// AES-256-GCM: the stored string is iv:authTag:ciphertext, all hex. Nothing
// about a user's TOTP secret is ever written to the database in the clear.
export function encryptSecret(plainSecret) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(plainSecret, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return [iv.toString("hex"), authTag.toString("hex"), encrypted.toString("hex")].join(":");
}

export function decryptSecret(stored) {
  const [ivHex, tagHex, dataHex] = String(stored || "").split(":");
  if (!ivHex || !tagHex || !dataHex) return null;
  try {
    const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), Buffer.from(ivHex, "hex"));
    decipher.setAuthTag(Buffer.from(tagHex, "hex"));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(dataHex, "hex")),
      decipher.final(),
    ]);
    return decrypted.toString("utf8");
  } catch {
    // Wrong key (e.g. NEXTAUTH_SECRET rotated) or tampered data — never throw
    // into a login path, just treat it as "no usable secret".
    return null;
  }
}

export function generateTotpSecret() {
  return authenticator.generateSecret();
}

export function totpKeyUri(email, secret) {
  return authenticator.keyuri(email, ISSUER, secret);
}

export async function totpQrCodeDataUrl(email, secret) {
  return QRCode.toDataURL(totpKeyUri(email, secret));
}

export function verifyTotp(token, secret) {
  if (!token || !secret) return false;
  try {
    return authenticator.check(String(token).trim(), secret);
  } catch {
    return false;
  }
}

// Backup codes: shown once in plaintext at setup, stored as bcrypt hashes
// (cheap at this volume — 8 codes, checked only during the rare "lost my
// phone" login). Format "xxxx-xxxx" so they're easy to read off a printout.
export function generateBackupCodes() {
  const codes = [];
  for (let i = 0; i < BACKUP_CODE_COUNT; i++) {
    const raw = randomBytes(5).toString("hex").slice(0, 8).toLowerCase();
    codes.push(`${raw.slice(0, 4)}-${raw.slice(4)}`);
  }
  return codes;
}

export async function hashBackupCodes(codes) {
  const hashed = await Promise.all(codes.map((code) => bcrypt.hash(code, 10)));
  return JSON.stringify(hashed);
}

// Checks `code` against the stored hash list. On a match, returns the
// remaining codes (JSON string, that one consumed) so the caller can save it
// back — a backup code only ever works once.
export async function consumeBackupCode(storedJson, code) {
  let hashes;
  try {
    hashes = JSON.parse(storedJson || "[]");
  } catch {
    hashes = [];
  }
  const normalized = String(code || "").trim().toLowerCase();
  for (let i = 0; i < hashes.length; i++) {
    if (await bcrypt.compare(normalized, hashes[i])) {
      const remaining = [...hashes.slice(0, i), ...hashes.slice(i + 1)];
      return { ok: true, remainingJson: JSON.stringify(remaining) };
    }
  }
  return { ok: false, remainingJson: storedJson };
}

export function countBackupCodes(storedJson) {
  try {
    return JSON.parse(storedJson || "[]").length;
  } catch {
    return 0;
  }
}
