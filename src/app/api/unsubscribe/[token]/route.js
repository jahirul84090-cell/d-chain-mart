import { NextResponse } from "next/server";

import { prisma } from "@/lib/prisma";
import { readUnsubscribeToken } from "@/lib/email/unsubscribe";

/**
 * POST /api/unsubscribe/{token} — stop sending this customer campaign email.
 *
 * No session: the signed token in the URL is the proof, because somebody who
 * wants out must not have to sign in first. Only POST does anything, so the
 * link scanners that fetch every URL in an email cannot unsubscribe people by
 * accident; mail clients' own one-click button POSTs here (RFC 8058).
 */
export async function POST(request, { params }) {
  const { token } = await params;
  const userId = readUnsubscribeToken(token);

  if (!userId) {
    return NextResponse.json({ error: "That link is not valid" }, { status: 400 });
  }

  try {
    // updateMany, so a token for a since-deleted account is a quiet no-op
    // rather than an error page for the customer.
    await prisma.user.updateMany({
      where: { id: userId, marketingOptOutAt: null },
      data: { marketingOptOutAt: new Date() },
    });
    return NextResponse.json({ ok: true }, { status: 200 });
  } catch (error) {
    console.error("[POST /api/unsubscribe]", error);
    return NextResponse.json({ error: "Could not unsubscribe you" }, { status: 500 });
  }
}
