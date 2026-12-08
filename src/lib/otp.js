import { createHmac, randomInt, timingSafeEqual } from "crypto";
import { prisma } from "./prisma";

export const OTP_TTL_MS = 10 * 60 * 1000; // 10 minutes
export const OTP_MAX_ATTEMPTS = 5;
export const OTP_RESEND_MS = 60 * 1000; // one new code per minute

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const normalizeEmail = (value) => String(value ?? "").trim().toLowerCase();

// Cryptographically secure 6-digit code.
export function generateOtp() {
  return randomInt(100000, 1000000).toString();
}

// Codes are stored as a keyed hash, so a database leak does not reveal them.
export function hashOtp(code) {
  return createHmac("sha256", process.env.NEXTAUTH_SECRET || "otp-dev-secret")
    .update(String(code))
    .digest("hex");
}

/**
 * Creates a new code. `code` goes in the email, `fields` go in the database.
 */
export function createOtp() {
  const code = generateOtp();
  return {
    code,
    fields: {
      otpCode: hashOtp(code),
      otpExpiresAt: new Date(Date.now() + OTP_TTL_MS),
      otpAttempts: 0,
    },
  };
}

// True when a code was issued less than OTP_RESEND_MS ago.
export function otpRecentlySent(user) {
  return (
    !!user?.otpExpiresAt &&
    user.otpExpiresAt.getTime() - OTP_TTL_MS + OTP_RESEND_MS > Date.now()
  );
}

function safeEqual(a, b) {
  const bufA = Buffer.from(String(a));
  const bufB = Buffer.from(String(b));
  return bufA.length === bufB.length && timingSafeEqual(bufA, bufB);
}

/**
 * Checks a submitted OTP for a user and counts the attempt.
 * The attempt is counted with a conditional update before the comparison, so
 * parallel requests cannot get more than OTP_MAX_ATTEMPTS guesses.
 * Returns { ok: true } or { ok: false, error }.
 */
export async function checkOtp(user, otp) {
  if (!user.otpCode || !user.otpExpiresAt) {
    return { ok: false, error: "Invalid or expired OTP. Please request a new one." };
  }

  if (user.otpExpiresAt < new Date()) {
    return { ok: false, error: "OTP has expired. Please request a new one." };
  }

  const claimed = await prisma.user.updateMany({
    where: { id: user.id, otpAttempts: { lt: OTP_MAX_ATTEMPTS } },
    data: { otpAttempts: { increment: 1 } },
  });
  if (claimed.count === 0) {
    await prisma.user.update({
      where: { id: user.id },
      data: { otpCode: null, otpExpiresAt: null },
    });
    return { ok: false, error: "Too many attempts. Please request a new OTP." };
  }

  if (!safeEqual(user.otpCode, hashOtp(otp))) {
    return { ok: false, error: "Invalid OTP" };
  }

  return { ok: true };
}
