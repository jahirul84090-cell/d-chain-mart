import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireStaff } from "@/lib/authCheck";
import { countBackupCodes } from "@/lib/twoFactor";

export async function GET() {
  const { user, response } = await requireStaff();
  if (response) return response;

  const dbUser = await prisma.user.findUnique({
    where: { id: user.id },
    select: { twoFactorEnabled: true, twoFactorBackupCodes: true },
  });

  return NextResponse.json({
    enabled: !!dbUser?.twoFactorEnabled,
    backupCodesRemaining: dbUser?.twoFactorEnabled
      ? countBackupCodes(dbUser.twoFactorBackupCodes)
      : 0,
  });
}
