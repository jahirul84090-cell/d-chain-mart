import { prisma } from "@/lib/prisma";
import { NextResponse } from "next/server";
import { checkOtp, EMAIL_RE, normalizeEmail } from "@/lib/otp";
import { limitRequest } from "@/lib/rate-limit";

export async function POST(request) {
  try {
    const limited = limitRequest(request, "verify-otp", { limit: 15, windowMs: 15 * 60 * 1000 });
    if (limited) return limited;

    const body = await request.json().catch(() => ({}));
    const email = normalizeEmail(body.email);
    const otp = String(body.otp ?? "");

    if (!email || !otp) {
      return NextResponse.json({ error: "Email and OTP are required" }, { status: 400 });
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

    const user = await prisma.user.findUnique({ where: { email } });
    // Unknown and already-verified emails get the same answer as a wrong code.
    if (!user || user.emailVerified) {
      return NextResponse.json({ error: "Invalid OTP" }, { status: 400 });
    }

    const result = await checkOtp(user, otp);
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: 400 });
    }

    await prisma.user.update({
      where: { id: user.id },
      data: {
        emailVerified: true,
        otpCode: null,
        otpExpiresAt: null,
        otpAttempts: 0,
      },
    });

    return NextResponse.json({ message: "Email verified successfully" }, { status: 200 });
  } catch (error) {
    console.error("Verify-otp API: Error", { message: error.message });
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
