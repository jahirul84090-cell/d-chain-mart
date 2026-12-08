// Date ranges for the lists and the exports.
//
// Every boundary is a civil day in Bangladesh, not in the server's own time
// zone. "Last 7 days" has to mean seven Dhaka days whether the code runs on a
// laptop in Dhaka or a container in Virginia, or a shop owner exporting at
// 1am would get a file that starts and ends on the wrong day.
//
// Bangladesh is UTC+6 all year — it has had no daylight saving since 2010 —
// so a fixed offset is exact here, and keeps this a pure function that can be
// used on the server and in the browser alike.

const OFFSET_MS = 6 * 60 * 60 * 1000;

// The civil year/month/day in Dhaka for an instant.
function dhakaParts(instant) {
  const shifted = new Date(instant.getTime() + OFFSET_MS);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth(), // 0-11
    day: shifted.getUTCDate(),
  };
}

// The instant a Dhaka day begins (00:00:00.000 local).
function dhakaDayStart(year, month, day) {
  return new Date(Date.UTC(year, month, day, 0, 0, 0, 0) - OFFSET_MS);
}

// The instant a Dhaka day ends (23:59:59.999 local).
function dhakaDayEnd(year, month, day) {
  return new Date(Date.UTC(year, month, day, 23, 59, 59, 999) - OFFSET_MS);
}

// "2026-11-26" for a Dhaka civil day, the form the date inputs use.
export function toDhakaISODate(instant) {
  const { year, month, day } = dhakaParts(instant);
  return `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

// Parse "2026-11-26" as a Dhaka civil day. Returns null for anything else.
function parseISODate(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value || "").trim());
  if (!match) return null;
  const [, year, month, day] = match.map(Number);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return { year, month: month - 1, day };
}

// Shown in the picker, in this order.
export const RANGE_PRESETS = [
  { value: "all", label: "All time" },
  { value: "today", label: "Today" },
  { value: "yesterday", label: "Yesterday" },
  { value: "last7", label: "Last 7 days" },
  { value: "last30", label: "Last 30 days" },
  { value: "thisMonth", label: "This month" },
  { value: "lastMonth", label: "Last month" },
  { value: "thisYear", label: "This year" },
  { value: "custom", label: "Custom range" },
];

export const DEFAULT_RANGE = "all";

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

const shortDate = (instant) => {
  const { year, month, day } = dhakaParts(instant);
  return `${day} ${MONTHS[month].slice(0, 3)} ${year}`;
};

/**
 * Turn a preset (and, for "custom", a pair of yyyy-mm-dd strings) into the
 * instants a query should use.
 *
 * Returns { from, to, label, preset }. `from` and `to` are Date or null;
 * null means "no bound on this side", so "all" is { from: null, to: null }.
 * `now` is injectable so the behaviour can be tested at a fixed moment.
 */
export function resolveRange(preset, { from, to } = {}, now = new Date()) {
  const today = dhakaParts(now);
  const startOfToday = () => dhakaDayStart(today.year, today.month, today.day);
  const endOfToday = () => dhakaDayEnd(today.year, today.month, today.day);

  const range = (fromDate, toDate, label) => ({ from: fromDate, to: toDate, label, preset });

  switch (preset) {
    case "today":
      return range(startOfToday(), endOfToday(), "Today");

    case "yesterday": {
      const start = dhakaDayStart(today.year, today.month, today.day - 1);
      const end = dhakaDayEnd(today.year, today.month, today.day - 1);
      return range(start, end, "Yesterday");
    }

    // Counted inclusive of today, so "last 7 days" is today and the six
    // days before it — what someone means when they say the last week.
    case "last7":
      return range(
        dhakaDayStart(today.year, today.month, today.day - 6),
        endOfToday(),
        "Last 7 days"
      );

    case "last30":
      return range(
        dhakaDayStart(today.year, today.month, today.day - 29),
        endOfToday(),
        "Last 30 days"
      );

    case "thisMonth":
      return range(
        dhakaDayStart(today.year, today.month, 1),
        endOfToday(),
        `${MONTHS[today.month]} ${today.year}`
      );

    case "lastMonth": {
      // Day 0 of this month is the last day of the previous one, so the end
      // of the range is right even in January and after a short month.
      const start = dhakaDayStart(today.year, today.month - 1, 1);
      const endParts = dhakaParts(dhakaDayStart(today.year, today.month, 0));
      const end = dhakaDayEnd(endParts.year, endParts.month, endParts.day);
      const startParts = dhakaParts(start);
      return range(start, end, `${MONTHS[startParts.month]} ${startParts.year}`);
    }

    case "thisYear":
      return range(dhakaDayStart(today.year, 0, 1), endOfToday(), String(today.year));

    case "custom": {
      let fromParts = parseISODate(from);
      let toParts = parseISODate(to);

      // Entered the wrong way round: read it as the range they meant. The
      // days are swapped before the boundaries are built, so the start is
      // still the beginning of its day and the end the end of its own.
      if (fromParts && toParts) {
        const a = Date.UTC(fromParts.year, fromParts.month, fromParts.day);
        const b = Date.UTC(toParts.year, toParts.month, toParts.day);
        if (a > b) [fromParts, toParts] = [toParts, fromParts];
      }

      // A half-open custom range is fine: one side set, the other open.
      const start = fromParts
        ? dhakaDayStart(fromParts.year, fromParts.month, fromParts.day)
        : null;
      const end = toParts ? dhakaDayEnd(toParts.year, toParts.month, toParts.day) : null;

      if (!start && !end) return range(null, null, "All time");

      const label = start && end
        ? `${shortDate(start)} to ${shortDate(end)}`
        : start
        ? `From ${shortDate(start)}`
        : `Up to ${shortDate(end)}`;
      return range(start, end, label);
    }

    case "all":
    default:
      return { from: null, to: null, label: "All time", preset: "all" };
  }
}

/**
 * A Prisma filter for one date column, or {} when the range is unbounded.
 * `resolveRange` output goes straight in.
 */
export function rangeWhere(field, { from, to }) {
  if (!from && !to) return {};
  return {
    [field]: {
      ...(from ? { gte: from } : {}),
      ...(to ? { lte: to } : {}),
    },
  };
}

/** The part of an export filename that says which days it covers. */
export function rangeFileSuffix({ from, to, preset }) {
  if (preset === "all" || (!from && !to)) return "";
  if (from && to) {
    const a = toDhakaISODate(from);
    const b = toDhakaISODate(to);
    return a === b ? `-${a}` : `-${a}-to-${b}`;
  }
  return from ? `-from-${toDhakaISODate(from)}` : `-upto-${toDhakaISODate(to)}`;
}
