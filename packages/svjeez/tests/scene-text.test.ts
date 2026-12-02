import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import {
  circle,
  ease,
  font,
  group,
  line,
  morph,
  rect,
  run,
  scene,
  shape,
  span,
  text,
  track,
} from "svjeez";
import type { SceneElement, TextProps, TextStrokeProps } from "svjeez";

import { boxesOf, emitSvg, isLane } from "svjeez/render";
import type { Model } from "svjeez/render";
import { fontFixture } from "../../../fixtures/fonts";

const regular = await font.load(fontFixture("SpaceMono-Regular"));
const bold = await font.load(fontFixture("SpaceMono-Bold"));
const space = font.family(regular, bold);
const sans = await font.load(fontFixture("ABeeZee-Regular"));
const sansItalic = await font.load(fontFixture("ABeeZee-Italic"));
const abeezee = font.family(sans, sansItalic);

const made = (build: () => SceneElement, duration = 4): Model.Scene =>
  scene({ size: [200, 100], duration, title: "Test" }, build);

const textOf = (model: Model.Scene, key = "t"): Model.TextNode => {
  const visit = (node: Model.SceneNode): Model.SceneNode | undefined =>
    node.key === key
      ? node
      : node.kind === "group"
        ? node.children.map(visit).find(Boolean)
        : undefined;

  const found = visit(model.root);

  if (found?.kind !== "text") {
    throw new Error(`no text "${key}"`);
  }

  return found;
};

const runs = (node: Model.TextNode) =>
  node.lines.map((line) => line.runs.map((run) => [run.text, run.face.weight, run.face.italic]));

const emit = (model: Model.Scene): string => emitSvg(model).replaceAll(/@font-face\{[^}]*\}/g, "");

const embeds = (out: string) =>
  new Map(
    [
      ...out.matchAll(
        /url\(data:font\/ttf;base64,([^)]+)\)[^}]*font-weight:(\d+);font-style:(\w+)/g,
      ),
    ].map((m) => [`${m[2]} ${m[3]}`, font(Buffer.from(m[1]!, "base64"))]),
  );

describe("faces", () => {
  test("weight and italic pick a face of the family; 400 and upright unless asked", () => {
    const model = made(() =>
      group([
        text({ key: "t", font: space, size: 10, fill: "#000000" }, "a"),
        text({ key: "b", font: space, weight: 700, size: 10, fill: "#000000" }, "b"),
        text({ key: "i", font: abeezee, italic: true, size: 10, fill: "#000000" }, "c"),
      ]),
    );

    expect(runs(textOf(model))).toEqual([[["a", 400, false]]]);
    expect(runs(textOf(model, "b"))).toEqual([[["b", 700, false]]]);
    expect(runs(textOf(model, "i"))).toEqual([[["c", 400, true]]]);
    expect(Object.keys(model.fonts)).toEqual(["Space Mono", "ABeeZee"]);
    expect(model.fonts["ABeeZee"]!.faces).toEqual([sansItalic]);
  });

  test("a single face is its own weight and style unless asked for another", () => {
    expect(
      runs(textOf(made(() => text({ key: "t", font: bold, size: 10, fill: "#000000" }, "x")))),
    ).toEqual([[["x", 700, false]]]);
    expect(
      runs(
        textOf(
          made(() => text({ key: "t", font: bold, weight: 700, size: 10, fill: "#000000" }, "x")),
        ),
      ),
    ).toEqual([[["x", 700, false]]]);
  });

  test("a face the font doesn't have is an error that says what it has", () => {
    expect(() =>
      made(() => text({ key: "t", font: space, weight: 600, size: 10, fill: "#000000" }, "x")),
    ).toThrow(
      `text() "t" asks for Space Mono 600, which its family doesn't have: it has 400, 700.`,
    );

    expect(() =>
      made(() => text({ key: "t", font: space, italic: true, size: 10, fill: "#000000" }, "x")),
    ).toThrow("asks for Space Mono 400 italic, which its family doesn't have");

    expect(() =>
      made(() =>
        text({ key: "t", font: regular, size: 10, fill: "#000000" }, [
          "a ",
          run({ weight: 700 }, "b"),
        ]),
      ),
    ).toThrow(`text() "t" asks for Space Mono 700, but its font is the one face Space Mono 400.`);

    expect(() =>
      made(() => text({ key: "t", font: regular, italic: true, size: 10, fill: "#000000" }, "x")),
    ).toThrow("asks for Space Mono 400 italic, but its font is the one face Space Mono 400");

    expect(() =>
      made(() => text({ key: "t", font: regular, weight: 700, size: 10, fill: "#000000" }, "x")),
    ).toThrow(
      'Only Space Mono 400 is loaded. To use Space Mono 700, load it as well: font={await google.family("Space Mono", [{ weight: 400 }, { weight: 700 }])}',
    );

    expect(() =>
      made(() => text({ key: "t", font: space, weight: 600, size: 10, fill: "#000000" }, "x")),
    ).toThrow('google.family("Space Mono", [{ weight: 600 }, …])');
  });

  test("two different files can't be one family's same face", () => {
    const other = font.family(font.family(sans).faces[0]!, bold);

    expect(() =>
      made(() =>
        group([
          text({ font: space, size: 10, fill: "#000000" }, "a"),
          text(
            {
              font: font(readFileSync(fontFixture("JetBrainsMono")), {
                family: "Space Mono",
              }),
              size: 10,
              fill: "#000000",
            },
            "b",
          ),
        ]),
      ),
    ).toThrow("Two different fonts are both Space Mono 400.");
    expect(other.faces).toHaveLength(2);
  });
});

describe("runs", () => {
  test("each run is measured with its own face and starts where the one before ends", () => {
    const node = textOf(
      made(() =>
        text({ key: "t", font: space, size: 10, fill: "#000000" }, [
          "Total ",
          run({ weight: 700 }, "42"),
          " items",
        ]),
      ),
    );

    expect(runs(node)).toEqual([
      [
        ["Total ", 400, false],
        ["42", 700, false],
        [" items", 400, false],
      ],
    ]);
    const [a, b, c] = node.lines[0]!.runs;

    expect(b!.at[0]).toBeCloseTo(regular.measure("Total ", 10));
    expect(c!.at[0]).toBeCloseTo(regular.measure("Total ", 10) + bold.measure("42", 10));
    expect(b!.advances.reduce((x, y) => x + y)).toBeCloseTo(bold.measure("42", 10));
    expect(a!.outline!.length).toBeGreaterThan(0);
    expect(node.box.width).toBeCloseTo(
      regular.measure("Total ", 10) + bold.measure("42", 10) + regular.measure(" items", 10),
    );
  });

  test("spans nest, numbers are text, and a span that changes nothing joins the run around it", () => {
    const node = textOf(
      made(() =>
        text({ key: "t", font: space, size: 10, fill: "#000000" }, [
          "a",
          run({ fill: "#000000" }, "b"),
          3,
          run({ weight: 700 }, ["c", run({ fill: "#ff0000" }, "d")]),
          String(3).length > 1 && run("never"),
        ]),
      ),
    );

    expect(node.lines[0]!.runs.map((r) => [r.text, r.face.weight, r.fill])).toEqual([
      ["ab3", 400, [0, 0, 0, 1]],
      ["c", 700, [0, 0, 0, 1]],
      ["d", 700, [1, 0, 0, 1]],
    ]);
  });

  test("spaces draw nothing, so they join the run beside them in the same face", () => {
    const node = textOf(
      made(() =>
        text({ key: "t", font: space, size: 10, fill: "#000000" }, [
          run({ fill: "#ff0000" }, "x"),
          " ",
          run({ fill: "#ff0000" }, "y"),
          " ",
          run({ fill: "#00ff00" }, "z"),
        ]),
      ),
    );

    expect(node.lines[0]!.runs.map((r) => r.text)).toEqual(["x y ", "z"]);
  });

  test("lines wrap at spaces across runs, a run can span a break, and a word that changes color wraps whole", () => {
    const node = textOf(
      made(() =>
        text({ key: "t", font: space, size: 10, width: 50, fill: "#000000" }, [
          "aa ",
          run({ weight: 700 }, "bb cc dd"),
          " e",
          run({ fill: "#ff0000" }, "ff"),
          " gg",
        ]),
      ),
    );

    expect(runs(node).map((l) => l.map(([t]) => t))).toEqual([
      ["aa ", "bb cc"],
      ["dd", " e", "ff"],
      ["gg"],
    ]);
    expect(
      node.lines.every(
        (l) => l.runs.reduce((w, r) => w + r.advances.reduce((a, b) => a + b, 0), 0) <= 50,
      ),
    ).toBe(true);
    expect(node.lines[1]!.runs[0]!.at).toEqual([0, node.lines[1]!.at[1]]);
  });

  test("line breaks inside a span start a new line in the span's face", () => {
    const node = textOf(
      made(() =>
        text({ key: "t", font: space, size: 10, lineHeight: 2, fill: "#000000" }, [
          "a ",
          run({ weight: 700 }, "b\nc"),
          " d",
        ]),
      ),
    );

    expect(runs(node)).toEqual([
      [
        ["a ", 400, false],
        ["b", 700, false],
      ],
      [
        ["c", 700, false],
        [" d", 400, false],
      ],
    ]);
    expect(node.lines[1]!.at[1] - node.lines[0]!.at[1]).toBeCloseTo(20);
  });

  test("a span's fill and opacity animate on the scene's clock", () => {
    const node = textOf(
      made(() =>
        text({ key: "t", font: space, size: 10, fill: "#000000" }, [
          "a ",
          run(
            {
              fill: track<`#${string}`>("#000000").to("#ff0000", span(1, 1)),
              opacity: track(0).to(1, span(0, 1)),
            },
            "b",
          ),
        ]),
      ),
    );

    const [, b] = node.lines[0]!.runs;

    expect(isLane(b!.fill) && [b!.fill.keys[0].value, b!.fill.keys.at(-1)!.value]).toEqual([
      [0, 0, 0, 1],
      [1, 0, 0, 1],
    ]);
    expect(
      isLane(b!.opacity!) && [b!.opacity.keys[0].value, b!.opacity.keys.at(-1)!.value],
    ).toEqual([0, 1]);
  });

  test("the box runs from the tallest ascent of any face to the deepest descent, and at places its top", () => {
    const node = textOf(
      made(() =>
        text({ key: "t", font: space, size: 10, fill: "#000000" }, [
          "a ",
          run({ font: abeezee }, "b"),
        ]),
      ),
    );

    const top = Math.max(regular.metrics.ascent, sans.metrics.ascent);
    const bottom = Math.max(regular.metrics.descent, sans.metrics.descent);

    expect(node.box.y).toBe(0);
    expect(node.lines[0]!.at[1]).toBeCloseTo(top * 10);
    expect(node.box.height).toBeCloseTo((top + bottom) * 10);
    expect(
      boxesOf(
        made(() =>
          text(
            { key: "t", font: space, size: 10, fill: "#000000", at: [5, 50], anchor: "top-left" },
            ["a ", run({ font: abeezee }, "b")],
          ),
        ),
      ).t!.y,
    ).toBeCloseTo(50);
    expect(
      boxesOf(
        made(() =>
          text(
            {
              key: "t",
              font: space,
              size: 10,
              fill: "#000000",
              at: [5, 50],
              anchor: "baseline-left",
            },
            ["a ", run({ font: abeezee }, "b")],
          ),
        ),
      ).t!.y,
    ).toBeCloseTo(50 - top * 10);
  });

  test("a text() holds strings and run()s, and a run() draws only inside a text()", () => {
    expect(() => made(() => run({ weight: 700 }, "x"))).toThrow(
      "holds a run(), which draws only inside a text()",
    );
    expect(() =>
      made(() => text({ key: "t", font: space, size: 10, fill: "#000000" }, ["a ", group()])),
    ).toThrow(`text() "t" holds a group(). A text() holds strings and run()s`);
  });

  test("a font svjeez can't outline draws as text", async () => {
    const bytes = new Uint8Array(await Bun.file(fontFixture("SpaceMono-Regular")).arrayBuffer());

    bytes.set([0x4f, 0x54, 0x54, 0x4f], 0);
    const otf = font(bytes);

    expect([otf.format, otf.outlines, regular.outlines]).toEqual(["otf", false, true]);

    const model = made(() => text({ key: "t", font: otf, size: 10, fill: "#000000" }, "Hi"));

    expect(textOf(model).lines[0]!.runs[0]!.outline).toBeUndefined();
    expect(emit(model)).toContain(">Hi<");
  });
});

describe("SVG", () => {
  test("one text, a tspan per run where layout put it, stating only what differs", () => {
    const out = emit(
      made(() =>
        text({ font: space, size: 10, at: [10, 20], anchor: "baseline-left", fill: "#000000" }, [
          "Total ",
          run({ weight: 700, fill: "#ff0000" }, "42"),
          " items",
        ]),
      ),
    );

    const el = out.match(/<text[^>]*>.*<\/text>/)![0];

    expect(el).toContain('<text font-family="\'Space Mono\'" font-size="10" fill="#000000">');
    expect(el).toContain('<tspan x="10" y="20">Total </tspan>');
    expect(el).toMatch(/<tspan x="[\d.]+" font-weight="700" fill="#FF0000">42<\/tspan>/);
    expect(el).toMatch(/<tspan x="[\d.]+"> items<\/tspan>/);
    expect(el.match(/font-family/g)).toHaveLength(1);
    expect(out).toContain('aria-labelledby="t" font-weight="400">');
  });

  test("each face's subset holds the characters drawn in it and no others", () => {
    const cut = embeds(
      emitSvg(
        made(() =>
          group([
            text({ font: space, size: 10, fill: "#000000" }, ["abc ", run({ weight: 700 }, "XYZ")]),
            text({ font: space, weight: 700, size: 10, fill: "#000000" }, "Q"),
          ]),
        ),
      ),
    );

    expect(["a", "b", "c"].every((char) => cut.get("400 normal")!.has(char))).toBe(true);
    expect(["X", "Q"].some((char) => cut.get("400 normal")!.has(char))).toBe(false);
    expect(["X", "Y", "Z", "Q"].every((char) => cut.get("700 normal")!.has(char))).toBe(true);
    expect(cut.get("700 normal")!.has("a")).toBe(false);
  });

  test("a family no text draws in embeds nothing, and only the faces drawn in embed", () => {
    const out = emitSvg(
      made(() => text({ font: space, weight: 700, size: 10, fill: "#000000" }, "b")),
    );

    expect([...embeds(out).keys()]).toEqual(["700 normal"]);
  });

  test("a family most texts share is stated once, on the root, and so is the regular weight", () => {
    const out = emit(
      made(() =>
        group([
          text({ font: space, size: 10, fill: "#000000" }, "a"),
          text({ font: space, weight: 700, size: 10, fill: "#000000" }, "b"),
          text({ font: abeezee, size: 10, fill: "#000000" }, "c"),
        ]),
      ),
    );

    expect(out).toContain('aria-labelledby="t" font-family="\'Space Mono\'" font-weight="400">');
    expect(out.match(/font-family="'Space Mono'/g)).toHaveLength(1);
    expect(out).toContain('font-weight="700" font-size="10"');
    expect(out).toContain('y="9.2" font-family="\'ABeeZee\'" font-size="10"');
  });

  test("a run's animated fill and opacity land on its tspan", () => {
    const out = emit(
      made(() =>
        text({ font: space, size: 10, fill: "#000000" }, [
          "a ",
          run({ fill: track<`#${string}`>("#000000").to("#ff0000", span(1, 1)) }, "b"),
          " ",
          run({ opacity: track(0).to(1, span(0, 1)) }, "c"),
        ]),
      ),
    );

    expect(out).toMatch(/<tspan x="[\d.]+" fill="#000000" class="a m\d+">b <\/tspan>/);
    expect(out).toMatch(/<tspan x="[\d.]+" fill-opacity="0" class="a m\d+">c<\/tspan>/);
    expect(out).toMatch(/@keyframes k\d+\{.*\{fill:#FF0000\}/);
    expect(out).toMatch(/@keyframes k\d+\{.*\{fill-opacity:1\}/);
  });
});

const labelMorph = (color: `#${string}`, words = "b") =>
  text({ key: "t", font: space, size: 10, fill: "#000000" }, ["a ", run({ fill: color }, words)]);

describe("morph", () => {
  test("a run that changes color between states recolors", () => {
    const node = textOf(
      made(() => morph(labelMorph("#0000ff"), labelMorph("#ff0000"), span(0, 1))),
    );
    const [a, b] = node.lines[0]!.runs;

    expect(a!.fill).toEqual([0, 0, 0, 1]);
    expect(isLane(b!.fill) && [b!.fill.keys[0].value, b!.fill.keys.at(-1)!.value]).toEqual([
      [0, 0, 1, 1],
      [1, 0, 0, 1],
    ]);
  });

  test("runs whose words or faces change crossfade", () => {
    const model = made(() => morph(labelMorph("#0000ff"), labelMorph("#0000ff", "c"), span(0, 1)));
    const node = model.root.children[0]!;

    expect(node.kind === "group" && node.children.map((child) => child.kind)).toEqual([
      "text",
      "text",
    ]);
  });
});

const strokedTextStrokes = (stroke: Partial<TextStrokeProps>, props: { scale?: number } = {}) =>
  text(
    {
      key: "t",
      font: space,
      size: 20,
      fill: "#000000",
      at: [50, 50],
      anchor: "top-left",
      stroke: { paint: "#ff0000", ...stroke },
      ...props,
    },
    "Hi",
  );

describe("text strokes", () => {
  test("a track can change a text's stroke, and nothing is drawn under the fill unless asked", () => {
    const model = made(() => {
      const color = track<`#${string}`>("#ffffff").to("#ff0000", span(1, 1));
      const width = track(2).to(3, span(1, 1));

      return strokedTextStrokes({ paint: color, width });
    });

    const node = textOf(model);

    expect(isLane(node.stroke!.color)).toBe(true);
    expect(isLane(node.stroke!.width)).toBe(true);
    expect(node.stroke).toMatchObject({ join: "sharp", under: false });

    const out = emit(model);

    expect(out).not.toContain("paint-order");
    expect(out).not.toContain("stroke-linejoin");
  });

  test("under draws the stroke below the fill, on text and shapes alike", () => {
    const drawnText = emit(made(() => strokedTextStrokes({ under: true })));

    const drawnShape = emit(
      made(() => shape({ geometry: rect(10, 10), stroke: { paint: "#ff0000", under: true } })),
    );

    expect(drawnText).toContain('paint-order="stroke"');
    expect(drawnShape).toContain('paint-order="stroke"');
  });

  test("under is the same in every state of a morph", () => {
    expect(() =>
      made(() =>
        morph(
          strokedTextStrokes({ under: true }),
          strokedTextStrokes({ under: false }),
          span(1, 1),
        ),
      ),
    ).toThrow("cap, join, dash, fixedWidth or under differs");
  });

  test("a fixedWidth stroke on scaled text keeps its width", () => {
    const out = emit(made(() => strokedTextStrokes({ fixedWidth: true }, { scale: 2 })));

    expect(out).toContain('vector-effect="non-scaling-stroke"');
  });

  test("the stroke is part of the text's box", () => {
    const bare = boxesOf(
      made(() => strokedTextStrokes({ width: 0 })),
      0,
    )["t"]!;

    const box = boxesOf(
      made(() => strokedTextStrokes({ width: 4 })),
      0,
    )["t"]!;

    expect(box.width).toBeCloseTo(bare.width + 4, 6);
    expect(box.height).toBeCloseTo(bare.height + 4, 6);
  });
});

const alongTextAlongAnOutline = (extra: Partial<TextProps> = {}, words = "Hi") =>
  made(() =>
    text(
      {
        key: "t",
        font: space,
        size: 10,
        fill: "#000000",
        along: line([0, 50], [180, 50]),
        ...extra,
      },
      words,
    ),
  );

describe("text along an outline", () => {
  test("lowers to glyph positions along the path and a box around them", () => {
    const node = textOf(alongTextAlongAnOutline());

    expect(node.along?.align).toBe("start");
    expect(node.lines[0]!.runs[0]!.at).toEqual([0, 50]);
    expect(node.box.x).toBeCloseTo(0, 3);
    expect(node.box.width).toBeCloseTo(12.24, 3);
    expect(node.box.height).toBeGreaterThan(10);
  });

  test("start and align place the text relative to a fraction of the path", () => {
    const node = textOf(alongTextAlongAnOutline({ start: 0.5, align: "center" }));

    expect(node.lines[0]!.runs[0]!.at[0]).toBeCloseTo(83.88, 3);
  });

  test("emits a textPath on a path in defs, with startOffset and text-anchor", () => {
    const out = emit(alongTextAlongAnOutline({ start: 0.5, align: "center" }));

    expect(out).toMatch(/<defs>\s*<path d="M0 50L180 50" id="\w+"\/>\s*<\/defs>/);
    expect(out).toMatch(/<text[^>]*text-anchor="middle"/);
    expect(out).toMatch(/<textPath href="#\w+" startOffset="90">Hi<\/textPath>/);
  });

  test("puts the start of the path at at, which a textPath reads untransformed", () => {
    const out = emit(alongTextAlongAnOutline({ at: [30, 20] }));

    expect(out).toMatch(/<defs>\s*<path d="M30 20L210 20" id="\w+"\/>\s*<\/defs>/);
  });

  test("a start track animates startOffset", () => {
    const out = emit(
      alongTextAlongAnOutline({ start: track(0).to(1, span(0, 1), { curve: ease.linear }) }),
    );

    expect(out).toContain('attributeName="startOffset"');
    expect(out).toContain('values="0;180"');
  });

  test("wraps tspans for styled runs inside the textPath", () => {
    const out = emit(
      made(() =>
        text({ key: "t", font: space, size: 10, fill: "#000000", along: circle(30) }, [
          "a",
          run({ weight: 700 }, "b"),
        ]),
      ),
    );

    expect(out).toMatch(/<textPath[^>]*><tspan>a<\/tspan><tspan[^>]*>b<\/tspan><\/textPath>/);
  });

  test("errors name what to change", () => {
    expect(() => alongTextAlongAnOutline({ along: line([0, 0], [0, 0]) })).toThrow("has no length");
    expect(() => alongTextAlongAnOutline({}, "x".repeat(40))).toThrow(
      /is 64\.8 longer than the outline it is set along \(.*\)\./,
    );
    expect(() => alongTextAlongAnOutline({ width: 50 })).toThrow("takes no width");
    expect(() => alongTextAlongAnOutline({}, "a\nb")).toThrow("takes one line, but its text has 2");
  });
});

describe("pre-measured runs", () => {
  const packed = font(Uint8Array.from([...Buffer.from("wOF2"), ...new Uint8Array(40)]), {
    family: "Packed",
  });

  const system = font.system("Helvetica Neue", { weight: 500, fallback: ["Arial", "sans-serif"] });

  const set = (face: typeof packed, advances: Array<number> | undefined, extra = {}) =>
    made(() =>
      text({ key: "t", font: face, size: 10, fill: "#000000" }, run({ advances, ...extra }, "abc")),
    );

  test("a WOFF2 font sets text from the advances it is given", () => {
    const model = set(packed, [5, 6, 7]);
    const node = textOf(model);

    expect(node.lines[0]!.runs[0]!.advances).toEqual([5, 6, 7]);
    expect(node.box.width).toBe(18);
    expect(node.lines[0]!.runs[0]!.outline).toBeUndefined();

    expect(emitSvg(model)).toContain("font-family");
    expect(emitSvg(model)).toContain("abc");
  });

  test("a system family needs no font file and writes no @font-face", () => {
    const model = set(system, [4, 4, 4]);
    const out = emitSvg(model);

    expect(textOf(model).box.width).toBe(12);
    expect(out).not.toContain("@font-face");
    expect(out).toContain("'Helvetica Neue', Arial, sans-serif");
    expect(out).toContain('font-weight="500"');
  });

  test("advances wrap with the text and cut at the characters they belong to", () => {
    const model = made(() =>
      text(
        { key: "t", font: system, size: 10, width: 9, fill: "#000000" },
        run({ advances: [4, 4, 4, 4] }, "abcd"),
      ),
    );

    expect(textOf(model).lines.map((l) => l.runs.map((r) => r.text))).toEqual([["ab"], ["cd"]]);
  });

  test("missing advances in a font that can't be measured say so", () => {
    for (const face of [packed, system]) {
      expect(() =>
        made(() => text({ key: "t", font: face, size: 10, fill: "#000000" }, "hello")),
      ).toThrow(/a font svjeez can't measure, and gave no advances for it/);
    }
  });

  test("advances must match the characters", () => {
    expect(() => set(packed, [5, 6])).toThrow("3 characters");
  });

  test("letterSpacing widens the layout and is written as letter-spacing", () => {
    const plain = made(() => text({ key: "t", font: regular, size: 10, fill: "#000000" }, "abc"));

    const spaced = made(() =>
      text({ key: "t", font: regular, size: 10, letterSpacing: 2, fill: "#000000" }, "abc"),
    );

    expect(textOf(spaced).box.width).toBeCloseTo(textOf(plain).box.width + 4, 5);
    expect(textOf(spaced).lines[0]!.runs[0]!.letterSpacing).toBe(2);
    expect(textOf(spaced).lines[0]!.runs[0]!.outline).toBeDefined();
    expect(emit(spaced)).toContain('letter-spacing="2"');
    expect(emit(plain)).not.toContain("letter-spacing");
  });

  test("a run can space its own letters", () => {
    const model = made(() =>
      text({ key: "t", font: regular, size: 10, fill: "#000000" }, [
        "a",
        run({ letterSpacing: 3 }, "bc"),
      ]),
    );

    expect(emit(model)).toContain('letter-spacing="3"');
  });

  test("a spaced run keeps the gap after its last letter before the next run, and the line fills its box", () => {
    const model = made(() =>
      text({ key: "t", font: regular, size: 10, letterSpacing: 4, fill: "#000000" }, [
        run("ab"),
        run({ fill: "#FF0000" }, "cd"),
      ]),
    );

    const node = textOf(model);
    const [first, second] = node.lines[0]!.runs;
    const end = (r: typeof first) => r!.at[0] + r!.advances.reduce((a, b) => a + b, 0);

    expect(second!.at[0]).toBeCloseTo(end(first), 5);
    expect(second!.at[0] - first!.at[0]).toBeCloseTo(regular.measure("ab", 10) + 8, 5);
    expect(end(second) - 4).toBeCloseTo(node.box.x + node.box.width, 5);
  });
});
