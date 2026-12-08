import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireStaff } from "@/lib/authCheck";
import { encryptSecret, generateTotpSecret, totpQrCodeDataUrl } from "@/lib/twoFactor";

// Starts (or restarts) setup: generates a fresh secret and stores it
// encrypted, but 2FA stays off until POST /confirm proves the admin can
// actually produce a code from it. Calling this again before confirming
// simply replaces the pending secret — nothing is enabled yet either way.
export async function POST() {
  const { user, response } = await requireStaff();
  if (response) return response;

  const dbUser = await prisma.user.findUnique({
    where: { id: user.id },
    select: { email: true, twoFactorEnabled: true },
  });

  if (dbUser?.twoFactorEnabled) {
    return NextResponse.json(
      { error: "Two-factor authentication is already on. Turn it off before setting it up again." },
      { status: 409 }
    );
  }

  const secret = generateTotpSecret();

  await prisma.user.update({
    where: { id: user.id },
    data: { twoFactorSecret: encryptSecret(secret), twoFactorEnabled: false },
  });

  const qrCodeDataUrl = await totpQrCodeDataUrl(dbUser.email, secret);

  return NextResponse.json({ secret, qrCodeDataUrl });
}
