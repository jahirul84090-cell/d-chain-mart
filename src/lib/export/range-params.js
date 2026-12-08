import { rangeFileSuffix, rangeWhere, resolveRange } from "../date-range";

/**
 * Read the export date range off a request's query string.
 *
 * Accepts `range` (a preset name) with `from`/`to` for a custom range, and
 * also the older `fromDate`/`toDate` the orders list already sends, so a
 * bookmarked URL keeps working.
 *
 * Returns the resolved range plus the two things every export needs from it:
 * a Prisma `where` fragment for `field`, and the filename suffix.
 */
export function readRange(searchParams, field = "createdAt") {
  const preset = searchParams.get("range");
  const from = searchParams.get("from") || searchParams.get("fromDate") || "";
  const to = searchParams.get("to") || searchParams.get("toDate") || "";

  // No preset but dates given: treat it as a custom range.
  const resolved = resolveRange(preset || (from || to ? "custom" : "all"), { from, to });

  return {
    ...resolved,
    where: rangeWhere(field, resolved),
    fileSuffix: rangeFileSuffix(resolved),
  };
}
