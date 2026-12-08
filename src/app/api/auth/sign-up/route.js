import { prisma } from "@/lib/prisma";
import { sendOtpEmail } from "@/lib/sendOtpEmail";
import { issueOtp } from "@/lib/otp";
import {
  getClientIp,
  hitRateLimit,
  rateLimitKey,
  tooManyRequests,
} from "@/lib/rateLimit";
import bcrypt from "bcryptjs";
import { NextResponse } from "next/server";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD_LENGTH = 8;

// Matches the reset flow. bcrypt records its cost in the hash, so existing
// 10-round hashes keep verifying; new ones are simply dearer to attack offline.
const BCRYPT_ROUNDS = 12;

// Signup sends mail to an address the caller chose, which makes an unthrottled
// endpoint a way to send OTP mail to arbitrary third parties from the store's
// SMTP account — a fast route to a domain reputation problem — as well as a way
// to fill the users table.
const SIGNUP_LIMIT_PER_IP = 10;
const IP_WINDOW_MS = 60 * 60 * 1000;
const SIGNUP_LIMIT_PER_EMAIL = 3;
const EMAIL_WINDOW_MS = 60 * 60 * 1000;

export async function POST(request) {
  try {
    const { email, name, password } = await request.json();

    if (!email || !name || !password) {
      return NextResponse.json(
        { error: "All fields are required" },
        { status: 400 }
      );
    }

    if (!EMAIL_PATTERN.test(email)) {
      return NextResponse.json(
        { error: "Invalid email format" },
        { status: 400 }
      );
    }

    if (password.length < MIN_PASSWORD_LENGTH) {
      return NextResponse.json(
        { error: `Password must be at least ${MIN_PASSWORD_LENGTH} characters` },
        { status: 400 }
      );
    }

    const normalisedEmail = String(email).trim();

    const ipLimit = hitRateLimit(rateLimitKey("signup-ip", getClientIp(request)), {
      limit: SIGNUP_LIMIT_PER_IP,
      windowMs: IP_WINDOW_MS,
    });

    if (!ipLimit.allowed) {
      return tooManyRequests(
        "Too many signups from this connection. Please try again later.",
        ipLimit.retryAfter
      );
    }

    const emailLimit = hitRateLimit(
      rateLimitKey("signup-email", normalisedEmail),
      { limit: SIGNUP_LIMIT_PER_EMAIL, windowMs: EMAIL_WINDOW_MS }
    );

    if (!emailLimit.allowed) {
      return tooManyRequests(
        "Too many attempts for that address. Please try again later.",
        emailLimit.retryAfter
      );
    }

    const existingUser = await prisma.user.findUnique({
      where: { email: normalisedEmail },
      select: { id: true },
    });

    if (existingUser) {
      return NextResponse.json(
        { error: "That email is already registered. Please sign in instead." },
        { status: 400 }
      );
    }

    const hashedPassword = await bcrypt.hash(password, BCRYPT_ROUNDS);

    // The account is created first, then the code is issued, then the mail goes
    // out. The previous order sent mail before creating anything, so a failure
    // in the create left a customer holding a code for an account that did not
    // exist. This way the worst case is an unverified account whose owner can
    // ask for a new code from the verify screen.
    await prisma.user.create({
      data: {
        email: normalisedEmail,
        name,
        password: hashedPassword,
        role: "USER",
      },
    });

    const { otpCode } = await issueOtp(normalisedEmail);

    await sendOtpEmail({ email: normalisedEmail, name, otpCode });

    // The OTP itself is deliberately not logged — anyone with log access
    // could otherwise complete a signup or reset for another address.
    console.log("Sign-up API: User created, OTP email sent", {
      email: normalisedEmail,
      timestamp: new Date().toISOString(),
    });

    return NextResponse.json(
      {
        message:
          "User created successfully. Please check your email for a 6-digit OTP to verify.",
        action: "signup",
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("Sign-up API: Error", {
      message: error.message,
      timestamp: new Date().toISOString(),
    });
    // `error.message` used to be returned verbatim, which handed the caller
    // Prisma error text including model and column names.
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
