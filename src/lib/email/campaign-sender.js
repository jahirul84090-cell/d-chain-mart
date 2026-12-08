// Sends a campaign, a few customers at a time.
//
// Three things make this safe to run on a real shop:
//
//   Resumable. Every recipient is a row, and a row is marked SENT the moment
//   its email goes out. Picking a campaign up again skips anyone already
//   done, so a restart mid-send never emails the same customer twice.
//
//   Paced. Mail servers throttle, and a burst of several hundred messages is
//   what gets a sending domain rate-limited or blocked. Messages go out in
//   small batches with a pause between them.
//
//   Single-flight. A campaign is claimed with a conditional update before any
//   mail is sent, so two clicks, or a click plus the cron sweep, cannot start
//   the same send twice.

import { prisma } from "../prisma";
import { sendMail } from "../mailer";
import { campaignHtml, campaignText } from "./campaign-template";
import { unsubscribePostUrl } from "./unsubscribe";

const BATCH_SIZE = 10;
const PAUSE_MS = 1000;
// A campaign still marked SENDING after this long lost its process to a
// restart or a crash, and the cron sweep may take it over.
export const STALE_AFTER_MS = 10 * 60 * 1000;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Work through a campaign's pending recipients until none are left.
 *
 * Returns { sent, failed, skipped }. Call it without awaiting to let a send
 * run on behind the request that started it.
 */
export async function runCampaign(campaignId) {
  const campaign = await prisma.emailCampaign.findUnique({ where: { id: campaignId } });
  if (!campaign) return { sent: 0, failed: 0, skipped: 0 };

  let sent = 0;
  let failed = 0;
  let skipped = 0;

  try {
    for (;;) {
      const batch = await prisma.emailCampaignRecipient.findMany({
        where: { campaignId, status: "PENDING" },
        take: BATCH_SIZE,
        include: {
          user: { select: { id: true, name: true, email: true, marketingOptOutAt: true } },
        },
      });
      if (batch.length === 0) break;

      for (const recipient of batch) {
        // Checked again here, not only when the list was built: somebody who
        // unsubscribes while a long send is running must not be emailed.
        if (!recipient.user || recipient.user.marketingOptOutAt || !recipient.user.email) {
          await prisma.emailCampaignRecipient.update({
            where: { id: recipient.id },
            data: { status: "SKIPPED", error: "Unsubscribed or no address" },
          });
          skipped += 1;
          continue;
        }

        try {
          await sendMail({
            to: recipient.user.email,
            subject: campaign.subject,
            html: campaignHtml({
              subject: campaign.subject,
              body: campaign.bodyText,
              name: recipient.user.name,
              userId: recipient.user.id,
            }),
            text: campaignText({
              body: campaign.bodyText,
              name: recipient.user.name,
              userId: recipient.user.id,
            }),
            // Mail clients offer a one-click unsubscribe from these headers,
            // which keeps complaints down and reputation up.
            headers: {
              "List-Unsubscribe": `<${unsubscribePostUrl(recipient.user.id)}>`,
              "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
            },
          });

          await prisma.emailCampaignRecipient.update({
            where: { id: recipient.id },
            data: { status: "SENT", sentAt: new Date(), error: null },
          });
          sent += 1;
        } catch (error) {
          // One bad address must not stop the campaign.
          await prisma.emailCampaignRecipient.update({
            where: { id: recipient.id },
            data: { status: "FAILED", error: String(error.message).slice(0, 300) },
          });
          failed += 1;
        }
      }

      // Counts live on the campaign so the dashboard can show progress
      // without counting rows on every poll.
      const [sentTotal, failedTotal] = await Promise.all([
        prisma.emailCampaignRecipient.count({ where: { campaignId, status: "SENT" } }),
        prisma.emailCampaignRecipient.count({ where: { campaignId, status: "FAILED" } }),
      ]);
      await prisma.emailCampaign.update({
        where: { id: campaignId },
        data: { sentCount: sentTotal, failedCount: failedTotal },
      });

      await sleep(PAUSE_MS);
    }

    await prisma.emailCampaign.update({
      where: { id: campaignId },
      data: { status: "SENT", finishedAt: new Date() },
    });
  } catch (error) {
    console.error("[campaign] run failed", campaignId, error);
    await prisma.emailCampaign.update({
      where: { id: campaignId },
      data: {
        status: "FAILED",
        finishedAt: new Date(),
        error: String(error.message).slice(0, 1000),
      },
    });
  }

  return { sent, failed, skipped };
}

/**
 * Claim a campaign for sending. Returns true only for the caller that won,
 * so a second click or the cron sweep does nothing.
 */
export async function claimCampaign(campaignId, { allowStale = false } = {}) {
  const staleBefore = new Date(Date.now() - STALE_AFTER_MS);
  const { count } = await prisma.emailCampaign.updateMany({
    where: {
      id: campaignId,
      OR: [
        { status: "DRAFT" },
        // Only a send that has clearly been abandoned can be taken over.
        ...(allowStale ? [{ status: "SENDING", startedAt: { lt: staleBefore } }] : []),
      ],
    },
    data: { status: "SENDING", startedAt: new Date(), error: null },
  });
  return count === 1;
}
