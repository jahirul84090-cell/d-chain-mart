import { NextResponse } from "next/server";

import { prisma } from "@/lib/prisma";
import { claimCampaign, runCampaign, STALE_AFTER_MS } from "@/lib/email/campaign-sender";

/**
 * Picks up a campaign whose send was interrupted.
 *
 * A send runs in the server process that started it, so a deploy or a crash
 * part way through would otherwise leave it stuck at SENDING forever. This
 * takes over anything that has not moved for a while. Recipients already
 * marked SENT are skipped, so nobody is emailed twice.
 *
 *   curl -fsS -H "Authorization: Bearer $CRON_SECRET" https://your-site/api/cron/campaigns
 */
export async function GET(request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return NextResponse.json({ error: "CRON_SECRET is not set" }, { status: 500 });
  }
  if (request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const staleBefore = new Date(Date.now() - STALE_AFTER_MS);
  const stalled = await prisma.emailCampaign.findMany({
    where: { status: "SENDING", startedAt: { lt: staleBefore } },
    select: { id: true, subject: true },
    take: 3,
  });

  const resumed = [];
  for (const campaign of stalled) {
    if (await claimCampaign(campaign.id, { allowStale: true })) {
      const result = await runCampaign(campaign.id);
      resumed.push({ id: campaign.id, subject: campaign.subject, ...result });
    }
  }

  return NextResponse.json({ checked: stalled.length, resumed }, { status: 200 });
}
