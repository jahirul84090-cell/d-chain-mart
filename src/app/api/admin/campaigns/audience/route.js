import { NextResponse } from "next/server";

import { requireStaff } from "@/lib/authCheck";
import { prisma } from "@/lib/prisma";
import { AUDIENCES, AUDIENCE_VALUES, audienceWhere } from "@/lib/email/audience";

// GET /api/admin/campaigns/audience — how many customers each audience holds,
// plus how many have unsubscribed, so the composer can say who will get it
// before anything is sent.
export async function GET() {
  const { response } = await requireStaff();
  if (response) return response;

  try {
    const counts = Object.fromEntries(
      await Promise.all(
        AUDIENCE_VALUES.map(async (value) => [
          value,
          await prisma.user.count({ where: audienceWhere(value) }),
        ])
      )
    );

    const unsubscribed = await prisma.user.count({
      where: { marketingOptOutAt: { not: null } },
    });

    return NextResponse.json({ audiences: AUDIENCES, counts, unsubscribed }, { status: 200 });
  } catch (error) {
    console.error("[GET /api/admin/campaigns/audience]", error);
    return NextResponse.json({ error: "Could not count the audience" }, { status: 500 });
  }
}
