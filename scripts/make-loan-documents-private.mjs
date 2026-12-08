/**
 * One-time backfill: flip existing loan KYC documents to private on ImageKit.
 *
 * Why this exists
 * ---------------
 * app/api/loans/upload/route.js used to upload NID scans, selfies and nominee
 * photographs with `isPrivateFile: false`. Those objects are readable by URL
 * alone — no session, no expiry — and they stay that way until ImageKit is told
 * otherwise. The application now signs document URLs on the way out
 * (lib/loan-documents.js), but a signature on a *public* file is decoration:
 * the plain URL still works. Only this changes that.
 *
 * New uploads are already private. This is for the ones that predate the fix.
 *
 * What it does
 * ------------
 * Reads every LoanDocument row, resolves each stored URL to its ImageKit file,
 * and updates the ones that are still public. Nothing in the database changes —
 * `LoanDocument.url` stays the canonical unsigned URL, which is exactly what the
 * signing helper expects.
 *
 * Usage
 * -----
 *   node scripts/make-loan-documents-private.mjs           # dry run, default
 *   node scripts/make-loan-documents-private.mjs --apply   # perform updates
 *
 * Requires IMAGEKIT_PRIVATE_KEY, IMAGEKIT_PUBLIC_KEY, IMAGEKIT_URL_ENDPOINT and
 * DATABASE_URL in the environment (loaded from .env below).
 *
 * Safe to re-run: files already private are counted and skipped.
 */

import "dotenv/config";
import ImageKit from "imagekit";
import { PrismaClient } from "@prisma/client";

const APPLY = process.argv.includes("--apply");

const prisma = new PrismaClient();

const imagekit = new ImageKit({
  publicKey: process.env.IMAGEKIT_PUBLIC_KEY,
  privateKey: process.env.IMAGEKIT_PRIVATE_KEY,
  urlEndpoint: process.env.IMAGEKIT_URL_ENDPOINT,
});

const endpoint = String(process.env.IMAGEKIT_URL_ENDPOINT || "").replace(
  /\/+$/,
  ""
);

/**
 * Stored URL -> the file path ImageKit indexes it under.
 *
 * `listFiles` matches on path, not on URL, so the endpoint prefix has to come
 * off. Query strings are dropped too: a row written before the fix may carry
 * transformation parameters.
 */
function toFilePath(url) {
  const value = String(url || "");

  if (!endpoint || !value.startsWith(`${endpoint}/`)) return null;

  return value.slice(endpoint.length).split("?")[0];
}

async function main() {
  if (!process.env.IMAGEKIT_PRIVATE_KEY || !endpoint) {
    throw new Error(
      "IMAGEKIT_PRIVATE_KEY and IMAGEKIT_URL_ENDPOINT must be set."
    );
  }

  const documents = await prisma.loanDocument.findMany({
    select: { id: true, url: true, type: true, loanApplicationId: true },
    orderBy: { createdAt: "asc" },
  });

  console.log(
    `${documents.length} loan document(s) on record. Mode: ${
      APPLY ? "APPLY" : "DRY RUN (pass --apply to write)"
    }\n`
  );

  const counts = {
    madePrivate: 0,
    alreadyPrivate: 0,
    notFound: 0,
    unrecognisedUrl: 0,
    failed: 0,
  };

  for (const doc of documents) {
    const filePath = toFilePath(doc.url);

    if (!filePath) {
      counts.unrecognisedUrl += 1;
      console.warn(`  ? ${doc.id} (${doc.type}) — URL outside our endpoint`);
      continue;
    }

    try {
      // Look the file up by path. searchQuery is the documented way to resolve a
      // path to a fileId; there is no direct get-by-path in the SDK.
      const matches = await imagekit.listFiles({
        searchQuery: `filePath = "${filePath}"`,
        limit: 1,
      });

      const file = matches?.[0];

      if (!file) {
        counts.notFound += 1;
        console.warn(`  ? ${doc.id} (${doc.type}) — no ImageKit file at ${filePath}`);
        continue;
      }

      if (file.isPrivateFile) {
        counts.alreadyPrivate += 1;
        continue;
      }

      if (APPLY) {
        await imagekit.updateFileDetails(file.fileId, { isPrivateFile: true });
      }

      counts.madePrivate += 1;
      console.log(
        `  ${APPLY ? "✓" : "would fix"} ${doc.type} — ${filePath}`
      );
    } catch (error) {
      counts.failed += 1;
      console.error(`  ✗ ${doc.id} (${doc.type}) — ${error?.message}`);
    }
  }

  console.log("\nSummary");
  console.log(`  ${APPLY ? "made private" : "would make private"}: ${counts.madePrivate}`);
  console.log(`  already private:  ${counts.alreadyPrivate}`);
  console.log(`  not found:        ${counts.notFound}`);
  console.log(`  unrecognised URL: ${counts.unrecognisedUrl}`);
  console.log(`  failed:           ${counts.failed}`);

  if (!APPLY && counts.madePrivate > 0) {
    console.log("\nRe-run with --apply to perform these updates.");
  }

  // A file that was public has been reachable by URL for as long as it existed.
  // Making it private now closes future access; it does not un-share anything
  // that was already copied. Treat any leak of these URLs as a disclosure.
  if (APPLY && counts.madePrivate > 0) {
    console.log(
      "\nNote: these files were publicly readable until now. Locking them does" +
        "\nnot retract copies already taken."
    );
  }
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
