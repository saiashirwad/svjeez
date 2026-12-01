import { describe, expect, test } from "bun:test";
import { format, parse } from "@svjeez/tab";
import { changedMeasures, measureRange } from "./measures.ts";
import { answerSnippet, runSnippet, SnippetError } from "./snippet.ts";

const TEXT = "q 0/6 2/6 | 3/5 5/5 |";
const input = { score: parse(TEXT), tuning: ["E", "B", "G", "D", "A", "E"], range: null };

describe("runSnippet", () => {
  test("a returned score is the new score", async () => {
    const { score: result } = await runSnippet(
      `return { measures: score.measures.map((m) => ({ beats: m.beats.map((b) => ({ ...b, notes: b.notes.map((n) => ({ ...n, fret: n.fret + 2 })) })) })) };`,
      input,
    );
    expect(result && format(result)).toBe("q 2/6 4/6 |\nq 5/5 7/5 |");
  });

  test("console output is collected, and tab, tuning and open are in scope", async () => {
    const { value, logs } = await runSnippet(
      "console.log('hi', 1); console.log({ a: 1 }); return [tab.format(score), tuning.length, open[0]];",
      input,
    );
    expect(logs).toEqual(["hi 1", '{"a":1}']);
    expect(value).toEqual(["q 0/6 2/6 |\nq 3/5 5/5 |", 6, 64]);
  });

  test("an error names the snippet's line", async () => {
    const error = await runSnippet("console.log('before');\nthrow new Error('boom');", input).then(
      () => undefined,
      (error_: unknown) => error_,
    );
    if (!(error instanceof SnippetError)) {
      throw new Error("expected a SnippetError");
    }
    expect(error.message).toContain("Error: boom");
    expect(error.message).toContain("at snippet line 2");
    expect(error.logs).toEqual(["before"]);
  });
});

describe("answerSnippet", () => {
  const text = "3{ e 0/2 2/2 0/2 } q 2/3 |";

  test("a score comes back as text, with its tuplets intact", async () => {
    const answer = await answerSnippet("return score", { text, tuning: input.tuning, range: null });
    expect(answer.text).toBe(format(parse(text)));
  });

  test("anything else comes back as a value", async () => {
    const answer = await answerSnippet("return range", {
      text,
      tuning: input.tuning,
      range: { from: 1, to: 2 },
    });
    expect(answer.value).toEqual({ from: 1, to: 2 });
  });
});

describe("measures", () => {
  test("measureRange counts beats across the score", () => {
    const score = parse("q 0/6 2/6 3/6 | q 5/5 | q 7/5 8/5 |");
    expect(measureRange(score, 1, 1)).toEqual({ from: 0, to: 2 });
    expect(measureRange(score, 2, 3)).toEqual({ from: 3, to: 5 });
  });

  test("changedMeasures joins neighbours", () => {
    expect(changedMeasures(["a", "b", "c", "d", "e"], ["a", "B", "C", "d", "E"])).toEqual({
      count: 3,
      text: "2-3, 5",
    });
  });
});
