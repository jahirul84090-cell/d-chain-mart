import { prisma } from "@/lib/prisma";
import { NextResponse } from "next/server";
import { sendOtpEmail } from "@/lib/sendOtpEmail";
import { createOtp, EMAIL_RE, normalizeEmail, otpRecentlySent } from "@/lib/otp";
import { limitRequest } from "@/lib/rate-limit";

// Same answer for unknown and already-verified emails, so the endpoint does
// not reveal which addresses are registered.
const ACCEPTED = {
  message: "If this email is waiting for verification, a new OTP has been sent.",
};

export async function POST(request) {
  try {
    const limited = limitRequest(request, "resend-otp", { limit: 8, windowMs: 15 * 60 * 1000 });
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
    if (!user || user.emailVerified) {
      return NextResponse.json(ACCEPTED, { status: 200 });
    }

    if (otpRecentlySent(user)) {
      return NextResponse.json(
        { error: "Please wait a minute before requesting another OTP." },
        { status: 429 }
      );
    }

    const otp = createOtp();

    await sendOtpEmail({ email, name: user.name, otpCode: otp.code });

    await prisma.user.update({
      where: { id: user.id },
      data: otp.fields,
    });

    return NextResponse.json(ACCEPTED, { status: 200 });
  } catch (error) {
    console.error("Resend-otp API: Error", {
      message: error.message,
      timestamp: new Date().toISOString(),
    });
    return NextResponse.json(
      { error: "Could not send OTP. Please try again." },
      { status: 500 }
    );
  }
}
