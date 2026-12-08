import { prisma } from "@/lib/prisma";
import { sendOtpEmail } from "@/lib/sendOtpEmail";
import { NextResponse } from "next/server";
import { createOtp, EMAIL_RE, normalizeEmail, otpRecentlySent } from "@/lib/otp";
import { limitRequest } from "@/lib/rate-limit";

// Same response whether or not the account exists, so the endpoint cannot be
// used to discover registered emails.
const ACCEPTED = {
  message: "If an account exists for this email, a reset OTP has been sent.",
};

export async function POST(request) {
  try {
    const limited = limitRequest(request, "forgot-password", { limit: 5, windowMs: 15 * 60 * 1000 });
    if (limited) return limited;

    const body = await request.json().catch(() => ({}));
    const email = normalizeEmail(body.email);

    if (!email) {
      return NextResponse.json({ error: "Email is required" }, { status: 400 });
    }

    if (!EMAIL_RE.test(email)) {
      return NextResponse.json({ error: "Invalid email format" }, { status: 400 });
    }

    const user = await prisma.user.findUnique({ where: { email } });

    if (!user || !user.password || !user.emailVerified || user.isBlocked) {
      return NextResponse.json(ACCEPTED, { status: 200 });
    }

    // At most one new code per minute; answered like a success so timing of
    // earlier requests is not exposed either.
    if (otpRecentlySent(user)) {
      return NextResponse.json(ACCEPTED, { status: 200 });
    }

    const otp = createOtp();

    await prisma.user.update({
      where: { id: user.id },
      data: otp.fields,
    });

    await sendOtpEmail({
      email,
      name: user.name || "User",
      otpCode: otp.code,
      type: "reset",
    });

    return NextResponse.json(ACCEPTED, { status: 200 });
  } catch (error) {
    console.error("Forgot-password API: Error", {
      message: error.message,
      timestamp: new Date().toISOString(),
    });
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
