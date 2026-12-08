import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/user";
import { limitRequest } from "@/lib/rate-limit";

// PATCH { currentPassword, newPassword } — change the signed-in user's password.
export async function PATCH(request) {
  try {
    const current = await getCurrentUser();
    if (!current) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const limited = limitRequest(request, "change-password", {
      key: current.id,
      limit: 8,
      windowMs: 15 * 60 * 1000,
    });
    if (limited) return limited;

    const body = await request.json().catch(() => ({}));
    const currentPassword = String(body.currentPassword ?? "");
    const newPassword = String(body.newPassword ?? "");
    if (newPassword.length < 8 || newPassword.length > 72) {
      return NextResponse.json(
        { error: "New password must be between 8 and 72 characters." },
        { status: 400 }
      );
    }

    const user = await prisma.user.findUnique({
      where: { id: current.id },
      select: { id: true, password: true },
    });
    if (!user?.password) {
      return NextResponse.json(
        { error: "This account signs in with Google, so it has no password to change." },
        { status: 400 }
      );
    }

    const valid = await bcrypt.compare(currentPassword, user.password);
    if (!valid) {
      return NextResponse.json({ error: "Your current password is incorrect." }, { status: 400 });
    }
    if (await bcrypt.compare(newPassword, user.password)) {
      return NextResponse.json({ error: "Choose a password you haven't used here before." }, { status: 400 });
    }

    await prisma.user.update({
      where: { id: user.id },
      data: {
        password: await bcrypt.hash(newPassword, 12),
        // Signs out every device, including this one; the page then asks the
        // user to sign in again with the new password.
        lastSessionInvalidation: new Date(),
      },
    });
    return NextResponse.json({ success: true, signedOut: true });
  } catch (error) {
    console.error("PATCH /api/profile/password failed", error);
    return NextResponse.json({ error: "Could not change your password." }, { status: 500 });
  }
}
