import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { DUMMY_HASH } from "@/lib/auth";
import { EMAIL_RE, normalizeEmail } from "@/lib/otp";
import { limitRequest } from "@/lib/rate-limit";

// Lets the login form know, before anyone is actually signed in, whether to
// show the "enter your code" step next. This repeats the same password
// check NextAuth's authorize() does (same dummy-hash timing, same generic
// error) — it never signs anyone in by itself, so it adds no way to get in
// that authorize() doesn't already gate. Its own rate limit is separate from
// (and looser than) the real login limit, so a normal two-step sign-in never
// eats into the 8-attempt budget that actually protects the password.
export async function POST(request) {
  const { email: rawEmail, password } = await request.json().catch(() => ({}));
  const email = normalizeEmail(rawEmail);
  const WINDOW_MS = 15 * 60 * 1000;

  if (!email || !password || !EMAIL_RE.test(email)) {
    return NextResponse.json({ error: "Email and password are required" }, { status: 400 });
  }

  const ipLimited = limitRequest(request, "login-check-ip", { limit: 30, windowMs: WINDOW_MS });
  if (ipLimited) return ipLimited;
  const accountLimited = limitRequest(request, "login-check", {
    limit: 15,
    windowMs: WINDOW_MS,
    key: email,
  });
  if (accountLimited) return accountLimited;

  const user = await prisma.user.findUnique({ where: { email } });
  const passwordOk = await bcrypt.compare(password, user?.password || DUMMY_HASH);

  if (!user || !user.password || !passwordOk) {
    return NextResponse.json({ error: "Incorrect email or password." }, { status: 401 });
  }

  if (user.isBlocked) {
    return NextResponse.json(
      { error: "This account has been suspended. Please contact support." },
      { status: 403 }
    );
  }

  if (!user.emailVerified) {
    return NextResponse.json(
      {
        error:
          "Email not verified. Please check your email for the OTP or resend it at the verification page.",
      },
      { status: 403 }
    );
  }

  return NextResponse.json({ requires2FA: !!user.twoFactorEnabled });
}
