import { prisma } from "@/lib/prisma";
import { sendOtpEmail } from "@/lib/sendOtpEmail";
import { issueOtp } from "@/lib/otp";
import {
  getClientIp,
  hitRateLimit,
  rateLimitKey,
  tooManyRequests,
} from "@/lib/rateLimit";
import { NextResponse } from "next/server";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Per email: enough for a customer who mistyped their address once and retried,
// far short of usable as a mail bomb aimed at one inbox.
const SEND_LIMIT_PER_EMAIL = 3;
const SEND_WINDOW_MS = 15 * 60 * 1000;

// Per source address: bounds an attacker walking a list of addresses. Spoofable,
// so it backs up the per-email limit rather than standing alone.
const SEND_LIMIT_PER_IP = 15;
const IP_WINDOW_MS = 60 * 60 * 1000;

/**
 * The same body is returned whether or not the address belongs to an account.
 *
 * Answering "No account found with this email" turned this endpoint into a
 * membership oracle: anyone could test an address list against the customer
 * base, and the follow-up "This account uses Google sign-in" disclosed how each
 * account authenticates. Both are useful to someone preparing credential
 * stuffing or phishing.
 */
const GENERIC_RESPONSE = {
  message:
    "If an account exists for that address, a password reset code is on its way.",
};

export async function POST(request) {
  try {
    const { email } = await request.json();

    if (!email) {
      return NextResponse.json({ error: "Email is required" }, { status: 400 });
    }

    if (!EMAIL_PATTERN.test(email)) {
      return NextResponse.json(
        { error: "Invalid email format" },
        { status: 400 }
      );
    }

    const normalisedEmail = String(email).trim();

    const ipLimit = hitRateLimit(rateLimitKey("forgot-ip", getClientIp(request)), {
      limit: SEND_LIMIT_PER_IP,
      windowMs: IP_WINDOW_MS,
    });

    if (!ipLimit.allowed) {
      return tooManyRequests(
        "Too many reset requests from this connection. Please try again later.",
        ipLimit.retryAfter
      );
    }

    const emailLimit = hitRateLimit(
      rateLimitKey("forgot-email", normalisedEmail),
      { limit: SEND_LIMIT_PER_EMAIL, windowMs: SEND_WINDOW_MS }
    );

    if (!emailLimit.allowed) {
      return tooManyRequests(
        "A reset code was already sent. Please check your inbox, then try again in a few minutes.",
        emailLimit.retryAfter
      );
    }

    const user = await prisma.user.findUnique({
      where: { email: normalisedEmail },
      select: { name: true, password: true, emailVerified: true },
    });

    // Ineligible accounts stop here and take the same response as a hit. A
    // Google-only account has no password to reset, and an unverified address
    // must finish the signup verification flow first — sending a reset code to
    // an address nobody has proven they control would let an attacker who
    // registered someone else's email seize it.
    const eligible = Boolean(user && user.password && user.emailVerified);

    if (!eligible) {
      return NextResponse.json(GENERIC_RESPONSE, { status: 200 });
    }

    // Persisted before the mail goes out: sending first means a failed write
    // leaves the customer holding a code the server never stored.
    const { otpCode } = await issueOtp(normalisedEmail);

    await sendOtpEmail({
      email: normalisedEmail,
      name: user.name || "User",
      otpCode,
      type: "reset",
    });

    console.log("Forgot-password API: Reset OTP sent", {
      email: normalisedEmail,
      timestamp: new Date().toISOString(),
    });

    return NextResponse.json(GENERIC_RESPONSE, { status: 200 });
  } catch (error) {
    console.error("Forgot-password API: Error", {
      message: error.message,
      timestamp: new Date().toISOString(),
    });
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
