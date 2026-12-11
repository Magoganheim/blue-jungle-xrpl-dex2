import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { formatAge, formatLaunchDate } from "./format.ts";

const at = (iso: string) => Date.parse(iso);

describe("formatAge", () => {
  it("keeps a dash for a missing launch time", () => {
    assert.equal(formatAge(null), "—");
    assert.equal(formatAge(Number.NaN, at("2026-08-10T00:00:00Z")), "—");
  });

  it("uses a one-minute floor, then minutes, then two units", () => {
    const start = at("2026-08-10T12:00:00Z");
    assert.equal(formatAge(start, start + 30_000), "<1m");
    assert.equal(formatAge(start, at("2026-08-10T12:12:00Z")), "12m");
    assert.equal(formatAge(start, at("2026-08-10T17:20:00Z")), "5h 20m");
    assert.equal(formatAge(start, at("2026-08-10T17:00:00Z")), "5h");
    assert.equal(formatAge(start, at("2026-08-13T16:00:00Z")), "3d 4h");
    assert.equal(formatAge(start, at("2026-08-13T12:00:00Z")), "3d");
    assert.equal(formatAge(at("2026-06-01T00:00:00Z"), at("2026-08-13T00:00:00Z")), "2mo 12d");
    assert.equal(formatAge(at("2024-08-10T00:00:00Z"), at("2026-11-10T00:00:00Z")), "2y 3mo");
    assert.equal(formatAge(at("2024-08-10T00:00:00Z"), at("2026-08-10T00:00:00Z")), "2y");
  });

  it("recomputes from the launch timestamp when the clock moves", () => {
    const issuedAt = at("2026-08-10T12:00:00Z");
    assert.equal(formatAge(issuedAt, at("2026-08-10T12:12:00Z")), "12m");
    assert.equal(formatAge(issuedAt, at("2026-08-10T12:40:00Z")), "40m");
  });
});

describe("formatLaunchDate", () => {
  it("formats dateon as a launch label", () => {
    assert.equal(formatLaunchDate(at("2024-08-10T00:00:00Z")), "Launched Aug 10, 2024");
    assert.equal(formatLaunchDate(null), null);
  });
});