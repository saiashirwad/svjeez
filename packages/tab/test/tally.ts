// Hill-climbing aid, not a test: tallies problems over many random tabs.
// bun --conditions @svjeez/source test/tally.ts [runs] [seed]
import fc from "fast-check";
import { caseOf, decorOf, fonts } from "./arbitrary.ts";
import { problemsOf, textOf } from "./inspect.ts";

const runs = Number(process.argv[2] ?? 300);
const tally = new Map<string, { count: number; cases: number; example: string }>();
let bad = 0;

for (const c of fc.sample(caseOf, { numRuns: runs, seed: Number(process.argv[3] ?? 1) })) {
  const face = fonts[c.font] ?? fonts[0];

  if (!face) {
    throw new Error("No fixture fonts loaded.");
  }
  let problems: ReadonlyArray<string>;

  try {
    problems = problemsOf(
      {
        score: c.score,
        font: face,
        size: c.size,
        width: c.width,
        tuning: c.tuning,
        notes: decorOf(c.decor),
        colors: { line: "#8e8e93", ink: "#1d1d1f", muted: "#6e6e73", accent: "#e8751a" },
      },
      face,
    );
  } catch (error) {
    problems = [`throws: ${error instanceof Error ? error.message : String(error)}`];
  }
  if (problems.length > 0) {
    bad++;
  }
  const seen = new Set<string>();

  for (const p of problems) {
    const kind = p.replace(/:.*/s, "").replaceAll(/\d+(\.\d+)?/g, "N");
    const t = tally.get(kind) ?? {
      count: 0,
      cases: 0,
      example: `${p}\n    size ${c.size} width ${c.width} font ${c.font} tuning ${c.tuning.join(" ")}\n    ${textOf(c.score).slice(0, 300)}`,
    };
    t.count++;
    if (!seen.has(kind)) {
      t.cases++;
    }
    seen.add(kind);
    tally.set(kind, t);
  }
}
console.log(`${bad}/${runs} tabs have problems`);
for (const [kind, t] of [...tally].sort((a, b) => b[1].cases - a[1].cases)) {
  console.log(`\n${t.cases} tabs, ${t.count}×  ${kind}\n  e.g. ${t.example}`);
}
