import { prisma } from "@/lib/prisma";
import bcrypt from "bcryptjs";
import { NextResponse } from "next/server";
import { consumeOtpAttempt } from "@/lib/otp";
import {
  getClientIp,
  hitRateLimit,
  rateLimitKey,
  tooManyRequests,
} from "@/lib/rateLimit";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const OTP_PATTERN = /^\d{6}$/;
const MIN_PASSWORD_LENGTH = 8;
const BCRYPT_ROUNDS = 12;

// A ceiling on total requests, independent of the per-code attempt budget in
// consumeOtpAttempt. It stops an attacker from cycling
// forgot-password -> five guesses -> forgot-password at machine speed.
const REQUEST_LIMIT_PER_IP = 30;
const IP_WINDOW_MS = 15 * 60 * 1000;

/**
 * One message covers every failure to match a code: unknown address, no
 * outstanding code, wrong code, expired code, Google-only account.
 *
 * Distinguishing them tells an attacker which addresses have accounts and which
 * of their guesses got closer, and there is nothing a legitimate customer can do
 * differently on the strength of the distinction — in every case the next step is
 * to request a fresh code.
 */
const INVALID_CODE_MESSAGE =
  "That reset code is not valid or has expired. Please request a new one.";

export async function POST(request) {
  try {
    const { email, otp, password } = await request.json();

    if (!email || !otp || !password) {
      return NextResponse.json(
        { error: "Email, OTP, and password are required" },
        { status: 400 }
      );
    }

    if (!EMAIL_PATTERN.test(email)) {
      return NextResponse.json(
        { error: "Invalid email format" },
        { status: 400 }
      );
    }

    if (!OTP_PATTERN.test(otp)) {
      return NextResponse.json(
        { error: "Invalid OTP format. Must be 6 digits" },
        { status: 400 }
      );
    }

    if (password.length < MIN_PASSWORD_LENGTH) {
      return NextResponse.json(
        { error: `Password must be at least ${MIN_PASSWORD_LENGTH} characters` },
        { status: 400 }
      );
    }

    const ipLimit = hitRateLimit(rateLimitKey("reset-ip", getClientIp(request)), {
      limit: REQUEST_LIMIT_PER_IP,
      windowMs: IP_WINDOW_MS,
    });

    if (!ipLimit.allowed) {
      return tooManyRequests(
        "Too many attempts from this connection. Please try again later.",
        ipLimit.retryAfter
      );
    }

    const normalisedEmail = String(email).trim();

    const user = await prisma.user.findUnique({
      where: { email: normalisedEmail },
      select: {
        password: true,
        emailVerified: true,
        otpCode: true,
        otpExpiresAt: true,
      },
    });

    // Same response as a wrong code, for the reasons above.
    if (!user || !user.password || !user.emailVerified) {
      return NextResponse.json({ error: INVALID_CODE_MESSAGE }, { status: 400 });
    }

    // This is the control that closes the takeover path. A six-digit code with
    // no attempt limit, a ten-minute life and no invalidation on failure was
    // brute-forceable by anyone who knew a customer's email address: 900,000
    // candidates, unlimited concurrent guesses, and a fresh code available on
    // demand. The budget is spent per issued code, and running out destroys the
    // code rather than pausing the attacker.
    const attempt = await consumeOtpAttempt({
      email: normalisedEmail,
      user,
      submittedOtp: otp,
    });

    if (attempt.status === "exhausted") {
      return NextResponse.json(
        {
          error:
            "Too many incorrect codes. That code has been cancelled — please request a new one.",
          code: "OTP_ATTEMPTS_EXCEEDED",
        },
        { status: 429 }
      );
    }

    if (attempt.status !== "valid") {
      return NextResponse.json({ error: INVALID_CODE_MESSAGE }, { status: 400 });
    }

    // 12 rounds rather than 10: the cost of a bcrypt comparison is paid once per
    // sign-in and is what makes a leaked hash expensive to crack offline.
    const hashedPassword = await bcrypt.hash(password, BCRYPT_ROUNDS);

    await prisma.user.update({
      where: { email: normalisedEmail },
      data: {
        password: hashedPassword,
        otpCode: null,
        otpExpiresAt: null,
      },
    });

    console.log("Reset-password API: password reset", {
      email: normalisedEmail,
      timestamp: new Date().toISOString(),
    });

    return NextResponse.json(
      { message: "Password reset successfully" },
      { status: 200 }
    );
  } catch (error) {
    console.error("Reset-password API: Error", {
      message: error.message,
      timestamp: new Date().toISOString(),
    });
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
