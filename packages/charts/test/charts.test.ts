import { describe, expect, test } from "bun:test";
import { ease, font, group, morph, scene, span, tokens, track } from "svjeez";
import type { Scene, SceneElement, Vec } from "svjeez";
import { SceneError, boxesOf, check, emitSvg, isLane, valueAt } from "svjeez/render";
import type { Model } from "svjeez/render";
import { area, bars, chart, line } from "../src/index.ts";
import type { Plot } from "../src/index.ts";
import { fontFixture } from "../../../fixtures/fonts.ts";

const dotPosition = (node: Model.SceneNode | undefined): Vec => {
  if (!node || isLane(node.at)) {
    throw new Error("Expected a dot at a fixed position.");
  }
  return node.at;
};

const sampleHelper = (): Scene =>
  sceneOf(() =>
    chart({
      ...look,
      size: [300, 200],
      x: band,
      series: [
        bars(
          { Jan: 10, Feb: 40, Mar: 25 },
          { name: "a", color: theme.blue, draw: track(0).to(1, span(0.2, 1)), values: true },
        ),
        bars(
          { Jan: 20, Feb: 10, Mar: 5 },
          { name: "b", color: theme.red, draw: track(0).to(1, span(0.4, 1)) },
        ),
      ],
    }),
  );

const chartHelper =
  (series: Parameters<typeof chart>[0]["series"], extra = {}) =>
  () =>
    chart({ ...look, size: [300, 200], x: band, series, ...extra });

const chartOfHelper = (
  extra: { readonly grid?: Parameters<typeof chart>[0]["grid"] },
  stroke?: { width: number },
) =>
  emitSvg(
    sceneOf(() =>
      chart({
        ...look,
        ...extra,
        size: [300, 200],
        x: band,
        series: [
          line(
            [
              ["Jan", 10],
              ["Feb", 40],
              ["Mar", 25],
            ],
            { color: theme.blue, ...(stroke && { stroke }) },
          ),
        ],
      }),
    ),
  );

const makeHelper = (stagger: number | ((band: number, bands: number) => number)) =>
  chartHelper([
    bars(
      { Jan: 10, Feb: 40, Mar: 25 },
      { name: "a", color: theme.blue, draw: track(0).to(1, span(0, 2)), stagger },
    ),
  ]);

const theme = tokens({
  light: { bg: "#FFFFFF", ink: "#111111", soft: "#888888", blue: "#0A6CFF", red: "#E5453B" },
  dark: { bg: "#000000", ink: "#EEEEEE", soft: "#999999", blue: "#5EA0FF", red: "#FF6961" },
});

const mono = await font.load(fontFixture("JetBrainsMono"));

const blendNumber = (a: number, b: number, amount: number): number => a + (b - a) * amount;
const blendVec = (a: Vec, b: Vec, amount: number): Vec => [
  blendNumber(a[0], b[0], amount),
  blendNumber(a[1], b[1], amount),
];

const look = { font: mono, axis: theme.soft, label: theme.ink, at: [50, 20] } as const;

test("area baselines must be finite before fitting the chart domain", () => {
  for (const baseline of [Number.NaN, Infinity, -Infinity]) {
    expect(() =>
      sceneOf(() =>
        chart({
          ...look,
          size: [300, 200],
          x: { kind: "linear" },
          series: [
            area(
              [
                [0, 1],
                [1, 2],
              ],
              { color: theme.blue, baseline },
            ),
          ],
        }),
      ),
    ).toThrow("finite baseline");
  }
});

const months = ["Jan", "Feb", "Mar"];
const band = { kind: "band", domain: months } as const;

const sceneOf = (build: () => SceneElement): Scene =>
  scene({ size: [400, 300], duration: 4, title: "chart", theme }, () => group([build()]));

const planOf = (build: (plot: Plot) => SceneElement): Plot => {
  let seen: Plot | undefined;

  emitSvg(
    sceneOf(() =>
      chart({
        ...look,
        size: [300, 200],
        x: band,
        series: [bars({ Jan: 10, Feb: 40, Mar: 25 }, { color: theme.blue })],
        children: (plot) => {
          seen = plot;

          return build(plot);
        },
      }),
    ),
  );

  return seen!;
};

const errorOf = (make: () => SceneElement): SceneError => {
  try {
    emitSvg(sceneOf(make));
  } catch (error) {
    if (!(error instanceof SceneError)) {
      throw error;
    }

    return error;
  }

  throw new Error("did not throw");
};

describe("scales", () => {
  test("a chart with bars fits y to the data and includes zero", () => {
    const plot = planOf(() => group([]));

    expect(plot.y(0)).toBe(200);
    expect(plot.y(40)).toBe(0);
    expect(plot.bandwidth).toBeGreaterThan(0);
    expect(plot.x("Jan")).toBeLessThan(plot.x("Feb"));
  });

  test("a line alone fits tightly, so zero stays out", () => {
    let plot: Plot | undefined;

    emitSvg(
      sceneOf(() =>
        chart({
          ...look,
          size: [300, 200],
          x: { kind: "linear" },
          series: [
            line(
              [
                [1, 90],
                [2, 100],
              ],
              { color: theme.blue },
            ),
          ],
          children: (p) => {
            plot = p;

            return group([]);
          },
        }),
      ),
    );

    expect(plot!.y(100)).toBe(0);
    expect(plot!.y(90)).toBe(200);
  });

  test("x() names the categories when asked for another", () => {
    const plot = planOf(() => group([]));

    expect(() => plot.x("Apr")).toThrow(
      'plot.x() got "Apr", which is not in x.domain (Jan, Feb, Mar)',
    );
  });
});

describe("drawing", () => {
  test("bars side by side share a band, and stay on the canvas", () => {
    const view = sampleHelper();
    const boxes = Object.entries(boxesOf(view, 4));
    const a = boxes.find(([key]) => key.endsWith("a/Jan"))![1];
    const b = boxes.find(([key]) => key.endsWith("b/Jan"))![1];

    expect(a.x + a.width).toBeLessThan(b.x);
    expect(b.height).toBeCloseTo(a.height * 2, 0);
    expect(check(view).problems.filter((finding) => finding.severity === "error")).toEqual([]);
  });

  test("bars, an area with dots and a label emit animated svg", () => {
    const view = sceneOf(() =>
      chart({
        ...look,
        size: [300, 200],
        x: band,
        series: [
          bars(
            { Jan: 10, Feb: 40, Mar: 25 },
            { color: theme.blue, draw: track(0).to(1, span(0.2, 1)), values: true },
          ),
          area(
            [
              ["Jan", 10],
              ["Feb", 40],
              ["Mar", 25],
            ],
            {
              name: "trend",
              color: theme.red,
              draw: track(0).to(1, span(1, 1)),
              dots: true,
              label: "trend",
            },
          ),
        ],
      }),
    );

    expect(emitSvg(view)).toContain("@keyframes");
    expect(check(view).problems.filter((finding) => finding.severity === "error")).toEqual([]);
  });

  test.each([{ dots: 3, label: "trend" }, { dots: 3 }, { label: "trend" }, {}])(
    "a line with %p reaches each point before its dot shows, and its end before its label",
    (extras) => {
      const points = [
        ["Jan", 10],
        ["Feb", 40],
        ["Mar", 25],
      ] as const;
      const view = sceneOf(() =>
        chart({
          ...look,
          size: [300, 200],
          x: band,
          series: [
            line(points, {
              color: theme.red,
              draw: track(0).to(1, span(0, 1), { curve: ease.linear }),
              ...extras,
            }),
          ],
        }),
      );
      const nodes = new Map<string, Model.SceneNode>();
      const visit = (node: Model.SceneNode): void => {
        nodes.set(node.key.replace(/^.*\/line\//, ""), node);

        if (node.kind === "group") {
          node.children.forEach(visit);
        }
      };
      visit(view.root);
      const stroke = nodes.get("line");
      const drawnTo = (t: number): number =>
        stroke?.kind === "shape" && stroke.trim ? valueAt(stroke.trim, t, blendVec)[1] : 1;
      const lengths = points.slice(1).map((_, i) => {
        const [a, b] = [nodes.get(`dot:${i}`), nodes.get(`dot:${i + 1}`)];
        if (!extras.dots) {
          return 0;
        }
        const [x, y] = dotPosition(a);
        const [nextX, nextY] = dotPosition(b);
        return Math.hypot(nextX - x, nextY - y);
      });
      const total = lengths.reduce((a, b) => a + b, 0);

      for (let step = 0; step <= 100; step++) {
        const t = step / 100;

        if (extras.dots) {
          points.forEach((_, i) => {
            const [layer] = nodes.get(`dot:${i}`)?.layers ?? [];
            const reach = lengths.slice(0, i).reduce((a, b) => a + b, 0) / total;

            if (layer && valueAt(layer.scale, t, blendVec)[0] > 0) {
              expect(drawnTo(t)).toBeGreaterThan(reach - 0.02);
            }
          });
        }
        const [layer] = nodes.get("label")?.layers ?? [];

        if (layer && valueAt(layer.opacity, t, blendNumber) > 0) {
          expect(drawnTo(t)).toBe(1);
        }
      }

      expect(drawnTo(1)).toBe(1);
    },
  );

  test("a changed dataset morphs between states", () => {
    const datasets: Array<Record<string, number>> = [
      { Jan: 10, Feb: 40 },
      { Jan: 30, Feb: 20, Mar: 35 },
    ];

    const states = datasets.map((values) =>
      chart({
        key: "c",
        ...look,
        size: [300, 200],
        x: band,
        y: { domain: [0, 40] },
        series: [bars(values, { color: theme.blue })],
      }),
    );

    const view = sceneOf(() => group([morph.between(states, [span(1, 1)])]));

    expect(emitSvg(view)).toContain("@keyframes");
    expect(check(view).problems.filter((finding) => finding.severity === "error")).toEqual([]);
  });
});

describe("errors", () => {
  test("a category outside x.domain names the series and the fix", () => {
    expect(
      errorOf(chartHelper([bars({ Apr: 1 }, { name: "sales", color: theme.blue })])).message,
    ).toBe(
      'bars("sales") has "Apr", which is not in x.domain (Jan, Feb, Mar). Add it to x.domain, or drop it from the data.',
    );
  });

  test("bars need categories", () => {
    expect(
      errorOf(chartHelper([bars({ a: 1 }, { color: theme.blue })], { x: { kind: "linear" } }))
        .problem,
    ).toBe("bars() needs categories on the x axis, and x is linear.");
  });

  test("a lone point, a value outside y.domain and a repeated name", () => {
    expect(errorOf(chartHelper([line([["Jan", 1]], { color: theme.blue })])).problem).toBe(
      "line() has 1 point.",
    );

    expect(
      errorOf(chartHelper([bars({ Jan: 99 }, { color: theme.blue })], { y: { domain: [0, 10] } }))
        .problem,
    ).toBe("bars() has 99 at Jan, outside y.domain [0, 10].");

    expect(
      errorOf(
        chartHelper([
          bars({ Jan: 1 }, { color: theme.blue }),
          bars({ Jan: 2 }, { color: theme.red }),
        ]),
      ).problem,
    ).toBe('Two series are both named "bars".');
  });

  test("a stagger function returns each bar's start, from 0 up to 1", () => {
    expect(emitSvg(sceneOf(makeHelper(() => 0)))).toBe(emitSvg(sceneOf(makeHelper(0))));
    expect(emitSvg(sceneOf(makeHelper((i, n) => (0.5 * i) / n)))).not.toBe(
      emitSvg(sceneOf(makeHelper(0.3))),
    );

    expect(errorOf(makeHelper((i) => i)).message).toContain(
      "stagger function that gave 1 for bar 1 of 3",
    );
    expect(errorOf(makeHelper(() => Number.NaN)).message).toContain("gave NaN");
  });

  test("a plot area with no size", () => {
    expect(errorOf(chartHelper([], { size: [0, 200] })).problem).toBe("size is [0, 200].");
  });
});

describe("stroke and grid", () => {
  test("the grid is off by default, and {} turns it on", () => {
    const off = chartOfHelper({});
    const on = chartOfHelper({ grid: {} });

    expect(chartOfHelper({ grid: false })).toBe(off);
    expect(on.length).toBeGreaterThan(off.length);
  });

  test("a grid stroke restyles the guide lines", () => {
    expect(chartOfHelper({ grid: { width: 3 } })).not.toBe(chartOfHelper({ grid: {} }));
  });

  test("a line stroke restyles the line", () => {
    expect(chartOfHelper({}, { width: 6 })).not.toBe(chartOfHelper({}));
  });
});

describe("horizontal bars", () => {
  const rows = { Jan: 10, Feb: 40, Mar: -20 };

  const horizontal = (extra = {}, series?: Parameters<typeof chart>[0]["series"]) =>
    sceneOf(() =>
      chart({
        ...look,
        size: [300, 200],
        x: band,
        orientation: "horizontal",
        series: series ?? [
          bars(rows, {
            name: "a",
            color: theme.blue,
            draw: track(0).to(1, span(0.2, 1)),
            values: true,
          }),
          bars(
            { Jan: 20, Feb: 10, Mar: 5 },
            { name: "b", color: theme.red, draw: track(0.4).to(1, span(0.4, 1)) },
          ),
        ],
        ...extra,
      }),
    );

  test("bars grow right from zero, one row per category, top to bottom", () => {
    const boxes = boxesOf(horizontal(), 4);
    const at = (key: string) => Object.entries(boxes).find(([name]) => name.endsWith(key))![1];
    const jan = at("a/Jan");
    const feb = at("a/Feb");
    const mar = at("a/Mar");

    expect(feb.width).toBeCloseTo(jan.width * 4, 0);
    expect(jan.y).toBeLessThan(feb.y);
    expect(feb.y).toBeLessThan(mar.y);
    expect(mar.x + mar.width).toBeCloseTo(jan.x, 0);
    expect(check(horizontal()).problems.filter((f) => f.severity === "error")).toEqual([]);
  });

  test("bars side by side share a row", () => {
    const boxes = boxesOf(horizontal(), 4);
    const a = Object.entries(boxes).find(([key]) => key.endsWith("a/Jan"))![1];
    const b = Object.entries(boxes).find(([key]) => key.endsWith("b/Jan"))![1];

    expect(a.y + a.height).toBeLessThan(b.y);
    expect(b.width).toBeCloseTo(a.width * 2, 0);
  });

  test("category labels sit left of the plot and value labels below it", () => {
    const svg = emitSvg(horizontal());

    expect(svg).toContain("Jan");
    expect(svg).toContain("Feb");
  });

  test("plot.x() places a value along the width and plot.y() a category's row", () => {
    let plot: Plot | undefined;

    emitSvg(
      horizontal({
        children: (p: Plot) => {
          plot = p;

          return group([]);
        },
      }),
    );

    expect(plot!.x(0)).toBeLessThan(plot!.x(40));
    expect(plot!.x(40)).toBe(300);
    expect(plot!.y("Jan")).toBeLessThan(plot!.y("Feb"));
  });

  test("a line or area cannot be drawn sideways", () => {
    const error = errorOf(() =>
      chart({
        ...look,
        size: [300, 200],
        x: band,
        orientation: "horizontal",
        series: [
          line(
            [
              ["Jan", 1],
              ["Feb", 2],
            ],
            { color: theme.blue },
          ),
        ],
      }),
    );

    expect(error.problem).toBe("line() cannot be drawn in a horizontal chart.");
    expect(error.fix).toContain("Only bars()");
  });

  test("an unknown orientation is refused", () => {
    const error = errorOf(() =>
      chart({
        ...look,
        size: [300, 200],
        x: band,
        // oxlint-disable-next-line typescript/no-unsafe-type-assertion
        orientation: "diagonal" as "vertical",
        series: [bars(rows, { color: theme.blue })],
      }),
    );

    expect(error.problem).toBe('orientation is "diagonal".');
  });
});
