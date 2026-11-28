import { describe, expect, test } from "bun:test";
import {
  Group,
  Run,
  Shape,
  Stack,
  Text,
  count,
  numeral,
  ease,
  font,
  morph,
  rect,
  scene,
  span,
  track,
} from "svjeez";
import type { SceneElement, TextChild, TextContent, TextProps } from "svjeez";
import { renderFrames } from "svjeez/frames";
import { restyle } from "svjeez/page";

import { describe as described, SceneError, check, isLane, svg, valueAt } from "svjeez/tools";
import type { Model } from "svjeez/tools";
import { jsxDEV } from "svjeez/jsx-dev-runtime";
import { ticksOf } from "../src/author/count";
import { blendNumber, valueAt as sampleAt } from "../src/model/sample";
import { mixVec } from "../src/model/steps";
import { ease as modelEase } from "../src/model/time";
import { fontFixture } from "../../../fixtures/fonts";

const mono = await font.load(fontFixture("JetBrainsMono"));

const made = (build: () => SceneElement, duration = 4, loop = true): Model.Scene =>
  scene({ size: [200, 60], duration, title: "Count", loop, still: 3.5 }, build);

const find = (model: Model.Scene, key: string): Model.SceneNode => {
  const visit = (node: Model.SceneNode): Model.SceneNode | undefined =>
    node.key === key
      ? node
      : node.kind === "group"
        ? node.children.map(visit).find(Boolean)
        : undefined;

  const found = visit(model.root);

  if (!found) {
    throw new Error(`no node "${key}"`);
  }

  return found;
};

const counted = (model: Model.Scene, key = "n") => {
  const node = find(model, key);

  if (node.kind !== "group" || !node.authored?.count) {
    throw new Error("expected a count");
  }

  return { node, ticks: node.authored.count.ticks };
};

const shownAt = (ticks: ReadonlyArray<{ t: number; text: string }>, t: number): string =>
  ticks.findLast((tick) => tick.t <= t)!.text;

const glyphsAt = (model: Model.Scene, key: string, t: number) => {
  const { node } = counted(model, key);
  const inner = node.children[0]!;

  if (inner.kind !== "group") {
    throw new Error("expected the clipped digits");
  }
  const clip = inner.clip;

  if (clip === undefined || isLane(clip) || clip.kind !== "points") {
    throw new Error("expected a clip");
  }
  const [top, bottom] = [clip.points[0]![1], clip.points[2]![1]];
  const glyphs: Array<{ x: number; text: string }> = [];

  const visit = (child: Model.SceneNode, [x, y]: Model.Vec): void => {
    const [dx, dy] = valueAt(child.at, t, mixVec);

    if (child.kind === "group") {
      for (const each of child.children) {
        visit(each, [x + dx, y + dy]);
      }

      return;
    }

    if (child.kind !== "text") {
      return;
    }

    for (const line of child.lines) {
      for (const run of line.runs) {
        const at = run.at[1] + y + dy;

        if (at > top && at < bottom) {
          glyphs.push({ x: run.at[0] + x + dx, text: run.text });
        }
      }
    }
  };

  for (const child of inner.children) {
    visit(child, [0, 0]);
  }

  return glyphs.sort((a, b) => a.x - b.x);
};

const drawnAt = (model: Model.Scene, key: string, t: number): string =>
  glyphsAt(model, key, t)
    .map((glyph) => glyph.text)
    .join("");

const asFormat = (value: number, options = {}) => numeral(options)(value);

const kCountTakesAnyFunctionFromNumberToTextAnd = (n: number) => `$${(n / 1000).toFixed(1)}K`;

describe("format", () => {
  test("rounds to its decimals and groups thousands", () => {
    expect(asFormat(0)).toBe("0");
    expect(asFormat(12_345.4)).toBe("12,345");
    expect(asFormat(1_234_567.891, { decimals: 2 })).toBe("1,234,567.89");
    expect(asFormat(999.96, { decimals: 1 })).toBe("1,000.0");
    expect(asFormat(12_345, { separator: "" })).toBe("12345");
    expect(asFormat(12_345, { separator: " " })).toBe("12 345");
    expect(asFormat(1234.5, { decimals: 1, point: ",", separator: "." })).toBe("1.234,5");
  });

  test("pads with zeros, signs negatives, and never shows -0", () => {
    expect(asFormat(7, { pad: 2 })).toBe("07");
    expect(asFormat(-1234)).toBe("-1,234");
    expect(asFormat(-0.2)).toBe("0");
    expect(asFormat(-0.04, { decimals: 1 })).toBe("0.0");
    expect(asFormat(-5, { pad: 3 })).toBe("-005");
  });

  test("writes a prefix before the sign and a suffix after the number", () => {
    expect(asFormat(12.837, { decimals: 2, suffix: " km" })).toBe("12.84 km");
    expect(asFormat(-3, { prefix: "$" })).toBe("$-3");
    expect(asFormat(1200, { prefix: "$", suffix: "/mo" })).toBe("$1,200/mo");
  });

  test("a format that can't be read says what it takes", () => {
    expect(() => numeral({ decimals: 1.5 })).toThrow(
      "numeral() takes decimals from 0 to 10, got 1.5.",
    );
    expect(() => numeral({ separator: "ab" })).toThrow("groups thousands with one character");
    expect(() => numeral({ point: "," })).toThrow(
      'marks its decimals with "," and groups thousands with it too',
    );
  });

  test("count takes any function from number to text, and checks its rate", () => {
    const ticks = ticksOf(
      {
        kind: "lane",
        keys: [
          { t: 0, value: 0 },
          { t: 2, value: 3000, ease: modelEase.linear },
        ],
      },
      3,
      kCountTakesAnyFunctionFromNumberToTextAnd,
      10,
      "x",
    );

    expect(ticks[0]!.text).toBe("$0.0K");
    expect(ticks.at(-1)!.text).toBe("$3.0K");

    const model = made(() => (
      <Group>
        <Shape geometry={rect(200, 60)} fill="#FFFFFF" />
        <Text key="n" font={mono} size={20} at={[10, 10]} fill="#000000">
          {count(track(0).to(45, span(0, 1), { curve: ease.linear }), {
            format: (n) => `${Math.round(n)}%`,
          })}
        </Text>
      </Group>
    ));

    expect(counted(model).ticks.at(-1)!.text).toBe("45%");
    expect(() =>
      made(() => (
        <Text key="n" font={mono} size={20} fill="#000000">
          {count(1, { rate: 0 })}
        </Text>
      )),
    ).toThrow("needs a positive rate");
  });
});

const laneTicks = (to: number): Model.Lane<number> => ({
  kind: "lane",
  keys: [
    { t: 0, value: 0 },
    { t: 0.5, value: 0 },
    { t: 2.5, value: to, ease: modelEase.out },
  ],
});

describe("ticks", () => {
  test("each tick shows the value at its time, no faster than the rate, and the last shows where it ends", () => {
    const format = numeral();
    const ticks = ticksOf(laneTicks(12_345), 3, format, 20, "x");

    expect(ticks[0]).toEqual({ t: 0, text: "0" });
    expect(ticks.at(-1)!.text).toBe("12,345");

    for (const tick of ticks) {
      expect(tick.text).toBe(format(sampleAt(laneTicks(12_345), tick.t, blendNumber)));
    }

    for (let i = 1; i < ticks.length; i++) {
      expect(ticks[i]!.t - ticks[i - 1]!.t).toBeGreaterThanOrEqual(1 / 20 - 1e-4);
      expect(ticks[i]!.text).not.toBe(ticks[i - 1]!.text);
    }
  });

  test("the end value shows the moment the track reaches it, whatever the rate", () => {
    const linear = {
      kind: "lane",
      keys: [
        { t: 0, value: 0 },
        { t: 1, value: 100, ease: modelEase.linear },
      ],
    } as const;

    const ticks = ticksOf(linear, 3, numeral(), 30, "x");
    const at = (t: number) => ticks.findLast((tick) => tick.t <= t)!.text;

    expect(at(1)).toBe("100");
    expect(ticks.at(-1)).toEqual({ t: 1, text: "100" });
  });

  test("a slow count ticks when its number changes, not on the rate's beat", () => {
    const ticks = ticksOf(
      {
        kind: "lane",
        keys: [
          { t: 0, value: 0 },
          { t: 2, value: 4, ease: modelEase.linear },
        ],
      },
      3,
      numeral(),
      30,
      "x",
    );

    expect(ticks.map((tick) => [tick.t, tick.text])).toEqual([
      [0, "0"],
      [0.25, "1"],
      [0.75, "2"],
      [1.25, "3"],
      [1.75, "4"],
    ]);
  });
});

const scoreboardACountingText = (to = 12_345, props = {}) =>
  made(() => (
    <Group>
      <Shape geometry={rect(200, 60)} fill="#FFFFFF" />
      <Text key="n" font={mono} size={20} at={[10, 10]} fill="#000000" {...props}>
        {count(track(0).to(to, span(0.5, 2), { curve: ease.out }).rewind(0.4))}
      </Text>
    </Group>
  ));

const paidWordsAroundTheCountGoWithItAndAlign = (align: "start" | "end") =>
  made(() => (
    <Text key="n" font={mono} size={20} fill="#000000" align={align}>
      ${count(track(5).to(1500, span(0, 1), { curve: ease.linear }))} paid
    </Text>
  ));

const stateTheSameCountInEveryStateOfAMorph = (x: number, to: number) => (
  <Text key="n" font={mono} size={20} at={[x, 10]} fill="#000000">
    {count(track(0).to(to, span(0, 1)))}
  </Text>
);

describe("a counting Text", () => {
  test("draws, at every time, the number its track holds then", () => {
    const model = scoreboardACountingText();
    const { ticks } = counted(model);

    for (const t of [0, 0.6, 0.9, 1.3, 2, 2.6, 3.7, 3.99]) {
      expect(drawnAt(model, "n", t)).toBe(shownAt(ticks, t));
    }
    expect(shownAt(ticks, 3)).toBe("12,345");
  });

  test("its box is as wide as the widest number, so layout never moves for it", () => {
    const { node } = counted(scoreboardACountingText());

    expect(node.box.width).toBeCloseTo(mono.measure("12,345", 20), 3);
  });

  test("words around the count go with it, and align says which edge holds still", () => {
    const edges = (align: "start" | "end") =>
      [0, 1.5].map((t) => {
        const glyphs = glyphsAt(paidWordsAroundTheCountGoWithItAndAlign(align), "n", t);

        return [glyphs[0]!.x, glyphs.at(-1)!.x];
      });

    expect(
      [0, 1.5].map((t) => drawnAt(paidWordsAroundTheCountGoWithItAndAlign("start"), "n", t)),
    ).toEqual(["$5 paid", "$1,500 paid"]);
    expect(counted(paidWordsAroundTheCountGoWithItAndAlign("start")).ticks.at(-1)!.text).toBe(
      "$1,500 paid",
    );

    const [start, end] = [edges("start"), edges("end")];

    expect(start[0]![0]).toBeCloseTo(start[1]![0]!, 6);
    expect(start[0]![1]).toBeLessThan(start[1]![1]!);
    expect(end[0]![1]).toBeCloseTo(end[1]![1]!, 6);
    expect(end[0]![0]).toBeGreaterThan(end[1]![0]!);
  });

  test("a count that never changes is plain text", () => {
    const node = find(
      made(() => (
        <Text key="n" font={mono} size={20} fill="#000000">
          {count(1234.5, { format: numeral({ decimals: 1 }) })}%
        </Text>
      )),
      "n",
    );

    expect(node.kind).toBe("text");
    expect(node.kind === "text" && node.lines[0]!.runs[0]!.text).toBe("1,234.5%");
  });

  test("each digit column is one element whose glyphs sit in a list, moved by one stepped lane", () => {
    const out = svg.emit(scoreboardACountingText()).replaceAll(/@font-face\{[^}]*\}/g, "");

    expect(out.match(/<text /g)).toHaveLength(6);
    expect(out).toMatch(/<text [^>]*x="[\d. ]+" y="[\d. ]+"[^>]*>0123456789<\/text>/);
    expect(out).not.toContain("<tspan");
    expect(out).toContain("animation-timing-function:steps(1)");
  });

  test("only the characters it shows are embedded", () => {
    const out = svg.emit(
      made(() => (
        <Text key="n" font={mono} size={20} fill="#000000">
          {count(track(0).to(30, span(0, 1), { curve: ease.linear }))}
        </Text>
      )),
    );

    const face = font(Buffer.from(out.match(/base64,([^)]+)\)/)![1]!, "base64"));

    expect(Array.from("0123456789").every((char) => face.has(char))).toBe(true);
    expect(face.has(",")).toBe(false);
  });

  test("describe and check read it as text that counts", () => {
    const model = scoreboardACountingText();
    const said = described(model, [1.3]);

    expect(said.text).toContain(`n text`);
    expect(said.text).toContain(JSON.stringify(shownAt(counted(model).ticks, 1.3)));
    expect(said.text).toMatch(/n: shown throughout; count /);

    const once = made(() => (
      <Text key="n" font={mono} size={20} at={[10, 10]} fill="#000000">
        {count(track(0).to(50, span(0, 1)))}
      </Text>
    ));

    const seams = check(once).problems.filter((finding) => finding.code === "loop-seam");

    expect(seams.map((finding) => finding.message)).toEqual([
      '<Text> "n" shows "50" at the end and jumps to "0" when the loop starts again at 0s.',
    ]);
    expect(check(model).problems.filter((finding) => finding.severity !== "info")).toEqual([]);
  });

  test("the same count in every state of a morph moves with it; a different one is an error", () => {
    const moved = made(() =>
      morph(
        stateTheSameCountInEveryStateOfAMorph(0, 50),
        stateTheSameCountInEveryStateOfAMorph(80, 50),
        span(2, 1),
      ),
    );

    expect(counted(moved).ticks.at(-1)!.text).toBe("50");

    expect(() =>
      made(() =>
        morph(
          stateTheSameCountInEveryStateOfAMorph(0, 50),
          stateTheSameCountInEveryStateOfAMorph(80, 60),
          span(2, 1),
        ),
      ),
    ).toThrow(
      'morph() can\'t blend <Text> "n": it counts, and what it counts differs between states.',
    );
  });

  test("keeps its single-line height and anchor when a sibling morph lifts a parent Stack", () => {
    const value = track(0).to(100, span(0.2, 1));

    const model = made(() => (
      <Stack key="row" direction="row" gap={12}>
        <Stack key="card" height={60} padding={8}>
          <Group key="stage">
            <Shape geometry={rect(100, 44)} fill="#FFFFFF" />
            <Text key="n" font={mono} size={14} at={[50, 22]} anchor="center" fill="#000000">
              {count(value)}%
            </Text>
          </Group>
        </Stack>
        {morph(
          <Shape key="box" geometry={rect(20, 20)} fill="#000000" />,
          <Shape key="box" geometry={rect(20, 40)} fill="#000000" />,
          span(0.2, 1),
        )}
      </Stack>
    ));

    const { node } = counted(model, "row/card/stage/n");

    expect(node.box.height).toBeLessThan(25);
    expect(isLane(node.at) ? valueAt(node.at, 0, mixVec) : node.at).toEqual([
      expect.closeTo(50 - node.box.width / 2, 1),
      expect.closeTo(22 - node.box.height / 2, 1),
    ]);
  });
});

const thrownMisuse = (build: () => SceneElement): SceneError => {
  try {
    made(build);
  } catch (error) {
    if (error instanceof SceneError) {
      return error;
    }
    throw error;
  }

  throw new Error("nothing was thrown");
};

describe("misuse", () => {
  const at = { fileName: "scene.tsx", lineNumber: 9, columnNumber: 5 };
  // oxlint-disable-next-line unicorn/prefer-structured-clone -- Deliberately strip the branded value through JSON to test runtime validation.
  const untyped: TextChild = JSON.parse(JSON.stringify(count(1)));

  const text = (children: TextContent, props: Partial<TextProps> = {}) =>
    jsxDEV(
      Text,
      { key: "n", font: mono, size: 20, fill: "#000000", ...props, children },
      undefined,
      false,
      at,
    );

  test.each([
    [[count(1), count(2)], {}, '<Text> "n" holds 2 count()s, and a <Text> counts one number.'],
    [
      [
        "a",
        jsxDEV(Run, { children: "b" }, undefined, false, at),
        count(track(0).to(5, span(0, 1))),
      ],
      {},
      '<Text> "n" counts, so it holds strings around its count() and no <Run>s.',
    ],
    [
      jsxDEV(Run, { children: untyped }, undefined, false, at),
      {},
      '<Text> "n" holds a count() inside a <Run>, and a count goes straight in its <Text>.',
    ],
    [
      ["a\nb", count(1)],
      {},
      '<Text> "n" counts, and a counting <Text> draws one line, but its words hold a line break.',
    ],
    [
      count(1),
      { width: 40 },
      '<Text> "n" counts, and a count doesn\'t wrap, so it takes no width.',
    ],
    [count(1), { fill: undefined }, '<Text> "n" counts with no fill, so it paints nothing.'],
    [
      count(track(0).to(Number.NaN, span(0, 1))),
      {},
      'count() in <Text> "n" reads NaN at 0.033s, which isn\'t a number it can show.',
    ],
  ])("%#: says what is wrong and where", (children, props, problem) => {
    const error = thrownMisuse(() => text(children, props));

    expect(error.problem).toBe(problem);
    expect(error.source).toEqual({ file: "scene.tsx", line: 9, column: 5 });
  });

  test("a glyph the font lacks is named", () => {
    const error = thrownMisuse(() => text(["\u2603", count(track(0).to(5, span(0, 1)))]));

    expect(error.problem).toContain("which has no glyph for");
  });
});

const browser = await (async () => {
  try {
    const { chromium } = await import("playwright-core");
    await (await chromium.launch()).close();

    return true;
  } catch {
    return false;
  }
})();

const paintInTheBrowser = async (out: string, time: number) =>
  Buffer.from((await renderFrames(out, { times: [time], scheme: "light" })).frames[0]!.png);

describe.if(browser)("in the browser", () => {
  const counting = made(() => (
    <Group>
      <Shape geometry={rect(200, 60)} fill="#FFFFFF" />
      <Text key="n" font={mono} size={20} at={[10, 10]} fill="#000000">
        {count(track(0).to(12_345, span(0.5, 2), { curve: ease.out }).rewind(0.4))}
      </Text>
    </Group>
  ));

  const fixed = (words: string) =>
    svg.emit(
      made(() => (
        <Group>
          <Shape geometry={rect(200, 60)} fill="#FFFFFF" />
          <Text key="n" font={mono} size={20} at={[10, 10]} fill="#000000">
            {words}
          </Text>
        </Group>
      )),
    );

  test("each frame draws exactly the digits of its time, and the still those of the still's time", async () => {
    const out = svg.emit(counting);
    const { ticks } = counted(counting);

    for (const t of [0.6, 1, 1.7, 3.8]) {
      const want = await paintInTheBrowser(fixed(shownAt(ticks, t)), 0);

      expect((await paintInTheBrowser(out, t)).equals(want)).toBe(true);
    }

    expect(
      (await paintInTheBrowser(restyle(out, { still: true }), 0)).equals(
        await paintInTheBrowser(fixed(shownAt(ticks, 3.5)), 0),
      ),
    ).toBe(true);
  });
});
