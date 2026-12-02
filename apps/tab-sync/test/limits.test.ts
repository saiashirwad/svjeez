import { describe, expect, test } from "bun:test";
import { LIMITS, overLimit, take } from "../src/limits.ts";
import type { Bucket } from "../src/limits.ts";
import { summarize } from "../src/history.ts";
import { STANDARD, doc } from "./helpers.ts";

describe("overLimit", () => {
  test("a score at every limit fits; one past any does not", () => {
    const lines = Array<string>(LIMITS.maxMeasures).fill("q r |");
    expect(overLimit(doc(lines))).toBeUndefined();
    expect(overLimit(doc([...lines, "q r |"]))).toContain("measures");
    expect(overLimit(doc(["x".repeat(LIMITS.maxLineLength)]))).toBeUndefined();
    expect(overLimit(doc(["x".repeat(LIMITS.maxLineLength + 1)]))).toContain("measure 1");
    const strings = Array<string>(LIMITS.maxTuningStrings).fill("E");
    expect(overLimit(doc(["q r |"], strings))).toBeUndefined();
    expect(overLimit(doc(["q r |"], [...strings, "E"]))).toContain("strings");
    expect(overLimit(doc(["q r |"], STANDARD))).toBeUndefined();
  });
});

describe("take", () => {
  test("a new bucket allows a full burst, then refuses", () => {
    let bucket: Bucket | undefined;
    let allowed = 0;
    for (let i = 0; i < LIMITS.opsBurst + 10; i++) {
      const spent = take(bucket, 1000);
      bucket = spent.bucket;
      allowed += spent.allowed ? 1 : 0;
    }
    expect(allowed).toBe(LIMITS.opsBurst);
  });

  test("it refills at opsPerSecond and never past the burst", () => {
    const empty: Bucket = { tokens: 0, at: 0 };
    expect(take(empty, 49).allowed).toBe(false);
    expect(take(empty, 50).allowed).toBe(true);
    const full = take({ tokens: LIMITS.opsBurst, at: 0 }, 3_600_000);
    expect(full.bucket.tokens).toBe(LIMITS.opsBurst - 1);
  });
});

describe("summarize", () => {
  test("says which measures or tuning an op touched, not what it wrote", () => {
    expect(summarize({ _tag: "ReplaceMeasures", from: 2, count: 1, lines: ["a", "b"] })).toEqual({
      _tag: "ReplaceMeasures",
      from: 2,
      removed: 1,
      inserted: 2,
    });
    expect(summarize({ _tag: "SetTuning", notes: ["D", "A"] })).toEqual({
      _tag: "SetTuning",
      notes: ["D", "A"],
    });
  });
});
