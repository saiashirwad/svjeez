import { describe, expect, test } from "bun:test";
import { count, font, group, run, scene, shape, span, text, timeline, track, typed } from "svjeez";
import type { SceneElement, TextChild } from "svjeez";
import { renderFrames } from "svjeez/frames";
import { restyle } from "svjeez/page";
import { check, emitSvg, valueAt } from "svjeez/render";
import type { Model } from "svjeez/render";
import { mixVec } from "../src/model/steps";
import { fontFixture } from "../../../fixtures/fonts";

const mono = await font.load(fontFixture("JetBrainsMono"));

/** Every glyph of the mono font is this wide at size 10. */
const CHAR = 6;

const INK = "#111111" as const;
const GREEN = "#22AA44" as const;
const ACCENT = "#EE6600" as const;
const MUTED = "#888888" as const;

const made = (content: TextChild, props: Partial<Parameters<typeof text>[0]> = {}): Model.Scene =>
  scene({ size: [300, 40], duration: 4, title: "Live", still: 3.5, loop: false }, () =>
    text({ key: "t", font: mono, size: 10, fill: INK, ...props }, content),
  );

interface Glyph {
  readonly char: string;
  readonly x: number;
}

const held = <T>(a: T): T => a;

/** The glyphs drawn at `t`: those of every run inside the clips around them, with their x in scene units. */
const glyphsAt = (model: Model.Scene, t: number): Array<Glyph> => {
  const out: Array<Glyph> = [];

  const visit = (
    node: Model.SceneNode,
    [ox, oy]: Model.Vec,
    clips: ReadonlyArray<readonly [number, number, number, number]>,
  ): void => {
    const [dx, dy] = valueAt(node.at, t, mixVec);
    const [x0, y0] = [ox + dx, oy + dy];
    const own = node.clip === undefined ? undefined : valueAt(node.clip, t, held);

    const inside =
      own?.kind === "points"
        ? [
            ...clips,
            [
              Math.min(...own.points.map((p) => p[0])) + x0,
              Math.max(...own.points.map((p) => p[0])) + x0,
              Math.min(...own.points.map((p) => p[1])) + y0,
              Math.max(...own.points.map((p) => p[1])) + y0,
            ] as const,
          ]
        : clips;

    if (node.kind === "group") {
      for (const child of node.children) {
        visit(child, [x0, y0], inside);
      }

      return;
    }

    if (node.kind !== "text") {
      return;
    }

    for (const line of node.lines) {
      for (const each of line.runs) {
        let x = x0 + each.at[0];
        const y = y0 + each.at[1];

        Array.from(each.text).forEach((char, i) => {
          const advance = each.advances[i]!;

          if (
            inside.every(
              ([left, right, top, bottom]) =>
                x >= left - 1e-6 && x + advance <= right + 1e-6 && y > top && y < bottom,
            )
          ) {
            out.push({ char, x });
          }
          x += advance;
        });
      }
    }
  };

  visit(model.root, [0, 0], []);

  return out.sort((a, b) => a.x - b.x);
};

/** The text drawn at `t`, without its spaces, which draw nothing. */
const drawnAt = (model: Model.Scene, t: number): string =>
  glyphsAt(model, t)
    .map((glyph) => glyph.char)
    .join("")
    .replaceAll(" ", "");

/** Where the glyph that is the nth `char` shown at `t` starts. */
const xOf = (model: Model.Scene, t: number, char: string, nth = 0): number | undefined =>
  glyphsAt(model, t).filter((glyph) => glyph.char === char)[nth]?.x;

const clean = (model: Model.Scene) =>
  check(model).problems.filter((finding) => finding.severity !== "info");

describe("typing over styled words", () => {
  const t = timeline({ type: 2, rest: 2 });

  const command = () => made([run({ fill: GREEN }, "$ "), typed("ship deploy --prod", t.type)]);

  test("a run before a typed() is on screen at once, and the typing follows it", () => {
    const model = command();

    expect(drawnAt(model, 0)).toBe("$");
    expect(drawnAt(model, 1)).toMatch(/^\$ship/);
    expect(drawnAt(model, 1).length).toBeLessThan("$shipdeploy--prod".length);
    expect(drawnAt(model, 2.5)).toBe("$shipdeploy--prod");
    expect(xOf(model, 2.5, "s")).toBe(2 * CHAR);
  });

  test("the stage is the typing's timing, so it is done where the stage ends", () => {
    const model = command();
    const ticks = model.root.kind === "group" ? model.root.children[0]?.authored?.count?.ticks : [];

    expect(ticks?.at(-1)).toEqual({ t: 2, text: "$ ship deploy --prod" });
    expect(drawnAt(model, 1.99)).not.toBe("$shipdeploy--prod");
  });

  test("it keeps the colors of its runs and checks clean", () => {
    const model = command();
    const svg = emitSvg(model).toLowerCase();

    expect(svg).toContain(GREEN.toLowerCase());
    expect(svg).toContain(INK.toLowerCase());
    expect(clean(model)).toEqual([]);
  });

  test("typed() types over styled runs, keeping each one's style", () => {
    const model = made(typed([run({ fill: GREEN }, "$ "), "ship deploy"], t.type, { caret: true }));
    const svg = emitSvg(model).toLowerCase();

    expect(drawnAt(model, 0)).toBe("");
    expect(drawnAt(model, 2.5)).toBe("$shipdeploy");
    expect(svg).toContain(GREEN.toLowerCase());
    expect(clean(model)).toEqual([]);
  });

  test("a span works as the timing too, and the options come after it", () => {
    const model = made(typed("abc", span(1, 1.5), { by: "words" }));

    expect(drawnAt(model, 0.5)).toBe("");
    expect(drawnAt(model, 3)).toBe("abc");
  });
});

describe("what follows a typed run", () => {
  test("lays out as the typing proceeds", () => {
    const model = made([typed("abc", span(0, 3), { by: "chars" }), "!"]);

    expect(drawnAt(model, 0)).toBe("!");
    expect(xOf(model, 0, "!")).toBe(0);
    expect(drawnAt(model, 2.5)).toBe("ab!");
    expect(xOf(model, 2.5, "!")).toBe(2 * CHAR);
    expect(drawnAt(model, 3.5)).toBe("abc!");
    expect(xOf(model, 3.5, "!")).toBe(3 * CHAR);
  });

  test("two typed runs and a styled word between them", () => {
    const model = made([
      typed("ab", span(0, 1)),
      run({ fill: MUTED }, "-"),
      typed("cd", span(2, 1)),
      "!",
    ]);

    expect(drawnAt(model, 1.5)).toBe("ab-!");
    expect(xOf(model, 1.5, "-")).toBe(2 * CHAR);
    expect(drawnAt(model, 3.5)).toBe("ab-cd!");
    expect(xOf(model, 3.5, "c")).toBe(3 * CHAR);
    expect(xOf(model, 3.5, "!")).toBe(5 * CHAR);
    expect(clean(model)).toEqual([]);
  });

  test("a typed run inside a run() takes the run's style", () => {
    const model = made(["x", run({ fill: ACCENT }, typed("yz", span(0, 1)))]);

    expect(drawnAt(model, 2)).toBe("xyz");
    expect(emitSvg(model).toLowerCase()).toContain(ACCENT.toLowerCase());
  });
});

const latency = (n: number) =>
  made([
    "p99 ",
    run({ fill: ACCENT }, count(track(0).to(n, span(0.5, 1)))),
    run({ fill: MUTED }, " ms"),
  ]);

describe("counting beside styled words", () => {
  test("the styled number sits between its words, which move as it grows", () => {
    const model = latency(184);

    expect(drawnAt(model, 0)).toBe("p990ms");
    expect(xOf(model, 0, "m")).toBe(6 * CHAR);
    expect(drawnAt(model, 2)).toBe("p99184ms");
    expect(xOf(model, 2, "1")).toBe(4 * CHAR);
    expect(xOf(model, 2, "m")).toBe(8 * CHAR);
  });

  test("it keeps each part's color, emits and checks clean", () => {
    const model = latency(184);
    const svg = emitSvg(model).toLowerCase();

    for (const color of [INK, ACCENT, MUTED]) {
      expect(svg).toContain(color.toLowerCase());
    }
    expect(clean(model)).toEqual([]);
  });

  test("two counts side by side in one text", () => {
    const model = made([
      count(track(0).to(12, span(0, 1))),
      " of ",
      count(track(0).to(345, span(0, 1))),
    ]);

    expect(drawnAt(model, 2)).toBe("12of345");
    expect(xOf(model, 2, "o")).toBe(3 * CHAR);
    expect(xOf(model, 2, "3")).toBe(6 * CHAR);
    expect(clean(model)).toEqual([]);
  });

  test("a count and a typed run share one line", () => {
    const model = made([count(track(0).to(42, span(0, 1))), " ", typed("done", span(1, 1))]);

    expect(drawnAt(model, 0.5)).toMatch(/^\d+$/);
    expect(drawnAt(model, 3)).toBe("42done");
    expect(xOf(model, 3, "d")).toBe(3 * CHAR);
    expect(clean(model)).toEqual([]);
  });

  test("end align holds the right edge still as the number grows", () => {
    const model = made([count(track(0).to(1000, span(0, 1))), " ms"], { align: "end" });
    const right = (t: number) => {
      const glyphs = glyphsAt(model, t);

      return glyphs.at(-1)!.x;
    };

    expect(right(0)).toBeCloseTo(right(3), 6);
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

const paint = async (svg: string, time: number) =>
  Buffer.from((await renderFrames(svg, { times: [time], scheme: "light" })).frames[0]!.png);

describe("the reduced-motion still frame", () => {
  const scenes = {
    "styled words, then typing": () =>
      text({ font: mono, size: 10, fill: INK, at: [2, 2], anchor: "top-left" }, [
        run({ fill: GREEN }, "$ "),
        typed("ship deploy", span(0.5, 1.5)),
      ]),
    "a styled count": () =>
      text({ font: mono, size: 10, fill: INK, at: [2, 2], anchor: "top-left" }, [
        "p99 ",
        run({ fill: ACCENT }, count(track(0).to(184, span(0.5, 1)))),
        run({ fill: MUTED }, " ms"),
      ]),
    "typing over runs, then more words": () =>
      text({ font: mono, size: 10, fill: INK, at: [2, 2], anchor: "top-left" }, [
        typed([run({ fill: GREEN }, "ok "), "go"], span(0.5, 1)),
        "!",
      ]),
  } satisfies Record<string, () => SceneElement>;

  for (const [name, build] of Object.entries(scenes)) {
    test(`${name}: the still holds the settled text`, () => {
      const model = scene(
        { size: [120, 20], duration: 4, title: "Still", still: 3, loop: false },
        () =>
          group([
            shape({
              geometry: {
                kind: "points",
                points: [
                  [0, 0],
                  [120, 0],
                  [120, 20],
                  [0, 20],
                ],
                closed: true,
              },
              fill: "#FFFFFF",
            }),
            build(),
          ]),
      );
      const svg = emitSvg(model);

      expect(svg).toContain("prefers-reduced-motion:reduce");
      expect(drawnAt(model, 3)).toBe(drawnAt(model, 3.9));
      expect(drawnAt(model, 3)).not.toBe(drawnAt(model, 0));
      expect(clean(model)).toEqual([]);
    });

    test.if(browser)(`${name}: reduced motion paints the frame at the still time`, async () => {
      const model = scene(
        { size: [120, 20], duration: 4, title: "Still", still: 3, loop: false },
        () =>
          group([
            shape({
              geometry: {
                kind: "points",
                points: [
                  [0, 0],
                  [120, 0],
                  [120, 20],
                  [0, 20],
                ],
                closed: true,
              },
              fill: "#FFFFFF",
            }),
            build(),
          ]),
      );
      const svg = emitSvg(model);
      const frozen = await paint(restyle(svg, { still: true }), 0);

      expect(frozen.equals(await paint(svg, 3))).toBe(true);
      expect(frozen.equals(await paint(svg, 0))).toBe(false);
    });
  }
});
