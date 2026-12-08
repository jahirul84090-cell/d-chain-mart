import test from "node:test";
import assert from "node:assert/strict";

import {
  rangeFileSuffix,
  rangeWhere,
  resolveRange,
  toDhakaISODate,
} from "@/lib/date-range";

// A fixed moment to test against: 26 Nov 2026, 00:30 in Dhaka, which is still
// 25 Nov in UTC. Every "today" below must be the 26th, not the 25th.
const NOW = new Date("2026-11-25T18:30:00.000Z");

// The same instant written as Dhaka local time, so the expectations below
// read as the wall clock a shopkeeper would see.
const dhaka = (instant) =>
  instant === null
    ? null
    : new Date(instant.getTime() + 6 * 60 * 60 * 1000)
        .toISOString()
        .replace("Z", "")
        .replace(/\.000$/, "");

test("a Dhaka day is read in Dhaka, not in the server's zone", () => {
  // 18:30 UTC is already the next day in Bangladesh.
  assert.equal(toDhakaISODate(NOW), "2026-11-26");
  const today = resolveRange("today", {}, NOW);
  assert.equal(dhaka(today.from), "2026-11-26T00:00:00");
  assert.equal(dhaka(today.to), "2026-11-26T23:59:59.999");
});

test("yesterday is the whole previous Dhaka day", () => {
  const r = resolveRange("yesterday", {}, NOW);
  assert.equal(dhaka(r.from), "2026-11-25T00:00:00");
  assert.equal(dhaka(r.to), "2026-11-25T23:59:59.999");
  assert.equal(r.label, "Yesterday");
});

test("last 7 days counts today and the six days before it", () => {
  const r = resolveRange("last7", {}, NOW);
  assert.equal(dhaka(r.from), "2026-11-20T00:00:00");
  assert.equal(dhaka(r.to), "2026-11-26T23:59:59.999");
});

test("last 30 days ends today", () => {
  const r = resolveRange("last30", {}, NOW);
  assert.equal(dhaka(r.from), "2026-10-28T00:00:00");
  assert.equal(dhaka(r.to), "2026-11-26T23:59:59.999");
});

test("this month runs from the 1st to today", () => {
  const r = resolveRange("thisMonth", {}, NOW);
  assert.equal(dhaka(r.from), "2026-11-01T00:00:00");
  assert.equal(dhaka(r.to), "2026-11-26T23:59:59.999");
  assert.equal(r.label, "November 2026");
});

test("last month covers that month exactly", () => {
  const r = resolveRange("lastMonth", {}, NOW);
  assert.equal(dhaka(r.from), "2026-10-01T00:00:00");
  assert.equal(dhaka(r.to), "2026-10-31T23:59:59.999");
  assert.equal(r.label, "October 2026");
});

test("last month works across a year boundary", () => {
  // 3 Jan 2027 in Dhaka.
  const january = new Date("2027-01-02T20:00:00.000Z");
  const r = resolveRange("lastMonth", {}, january);
  assert.equal(dhaka(r.from), "2026-12-01T00:00:00");
  assert.equal(dhaka(r.to), "2026-12-31T23:59:59.999");
  assert.equal(r.label, "December 2026");
});

test("last month handles a short month after a long one", () => {
  // 15 March 2027: the month before is February, 28 days that year.
  const march = new Date("2027-03-15T06:00:00.000Z");
  const r = resolveRange("lastMonth", {}, march);
  assert.equal(dhaka(r.from), "2027-02-01T00:00:00");
  assert.equal(dhaka(r.to), "2027-02-28T23:59:59.999");
});

test("last month ends on the 29th in a leap year", () => {
  const march = new Date("2028-03-10T06:00:00.000Z");
  const r = resolveRange("lastMonth", {}, march);
  assert.equal(dhaka(r.to), "2028-02-29T23:59:59.999");
});

test("this year starts on 1 January", () => {
  const r = resolveRange("thisYear", {}, NOW);
  assert.equal(dhaka(r.from), "2026-01-01T00:00:00");
  assert.equal(r.label, "2026");
});

test("all time has no bounds", () => {
  const r = resolveRange("all", {}, NOW);
  assert.equal(r.from, null);
  assert.equal(r.to, null);
  assert.deepEqual(rangeWhere("createdAt", r), {});
});

test("an unknown preset falls back to all time", () => {
  const r = resolveRange("nonsense", {}, NOW);
  assert.equal(r.preset, "all");
  assert.equal(r.from, null);
});

test("a custom range covers both whole days", () => {
  const r = resolveRange("custom", { from: "2026-11-01", to: "2026-11-15" }, NOW);
  assert.equal(dhaka(r.from), "2026-11-01T00:00:00");
  assert.equal(dhaka(r.to), "2026-11-15T23:59:59.999");
  assert.equal(r.label, "1 Nov 2026 to 15 Nov 2026");
});

test("a custom range entered backwards is read the way round it was meant", () => {
  const r = resolveRange("custom", { from: "2026-11-15", to: "2026-11-01" }, NOW);
  assert.equal(dhaka(r.from), "2026-11-01T00:00:00");
  assert.equal(dhaka(r.to), "2026-11-15T23:59:59.999");
});

test("a custom range can be open on one side", () => {
  const onlyFrom = resolveRange("custom", { from: "2026-11-01" }, NOW);
  assert.equal(onlyFrom.to, null);
  assert.equal(onlyFrom.label, "From 1 Nov 2026");

  const onlyTo = resolveRange("custom", { to: "2026-11-01" }, NOW);
  assert.equal(onlyTo.from, null);
  assert.equal(onlyTo.label, "Up to 1 Nov 2026");
});

test("a custom range with nothing usable is all time", () => {
  for (const input of [{}, { from: "" }, { from: "rubbish", to: "15/11/2026" }]) {
    const r = resolveRange("custom", input, NOW);
    assert.equal(r.from, null, JSON.stringify(input));
    assert.equal(r.to, null, JSON.stringify(input));
  }
});

test("the filter only bounds the side that is set", () => {
  const both = rangeWhere("createdAt", resolveRange("lastMonth", {}, NOW));
  assert.ok(both.createdAt.gte instanceof Date && both.createdAt.lte instanceof Date);

  const open = rangeWhere("createdAt", resolveRange("custom", { from: "2026-11-01" }, NOW));
  assert.ok(open.createdAt.gte instanceof Date);
  assert.equal("lte" in open.createdAt, false);
});

test("the filename says which days the file covers", () => {
  assert.equal(rangeFileSuffix(resolveRange("all", {}, NOW)), "");
  assert.equal(rangeFileSuffix(resolveRange("today", {}, NOW)), "-2026-11-26");
  assert.equal(
    rangeFileSuffix(resolveRange("lastMonth", {}, NOW)),
    "-2026-10-01-to-2026-10-31"
  );
});
