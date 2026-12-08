import { prisma } from "@/lib/prisma";
import { NextResponse } from "next/server";
import { sendOtpEmail } from "@/lib/sendOtpEmail";
import { issueOtp } from "@/lib/otp";
import {
  getClientIp,
  hitRateLimit,
  rateLimitKey,
  tooManyRequests,
} from "@/lib/rateLimit";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const SEND_LIMIT_PER_EMAIL = 3;
const SEND_WINDOW_MS = 15 * 60 * 1000;
const SEND_LIMIT_PER_IP = 15;
const IP_WINDOW_MS = 60 * 60 * 1000;

// The client shows this after a successful send and starts its own 60s cooldown.
const GENERIC_RESPONSE = {
  message: "If that address needs verifying, a new code is on its way.",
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

    const ipLimit = hitRateLimit(rateLimitKey("resend-ip", getClientIp(request)), {
      limit: SEND_LIMIT_PER_IP,
      windowMs: IP_WINDOW_MS,
    });

    if (!ipLimit.allowed) {
      return tooManyRequests(
        "Too many requests from this connection. Please try again later.",
        ipLimit.retryAfter
      );
    }

    const emailLimit = hitRateLimit(
      rateLimitKey("resend-email", normalisedEmail),
      { limit: SEND_LIMIT_PER_EMAIL, windowMs: SEND_WINDOW_MS }
    );

    if (!emailLimit.allowed) {
      return tooManyRequests(
        "A code was already sent. Please check your inbox, then try again in a few minutes.",
        emailLimit.retryAfter
      );
    }

    const user = await prisma.user.findUnique({
      where: { email: normalisedEmail },
      select: { name: true, emailVerified: true },
    });

    // Unknown address and already-verified address both take the generic
    // response: replying "User not found" here disclosed the customer list, and
    // "Email already verified" disclosed account state to anyone asking.
    if (!user || user.emailVerified) {
      return NextResponse.json(GENERIC_RESPONSE, { status: 200 });
    }

    // Stored before sending. The previous order sent the mail first, so a failed
    // write — a unique-constraint clash on otpCode, for instance — left the
    // customer holding a code the server had no record of.
    const { otpCode } = await issueOtp(normalisedEmail);

    await sendOtpEmail({ email: normalisedEmail, name: user.name, otpCode });

    console.log("Resend-otp API: OTP resent", {
      email: normalisedEmail,
      timestamp: new Date().toISOString(),
    });

    return NextResponse.json(GENERIC_RESPONSE, { status: 200 });
  } catch (error) {
    console.error("Resend-otp API: Error", {
      message: error.message,
      timestamp: new Date().toISOString(),
    });
    // The raw error message used to be returned to the caller, which leaked
    // Prisma internals and column names on any failure.
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
