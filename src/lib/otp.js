import { randomInt, timingSafeEqual } from "crypto";
import { prisma } from "./prisma";
import { hitRateLimit, rateLimitKey, resetRateLimit } from "./rateLimit";

/** How long an issued code stays usable. */
export const OTP_TTL_MS = 10 * 60 * 1000;

/**
 * Wrong guesses allowed against one issued code before it is destroyed.
 *
 * The window is generous enough for a customer fumbling a code from their phone
 * and small enough that guessing is hopeless: five tries against 900,000
 * possibilities is a 1-in-180,000 chance per issued code, and the code is gone
 * afterwards rather than merely rate-limited.
 */
export const MAX_OTP_ATTEMPTS = 5;

/** Counted per email, so an attacker cannot get a fresh budget by changing IP. */
const ATTEMPT_WINDOW_MS = 15 * 60 * 1000;

export function otpAttemptKey(email) {
  return rateLimitKey("otp-verify", email);
}

/**
 * Issues a fresh code for `email` and persists it with its expiry.
 *
 * `User.otpCode` carries a `@unique` constraint, so two users holding the same
 * six digits at the same time is a write conflict rather than a harmless
 * coincidence: the update fails with P2002 and the caller sees a 500 on a flow
 * that should always work. Retrying with a new draw resolves it — the collision
 * space is 900,000 wide against however many codes are live at once, so a second
 * attempt effectively always succeeds.
 *
 * `randomInt` is used over `Math.random` because this value guards account
 * access and `Math.random` output is predictable from earlier draws.
 */
export async function issueOtp(email) {
  const otpExpiresAt = new Date(Date.now() + OTP_TTL_MS);

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const otpCode = randomInt(100000, 1000000).toString();

    try {
      await prisma.user.update({
        where: { email },
        data: { otpCode, otpExpiresAt },
      });

      // A newly issued code gets a clean attempt budget; otherwise a customer
      // who exhausted one code could not use its replacement.
      resetRateLimit(otpAttemptKey(email));

      return { otpCode, otpExpiresAt };
    } catch (error) {
      const isCollision =
        error?.code === "P2002" &&
        String(error?.meta?.target ?? "").includes("otpCode");

      if (!isCollision) throw error;
    }
  }

  throw new Error("Could not allocate a unique OTP after repeated attempts.");
}

/** Constant-time comparison, so response latency does not leak digits. */
function codesMatch(stored, submitted) {
  const a = Buffer.from(String(stored));
  const b = Buffer.from(String(submitted));

  // Length is not a secret here: the route validates /^\d{6}$/ before calling.
  if (a.length !== b.length) return false;

  return timingSafeEqual(a, b);
}

/**
 * Checks a submitted code and accounts for the attempt.
 *
 * Returns one of:
 *   { status: "valid" }
 *   { status: "invalid",   remaining }  — wrong code, budget left
 *   { status: "exhausted" }             — budget spent, code destroyed
 *   { status: "expired" }
 *   { status: "missing" }               — no code outstanding
 *
 * The attempt budget lives in process memory, but running out has a durable
 * effect: `otpCode` is nulled in the database. A restart therefore cannot hand
 * an attacker a fresh budget against a code that is already gone, which is what
 * makes an in-memory counter sufficient here.
 */
export async function consumeOtpAttempt({ email, user, submittedOtp }) {
  const key = otpAttemptKey(email);

  if (!user.otpCode) return { status: "missing" };

  if (!user.otpExpiresAt || user.otpExpiresAt < new Date()) {
    return { status: "expired" };
  }

  if (codesMatch(user.otpCode, submittedOtp)) {
    resetRateLimit(key);
    return { status: "valid" };
  }

  const { allowed, remaining } = hitRateLimit(key, {
    limit: MAX_OTP_ATTEMPTS,
    windowMs: ATTEMPT_WINDOW_MS,
  });

  if (!allowed) {
    await clearOtp(email);
    resetRateLimit(key);
    return { status: "exhausted" };
  }

  return { status: "invalid", remaining };
}

/** Drops any outstanding code. Called on success and on budget exhaustion. */
export async function clearOtp(email) {
  await prisma.user.update({
    where: { email },
    data: { otpCode: null, otpExpiresAt: null },
  });
}
