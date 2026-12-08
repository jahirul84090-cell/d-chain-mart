import { NextResponse } from "next/server";

import { requireStaff } from "@/lib/authCheck";
import { limitRequest } from "@/lib/rate-limit";
import { cleanText } from "@/lib/sanitize";
import { prisma } from "@/lib/prisma";
import { sendMail } from "@/lib/mailer";
import { campaignHtml, campaignText } from "@/lib/email/campaign-template";

/**
 * POST /api/admin/campaigns/test — send one copy to the staff member's own
 * address, so the real thing is seen in a real inbox before it goes out.
 *
 * The address is never taken from the request: it is always the signed-in
 * staff member's own, so this cannot be used to mail somebody else.
 */
export async function POST(request) {
  const { user, response } = await requireStaff();
  if (response) return response;

  const limited = limitRequest(request, "test-campaign", {
    key: user.id,
    limit: 20,
    windowMs: 60 * 60 * 1000,
    message: "Too many test emails. Try again in a few minutes.",
  });
  if (limited) return limited;

  try {
    // The staff guard returns only id and role, so the address is read here.
    const staff = await prisma.user.findUnique({
      where: { id: user.id },
      select: { id: true, name: true, email: true },
    });
    if (!staff?.email) {
      return NextResponse.json(
        { error: "Your staff account has no email address to send a test to" },
        { status: 400 }
      );
    }

    const body = await request.json().catch(() => ({}));
    const subject = cleanText(body.subject, 200);
    const text = cleanText(body.body, 8000);

    if (!subject || !text) {
      return NextResponse.json({ error: "Write a subject and a message first" }, { status: 400 });
    }

    await sendMail({
      to: staff.email,
      subject: `[Test] ${subject}`,
      html: campaignHtml({
        subject,
        body: text,
        name: staff.name,
        userId: staff.id,
      }),
      text: campaignText({ body: text, name: staff.name, userId: staff.id }),
    });

    return NextResponse.json({ sentTo: staff.email }, { status: 200 });
  } catch (error) {
    console.error("[POST /api/admin/campaigns/test]", error);
    return NextResponse.json(
      { error: `Could not send the test: ${error.message}` },
      { status: 500 }
    );
  }
}
