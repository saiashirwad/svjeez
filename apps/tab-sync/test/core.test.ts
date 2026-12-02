import { describe, expect, test } from "bun:test";
import fc from "fast-check";
import { parse } from "@svjeez/tab";
import { accept, apply, diffOps, invert, measuresOf, textOf, transform } from "../src/core.ts";
import type { Doc, Op, ServerState } from "../src/core.ts";
import { STANDARD, doc, line } from "./helpers.ts";

const replace = (from: number, count: number, ...lines: Array<string>): Op => ({
  _tag: "ReplaceMeasures",
  from,
  count,
  lines,
});

const abc = doc([line(1), line(2), line(3), line(4)]);

const applied = (before: Doc, op: Op): Doc => {
  const result = apply(before, op);

  if (!result.ok) {
    throw new Error(result.reason);
  }

  return result.doc;
};

describe("apply", () => {
  test("edits, inserts and deletes measures", () => {
    expect(applied(abc, replace(1, 1, line(9))).measures).toEqual([
      line(1),
      line(9),
      line(3),
      line(4),
    ]);
    expect(applied(abc, replace(4, 0, line(9))).measures).toEqual([...abc.measures, line(9)]);
    expect(applied(abc, replace(1, 2)).measures).toEqual([line(1), line(4)]);
  });

  test("sets the tuning", () => {
    expect(
      applied(abc, { _tag: "SetTuning", notes: ["D", "A", "G", "D", "A", "D"] }).tuning,
    ).toEqual(["D", "A", "G", "D", "A", "D"]);
  });

  test("refuses what does not fit", () => {
    expect(apply(abc, replace(3, 2)).ok).toBe(false);
    expect(apply(abc, replace(-1, 0, line(1))).ok).toBe(false);
    expect(apply(abc, replace(0, -1)).ok).toBe(false);
    expect(apply(abc, replace(0, 0, line(1) + "\n" + line(2))).ok).toBe(false);
    expect(apply(abc, replace(0, 0, "q 5/3")).ok).toBe(false);
    expect(apply(abc, replace(0, 0, "|")).ok).toBe(false);
    expect(apply(abc, replace(0, 0, "q nonsense |")).ok).toBe(false);
    expect(apply(abc, { _tag: "SetTuning", notes: ["H", "A"] }).ok).toBe(false);
    expect(apply(abc, { _tag: "SetTuning", notes: [] }).ok).toBe(false);
  });
});

describe("transform", () => {
  test("shifts an op that is after the other", () => {
    expect(transform(replace(3, 1, line(9)), replace(0, 0, line(5), line(6)))).toEqual(
      replace(5, 1, line(9)),
    );
    expect(transform(replace(3, 1, line(9)), replace(0, 2))).toEqual(replace(1, 1, line(9)));
    expect(transform(replace(2, 1, line(9)), replace(0, 2, line(5)))).toEqual(
      replace(1, 1, line(9)),
    );
  });

  test("leaves an op that is before the other", () => {
    expect(transform(replace(0, 1, line(9)), replace(2, 1, line(5)))).toEqual(
      replace(0, 1, line(9)),
    );
    expect(transform(replace(0, 2, line(9)), replace(2, 0, line(5)))).toEqual(
      replace(0, 2, line(9)),
    );
  });

  test("two inserts at one index keep arrival order", () => {
    expect(transform(replace(1, 0, line(9)), replace(1, 0, line(5)))).toEqual(
      replace(2, 0, line(9)),
    );
  });

  test("an insert at the start of a replaced range lands before it", () => {
    expect(transform(replace(1, 0, line(9)), replace(1, 1, line(5)))).toEqual(
      replace(1, 0, line(9)),
    );
  });

  test("the later op wins an overlap", () => {
    // against replaced 1..3 with one line; op replaced 2..4: it takes the line and what it replaced.
    expect(transform(replace(2, 2, line(9)), replace(1, 2, line(5)))).toEqual(
      replace(1, 2, line(9)),
    );
    // op inside against's range replaces against's lines.
    expect(transform(replace(1, 1, line(9)), replace(0, 3, line(5), line(6)))).toEqual(
      replace(0, 2, line(9)),
    );
    // op covers against.
    expect(transform(replace(0, 4, line(9)), replace(1, 1, line(5), line(6)))).toEqual(
      replace(0, 5, line(9)),
    );
  });

  test("an insert inside a replaced range goes after the new lines", () => {
    expect(transform(replace(2, 0, line(9)), replace(1, 3, line(5)))).toEqual(
      replace(2, 0, line(9)),
    );
    expect(transform(replace(2, 0, line(9)), replace(1, 3, line(5), line(6)))).toEqual(
      replace(3, 0, line(9)),
    );
  });

  test("a delete of what is already gone is dropped", () => {
    expect(transform(replace(1, 2), replace(1, 2))).toBeUndefined();
    expect(transform(replace(1, 1), replace(0, 3))).toBeUndefined();
  });

  test("tuning is unchanged either way", () => {
    const tuning: Op = { _tag: "SetTuning", notes: ["D", "A", "D", "G", "B", "E"] };

    expect(transform(tuning, replace(0, 1))).toEqual(tuning);
    expect(transform(replace(0, 1), tuning)).toEqual(replace(0, 1));
    expect(transform(tuning, { _tag: "SetTuning", notes: ["E"] })).toEqual(tuning);
  });
});

const lineOf = fc.integer({ min: 0, max: 5 }).map((n) => line(n));
const docOf = fc.record({
  measures: fc.array(lineOf, { maxLength: 6 }),
  tuning: fc.constantFrom(STANDARD, ["D", "A", "G", "D", "A", "D"], ["G2", "D2", "A1", "E1"]),
});

describe("diffOps", () => {
  test("applied to before gives after", () => {
    fc.assert(
      fc.property(docOf, docOf, (before, after) => {
        let result: Doc = before;

        for (const op of diffOps(before, after)) {
          result = applied(result, op);
        }
        expect(result).toEqual(after);
      }),
      { seed: 7, numRuns: 300 },
    );
  });

  test("is the smallest span", () => {
    expect(diffOps(abc, abc)).toEqual([]);
    expect(diffOps(abc, doc([line(1), line(9), line(3), line(4)]))).toEqual([
      replace(1, 1, line(9)),
    ]);
    expect(diffOps(abc, doc([line(1), line(2), line(3), line(4), line(5)]))).toEqual([
      replace(4, 0, line(5)),
    ]);
    expect(diffOps(abc, doc([line(1), line(4)]))).toEqual([replace(1, 2)]);
    expect(diffOps(doc([line(1), line(1)]), doc([line(1), line(1), line(1)]))).toEqual([
      replace(2, 0, line(1)),
    ]);
  });

  test("adds the tuning when it changed", () => {
    expect(diffOps(abc, { ...abc, tuning: ["D", "A", "G", "D", "A", "D"] })).toEqual([
      { _tag: "SetTuning", notes: ["D", "A", "G", "D", "A", "D"] },
    ]);
  });
});

describe("accept", () => {
  const server: ServerState = { doc: abc, seq: 0, log: [] };

  test("transforms over what the sender had not seen, and answers a resend with the same Applied", () => {
    const first = accept(server, "a", {
      _tag: "Submit",
      id: "1",
      base: 0,
      op: replace(0, 0, line(8)),
    });
    const second = accept(first.server, "b", {
      _tag: "Submit",
      id: "2",
      base: 0,
      op: replace(2, 1, line(9)),
    });

    expect(second.reply).toEqual({
      _tag: "Applied",
      seq: 2,
      id: "2",
      client: "b",
      op: replace(3, 1, line(9)),
    });
    expect(second.server.doc.measures).toEqual([line(8), line(1), line(2), line(9), line(4)]);
    expect(second.broadcast).toBe(true);

    const again = accept(second.server, "b", {
      _tag: "Submit",
      id: "2",
      base: 0,
      op: replace(2, 1, line(9)),
    });

    expect(again.server).toBe(second.server);
    expect(again.reply).toEqual(second.reply);
    expect(again.broadcast).toBe(false);
  });

  test("rejects what does not apply", () => {
    const result = accept(server, "a", {
      _tag: "Submit",
      id: "1",
      base: 0,
      op: replace(0, 0, "nonsense"),
    });

    expect(result.reply._tag).toBe("Rejected");
    expect(result.server).toBe(server);
    expect(
      accept(server, "a", { _tag: "Submit", id: "1", base: 5, op: replace(0, 0, line(1)) }).reply
        ._tag,
    ).toBe("Rejected");
  });
});

describe("comments", () => {
  const words = fc.constantFrom("verse", "chorus", "x2 | then", "C#m riff", "");
  /** A line of the user's text: a comment, a blank line, or measures with maybe a comment after them. */
  const lineOf = fc.oneof(
    fc.record({ kind: fc.constant("comment" as const), text: words }),
    fc.record({ kind: fc.constant("blank" as const), spaces: fc.nat(2) }),
    fc.record({
      kind: fc.constant("measures" as const),
      frets: fc.array(fc.nat(20), { minLength: 1, maxLength: 3 }),
      comment: fc.option(words, { nil: undefined }),
      spaces: fc.nat(2),
    }),
  );

  test("textOf(measuresOf(text)) is the text, one measure a line, without trailing whitespace", () => {
    fc.assert(
      fc.property(fc.array(lineOf, { maxLength: 12 }), fc.nat(9), (lines, first) => {
        const all = [
          { kind: "measures" as const, frets: [first], comment: undefined, spaces: 0 },
          ...lines,
        ];
        const written = all.map((each) =>
          each.kind === "comment"
            ? `# ${each.text}`
            : each.kind === "blank"
              ? " ".repeat(each.spaces)
              : `${each.frets.map((fret) => line(fret)).join(" ")}${each.comment === undefined ? "" : ` # ${each.comment}`}${" ".repeat(each.spaces)}`,
        );
        const expected = all
          .flatMap((each) =>
            each.kind === "comment"
              ? [`# ${each.text}`]
              : each.kind === "blank"
                ? [""]
                : each.frets.map((fret, i) =>
                    i === each.frets.length - 1 && each.comment !== undefined
                      ? `${line(fret)} # ${each.comment}`
                      : line(fret),
                  ),
          )
          .map((each) => each.trimEnd())
          .join("\n")
          .trimEnd();
        const text = written.join("\n");
        const measures = measuresOf(text);

        expect(textOf(doc(measures))).toBe(expected);
        expect(measures).toHaveLength(
          all.reduce((sum, each) => sum + (each.kind === "measures" ? each.frets.length : 0), 0),
        );
        // Cutting again changes nothing, and the doc reads as the text did.
        expect(measuresOf(textOf(doc(measures)))).toEqual(measures);
        expect(parse(textOf(doc(measures)))).toEqual(parse(text));
        expect(applied(doc([]), replace(0, 0, ...measures)).measures).toEqual(measures);
      }),
      { seed: 11, numRuns: 400 },
    );
  });

  test("a comment line leads the measure after it; a trailing one joins the last", () => {
    expect(measuresOf(`# intro\n${line(1)}\n\n# verse\n${line(2)} # loud\n# end\n`)).toEqual([
      `# intro\n${line(1)}`,
      `\n# verse\n${line(2)} # loud\n# end`,
    ]);
    expect(measuresOf("q 1/1 # no bar yet")).toEqual(["q 1/1 | # no bar yet"]);
    expect(measuresOf(`${line(1)} |`)).toEqual([`${line(1)} |`]);
  });

  test("apply refuses a line that is two measures, or a comment alone", () => {
    expect(apply(abc, replace(0, 0, `${line(1)} ${line(2)}`)).ok).toBe(false);
    expect(apply(abc, replace(0, 0, "# only a comment")).ok).toBe(false);
    expect(apply(abc, replace(0, 0, `# a comment\n${line(5)}`)).ok).toBe(true);
  });

  test("a measure added after a trailing comment takes it, and the inverse gives it back", () => {
    const before = doc([line(1), `${line(2)}\n# end`]);
    const op = replace(2, 0, line(3));
    const after = applied(before, op);

    expect(after.measures).toEqual([line(1), line(2), `# end\n${line(3)}`]);
    let back = after;

    for (const inverse of invert(before, op, after)) {
      back = applied(back, inverse);
    }
    expect(back).toEqual(before);
  });
});
