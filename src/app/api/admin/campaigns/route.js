import { NextResponse } from "next/server";
import { after } from "next/server";

import { requireStaff } from "@/lib/authCheck";
import { prisma } from "@/lib/prisma";
import { limitRequest } from "@/lib/rate-limit";
import { cleanText } from "@/lib/sanitize";
import { AUDIENCE_VALUES, audienceWhere } from "@/lib/email/audience";
import { claimCampaign, runCampaign } from "@/lib/email/campaign-sender";

const MAX_SUBJECT = 200;
const MAX_BODY = 8000;
// A shop this size will never legitimately email more than this at once, and
// the cap stops one mistaken click from mailing a whole imported list.
const MAX_RECIPIENTS = 5000;

// GET /api/admin/campaigns — what has been sent, newest first.
export async function GET() {
  const { response } = await requireStaff();
  if (response) return response;

  const campaigns = await prisma.emailCampaign.findMany({
    orderBy: { createdAt: "desc" },
    take: 30,
    select: {
      id: true,
      subject: true,
      audience: true,
      status: true,
      totalCount: true,
      sentCount: true,
      failedCount: true,
      createdByName: true,
      createdAt: true,
      finishedAt: true,
      error: true,
    },
  });

  return NextResponse.json({ campaigns }, { status: 200 });
}

/**
 * POST /api/admin/campaigns — write the campaign down, then start sending.
 *
 * The recipient list is frozen into rows before the first email goes out, so
 * the send is a fixed set of people rather than a live query that could drift
 * while it runs.
 */
export async function POST(request) {
  const { user, response } = await requireStaff();
  if (response) return response;

  // Sending to every customer is the most consequential button in the
  // dashboard, so it is rate limited even for staff.
  const limited = limitRequest(request, "send-campaign", {
    key: user.id,
    limit: 5,
    windowMs: 60 * 60 * 1000,
    message: "Several campaigns have gone out in the last hour. Try again later.",
  });
  if (limited) return limited;

  try {
    const body = await request.json().catch(() => ({}));
    const subject = cleanText(body.subject, MAX_SUBJECT);
    const text = cleanText(body.body, MAX_BODY);
    const audience = AUDIENCE_VALUES.includes(body.audience) ? body.audience : null;

    if (!subject) {
      return NextResponse.json({ error: "Write a subject" }, { status: 400 });
    }
    if (!text) {
      return NextResponse.json({ error: "Write the message" }, { status: 400 });
    }
    if (!audience) {
      return NextResponse.json({ error: "Choose who it goes to" }, { status: 400 });
    }

    const recipients = await prisma.user.findMany({
      where: audienceWhere(audience),
      select: { id: true, email: true },
      take: MAX_RECIPIENTS + 1,
    });

    if (recipients.length === 0) {
      return NextResponse.json(
        { error: "Nobody is in that audience right now" },
        { status: 400 }
      );
    }
    if (recipients.length > MAX_RECIPIENTS) {
      return NextResponse.json(
        {
          error: `That audience is over the ${MAX_RECIPIENTS} limit for one campaign. Narrow it down.`,
        },
        { status: 400 }
      );
    }

    // The staff guard returns only id and role, so the name is read here for
    // the record of who sent it.
    const staff = await prisma.user.findUnique({
      where: { id: user.id },
      select: { name: true, email: true },
    });

    // The campaign and its recipient rows are written together: a half-made
    // campaign with no recipients could otherwise be picked up by the sweep.
    const campaign = await prisma.$transaction(async (tx) => {
      const created = await tx.emailCampaign.create({
        data: {
          subject,
          bodyText: text,
          audience,
          totalCount: recipients.length,
          createdById: user.id,
          createdByName: staff?.name || staff?.email || null,
        },
      });
      await tx.emailCampaignRecipient.createMany({
        data: recipients.map((recipient) => ({
          campaignId: created.id,
          userId: recipient.id,
          email: recipient.email,
        })),
      });
      return created;
    });

    const claimed = await claimCampaign(campaign.id);
    if (!claimed) {
      return NextResponse.json({ error: "That campaign is already sending" }, { status: 409 });
    }

    // Sending hundreds of emails takes minutes, far longer than a request may
    // run, so it carries on after the response. `after` keeps the work alive
    // on the server rather than being cut off when the response is sent.
    after(() => runCampaign(campaign.id));

    return NextResponse.json(
      { campaign: { id: campaign.id, totalCount: campaign.totalCount } },
      { status: 202 }
    );
  } catch (error) {
    console.error("[POST /api/admin/campaigns]", error);
    return NextResponse.json({ error: "Could not start the campaign" }, { status: 500 });
  }
}
