import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireStaff } from "@/lib/authCheck";
import { limitRequest } from "@/lib/rate-limit";
import {
  decryptSecret,
  generateBackupCodes,
  hashBackupCodes,
  verifyTotp,
} from "@/lib/twoFactor";

// Proves the admin can actually generate a code from the secret shown in
// /setup before 2FA turns on — this is what prevents a broken scan (wrong
// app, clock skew) from locking the account out silently.
export async function POST(request) {
  const { user, response } = await requireStaff();
  if (response) return response;

  const limited = limitRequest(request, "2fa-confirm", {
    limit: 10,
    windowMs: 15 * 60 * 1000,
    key: user.id,
  });
  if (limited) return limited;

  const { code } = await request.json().catch(() => ({}));
  if (!code) {
    return NextResponse.json({ error: "Enter the 6-digit code." }, { status: 400 });
  }

  const dbUser = await prisma.user.findUnique({
    where: { id: user.id },
    select: { twoFactorSecret: true, twoFactorEnabled: true },
  });

  if (dbUser?.twoFactorEnabled) {
    return NextResponse.json({ error: "Two-factor authentication is already on." }, { status: 409 });
  }

  const secret = decryptSecret(dbUser?.twoFactorSecret);
  if (!secret) {
    return NextResponse.json(
      { error: "No setup in progress. Start setup again." },
      { status: 400 }
    );
  }

  if (!verifyTotp(code, secret)) {
    return NextResponse.json({ error: "That code didn't match. Check the time on your phone and try again." }, { status: 400 });
  }

  const backupCodes = generateBackupCodes();
  await prisma.user.update({
    where: { id: user.id },
    data: {
      twoFactorEnabled: true,
      twoFactorBackupCodes: await hashBackupCodes(backupCodes),
    },
  });

  return NextResponse.json({ backupCodes });
}
