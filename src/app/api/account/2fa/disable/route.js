import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireStaff } from "@/lib/authCheck";
import { limitRequest } from "@/lib/rate-limit";
import { consumeBackupCode, decryptSecret, verifyTotp } from "@/lib/twoFactor";

// Requires a working code (TOTP or a backup code) before turning 2FA off —
// otherwise anyone who merely has the admin's browser session open could
// strip the second factor without ever proving they hold it.
export async function POST(request) {
  const { user, response } = await requireStaff();
  if (response) return response;

  const limited = limitRequest(request, "2fa-disable", {
    limit: 10,
    windowMs: 15 * 60 * 1000,
    key: user.id,
  });
  if (limited) return limited;

  const { code } = await request.json().catch(() => ({}));
  if (!code) {
    return NextResponse.json({ error: "Enter a code to confirm." }, { status: 400 });
  }

  const dbUser = await prisma.user.findUnique({
    where: { id: user.id },
    select: { twoFactorEnabled: true, twoFactorSecret: true, twoFactorBackupCodes: true },
  });

  if (!dbUser?.twoFactorEnabled) {
    return NextResponse.json({ error: "Two-factor authentication is already off." }, { status: 409 });
  }

  const secret = decryptSecret(dbUser.twoFactorSecret);
  const totpOk = verifyTotp(code, secret);
  const backupResult = totpOk ? null : await consumeBackupCode(dbUser.twoFactorBackupCodes, code);

  if (!totpOk && !backupResult?.ok) {
    return NextResponse.json({ error: "That code didn't match." }, { status: 400 });
  }

  await prisma.user.update({
    where: { id: user.id },
    data: {
      twoFactorEnabled: false,
      twoFactorSecret: null,
      twoFactorBackupCodes: null,
    },
  });

  return NextResponse.json({ ok: true });
}
