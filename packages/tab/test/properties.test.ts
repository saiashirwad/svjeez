import { expect, test } from "bun:test";
import fc from "fast-check";
import type { TabProps } from "../src/index.ts";
import { caseOf, decorOf, fonts } from "./arbitrary.ts";
import type { Case } from "./arbitrary.ts";
import { problemsOf, textOf } from "./inspect.ts";

const propsOf = ({ score, size, width, font, tuning, decor }: Case): TabProps => ({
  score,
  font: fonts[font] ?? fonts[0]!,
  size,
  width,
  tuning,
  colors: { line: "#8e8e93", ink: "#1d1d1f", muted: "#6e6e73", accent: "#e8751a" },
  notes: decorOf(decor),
});

test("random tabs render without overlaps, overflow or off-string numbers", () => {
  fc.assert(
    fc.property(caseOf, (c) => {
      const problems = problemsOf(propsOf(c), fonts[c.font] ?? fonts[0]!);

      if (problems.length > 0) {
        throw new Error(
          `${problems.slice(0, 5).join("\n")}\n\nsize ${c.size}, width ${c.width}, font ${c.font}, tuning ${c.tuning.join(" ")}\n${textOf(c.score)}`,
        );
      }
    }),
    { numRuns: 200 },
  );
  expect(true).toBe(true);
});
