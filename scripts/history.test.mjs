import { test } from "node:test";
import assert from "node:assert/strict";
import { linearTrend, rangeStart } from "../src/history.ts";

test("Ranges end today and respect month lengths", () => {
  assert.equal(rangeStart("1m", "2026-03-31"), "2026-02-28");
  assert.equal(rangeStart("3m", "2026-12-27"), "2026-09-27");
  assert.equal(rangeStart("3m", "2026-05-31"), "2026-02-28");
  assert.equal(rangeStart("1y", "2028-02-29"), "2027-02-28");
  assert.equal(rangeStart("5y", "2026-01-15"), "2021-01-15");
  assert.equal(rangeStart("all", "2026-12-27"), null);
});

test("Trend weighs entries by their real dates", () => {
  const trend = linearTrend([
    { day: "2026-01-01", value: 80 },
    { day: "2026-01-02", value: 80.1 },
    { day: "2026-01-11T00:00:00", value: 81 },
  ]);
  assert.ok(Math.abs(trend.start - 80) < 1e-9);
  assert.ok(Math.abs(trend.end - 81) < 1e-9);
  assert.ok(Math.abs(trend.perMonth - 3.04375) < 1e-9);
});

test("Trend needs two different days", () => {
  assert.equal(linearTrend([]), null);
  assert.equal(linearTrend([{ day: "2026-01-01", value: 80 }]), null);
});
