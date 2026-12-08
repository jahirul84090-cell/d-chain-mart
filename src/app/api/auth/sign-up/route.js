import { prisma } from "@/lib/prisma";
import { sendOtpEmail } from "@/lib/sendOtpEmail";
import { sendMail } from "@/lib/mail";
import { escapeHtml } from "@/lib/mailer";
import { createOtp, EMAIL_RE, normalizeEmail, otpRecentlySent } from "@/lib/otp";
import { limitRequest } from "@/lib/rate-limit";
import { SITE_NAME, SITE_URL } from "@/lib/site";
import bcrypt from "bcryptjs";
import { NextResponse } from "next/server";

// The same answer is returned whether or not the email is already registered,
// so this endpoint cannot be used to find out who has an account.
const ACCEPTED = {
  message: "Please check your email for a 6-digit OTP to verify your account.",
  action: "signup",
};

export async function POST(request) {
  try {
    const limited = limitRequest(request, "signup", { limit: 5, windowMs: 15 * 60 * 1000 });
    if (limited) return limited;

    const body = await request.json().catch(() => ({}));
    const email = normalizeEmail(body.email);
    const name = String(body.name ?? "").trim().slice(0, 100);
    const password = String(body.password ?? "");

    if (!email || !name || !password) {
      return NextResponse.json({ error: "All fields are required" }, { status: 400 });
    }

    if (email.length > 150 || !EMAIL_RE.test(email)) {
      return NextResponse.json({ error: "Invalid email format" }, { status: 400 });
    }

    if (password.length < 8 || password.length > 72) {
      return NextResponse.json(
        { error: "Password must be between 8 and 72 characters" },
        { status: 400 }
      );
    }

    const existingUser = await prisma.user.findUnique({ where: { email } });

    if (existingUser?.emailVerified) {
      // Tell the real owner by email instead of telling the visitor on screen.
      const perEmail = limitRequest(request, "signup-notice", {
        key: email,
        limit: 1,
        windowMs: 60 * 60 * 1000,
      });
      if (!perEmail) {
        await sendMail({
          to: email,
          subject: `You already have a ${SITE_NAME} account`,
          text: `Someone tried to create a ${SITE_NAME} account with this email, but you already have one.\n\nSign in: ${SITE_URL}/auth/login\nForgot your password? ${SITE_URL}/auth/forgot-password\n\nIf this wasn't you, you can ignore this email.`,
          html: `<p>Hello ${escapeHtml(existingUser.name || "there")},</p>
                 <p>Someone tried to create a ${escapeHtml(SITE_NAME)} account with this email, but you already have one.</p>
                 <p><a href="${SITE_URL}/auth/login">Sign in</a> or <a href="${SITE_URL}/auth/forgot-password">reset your password</a>.</p>
                 <p>If this wasn't you, you can ignore this email.</p>`,
        });
      }
      return NextResponse.json(ACCEPTED, { status: 201 });
    }

    if (existingUser && otpRecentlySent(existingUser)) {
      return NextResponse.json(ACCEPTED, { status: 201 });
    }

    const hashedPassword = await bcrypt.hash(password, 12);
    const otp = createOtp();

    // Send the code first; the account is only saved once the email went out.
    await sendOtpEmail({ email, name, otpCode: otp.code });

    if (existingUser) {
      // An unverified sign-up belongs to nobody yet: the newest attempt wins,
      // and only the person who can read the mailbox can finish it.
      await prisma.user.update({
        where: { id: existingUser.id },
        data: { name, password: hashedPassword, ...otp.fields },
      });
    } else {
      await prisma.user.create({
        data: { email, name, password: hashedPassword, role: "USER", ...otp.fields },
      });
    }

    return NextResponse.json(ACCEPTED, { status: 201 });
  } catch (error) {
    console.error("Sign-up API: Error", {
      message: error.message,
      timestamp: new Date().toISOString(),
    });
    return NextResponse.json(
      { error: "Could not create account. Please try again." },
      { status: 500 }
    );
  }
}
