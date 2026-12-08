import { prisma } from "@/lib/prisma";
import bcrypt from "bcryptjs";
import { NextResponse } from "next/server";
import { checkOtp, EMAIL_RE, normalizeEmail } from "@/lib/otp";
import { limitRequest } from "@/lib/rate-limit";

export async function POST(request) {
  try {
    const limited = limitRequest(request, "reset-password", { limit: 10, windowMs: 15 * 60 * 1000 });
    if (limited) return limited;

    const body = await request.json().catch(() => ({}));
    const email = normalizeEmail(body.email);
    const otp = String(body.otp ?? "");
    const password = String(body.password ?? "");

    if (!email || !otp || !password) {
      return NextResponse.json(
        { error: "Email, OTP, and password are required" },
        { status: 400 }
      );
    }

    if (!EMAIL_RE.test(email)) {
      return NextResponse.json({ error: "Invalid email format" }, { status: 400 });
    }

    if (!/^\d{6}$/.test(otp)) {
      return NextResponse.json(
        { error: "Invalid OTP format. Must be 6 digits" },
        { status: 400 }
      );
    }

    if (password.length < 8 || password.length > 72) {
      return NextResponse.json(
        { error: "Password must be between 8 and 72 characters" },
        { status: 400 }
      );
    }

    const user = await prisma.user.findUnique({ where: { email } });
    if (!user || !user.password || !user.emailVerified || user.isBlocked) {
      return NextResponse.json({ error: "Invalid OTP" }, { status: 400 });
    }

    const result = await checkOtp(user, otp);
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: 400 });
    }

    const hashedPassword = await bcrypt.hash(password, 12);

    await prisma.user.update({
      where: { id: user.id },
      data: {
        password: hashedPassword,
        otpCode: null,
        otpExpiresAt: null,
        otpAttempts: 0,
        // Signs out every device that was logged in with the old password.
        lastSessionInvalidation: new Date(),
      },
    });

    return NextResponse.json({ message: "Password reset successfully" }, { status: 200 });
  } catch (error) {
    console.error("Reset-password API: Error", { message: error.message });
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
