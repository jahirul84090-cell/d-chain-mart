import { prisma } from "@/lib/prisma";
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

const REQUEST_LIMIT_PER_IP = 30;
const IP_WINDOW_MS = 15 * 60 * 1000;

const INVALID_CODE_MESSAGE =
  "That code is not valid or has expired. Please request a new one.";

export async function POST(request) {
  try {
    const { email, otp } = await request.json();

    if (!email || !otp) {
      return NextResponse.json(
        { error: "Email and OTP are required" },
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

    const ipLimit = hitRateLimit(rateLimitKey("verify-ip", getClientIp(request)), {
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
      select: { emailVerified: true, otpCode: true, otpExpiresAt: true },
    });

    if (!user) {
      // Uniform with a wrong code: a distinct "User not found" told anyone who
      // asked which addresses are registered.
      return NextResponse.json({ error: INVALID_CODE_MESSAGE }, { status: 400 });
    }

    if (user.emailVerified) {
      return NextResponse.json(
        { error: "Email already verified" },
        { status: 400 }
      );
    }

    // Same attempt budget as the password reset flow: this code is what proves
    // control of the address, so guessing it must be as costly.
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

    await prisma.user.update({
      where: { email: normalisedEmail },
      data: {
        emailVerified: true,
        otpCode: null,
        otpExpiresAt: null,
      },
    });

    console.log("Verify-otp API: Email verified", {
      email: normalisedEmail,
      timestamp: new Date().toISOString(),
    });

    return NextResponse.json(
      { message: "Email verified successfully" },
      { status: 200 }
    );
  } catch (error) {
    console.error("Verify-otp API: Error", {
      message: error.message,
      timestamp: new Date().toISOString(),
    });
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
