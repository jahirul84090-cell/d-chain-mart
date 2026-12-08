import { NextResponse } from "next/server";

import { requireStaff } from "@/lib/authCheck";
import { prisma } from "@/lib/prisma";

// GET /api/admin/campaigns/{id} — progress while a send is running, and the
// addresses that failed once it has finished.
export async function GET(request, { params }) {
  const { response } = await requireStaff();
  if (response) return response;

  const { id } = await params;

  const campaign = await prisma.emailCampaign.findUnique({
    where: { id },
    select: {
      id: true,
      subject: true,
      bodyText: true,
      audience: true,
      status: true,
      totalCount: true,
      sentCount: true,
      failedCount: true,
      createdByName: true,
      createdAt: true,
      startedAt: true,
      finishedAt: true,
      error: true,
    },
  });
  if (!campaign) {
    return NextResponse.json({ error: "Campaign not found" }, { status: 404 });
  }

  // Only the failures are listed: the point is to see what went wrong, not
  // to pull the whole customer list back out through this route.
  const failures = await prisma.emailCampaignRecipient.findMany({
    where: { campaignId: id, status: "FAILED" },
    select: { email: true, error: true },
    take: 50,
  });

  return NextResponse.json({ campaign, failures }, { status: 200 });
}
