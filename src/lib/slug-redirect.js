import { prisma } from "./prisma";

/**
 * Remembers that `fromSlug` moved to `toSlug`, so old links and search
 * results keep working with a permanent redirect. `db` can be a transaction.
 */
export async function recordSlugChange(type, fromSlug, toSlug, db = prisma) {
  if (!fromSlug || !toSlug || fromSlug === toSlug) return;

  // The new slug is a live page again, so it must not redirect anywhere.
  await db.slugRedirect.deleteMany({ where: { type, fromSlug: toSlug } });
  // Point earlier redirects straight at the newest slug (no redirect chains).
  await db.slugRedirect.updateMany({ where: { type, toSlug: fromSlug }, data: { toSlug } });
  await db.slugRedirect.upsert({
    where: { type_fromSlug: { type, fromSlug } },
    update: { toSlug },
    create: { type, fromSlug, toSlug },
  });
}

// Returns the slug an old URL should redirect to, or null.
export async function findSlugRedirect(type, slug) {
  try {
    const row = await prisma.slugRedirect.findUnique({
      where: { type_fromSlug: { type, fromSlug: slug } },
      select: { toSlug: true },
    });
    return row?.toSlug || null;
  } catch {
    return null;
  }
}
