import { describe, expect, test } from "bun:test";
import {
  adjust,
  blur,
  circle,
  ease,
  font,
  group,
  linear,
  morph,
  moved,
  polygon,
  radial,
  rect,
  ref,
  run,
  scene,
  shadow,
  shape,
  span,
  stack,
  subtract,
  text,
  tokens,
  track,
} from "svjeez";
import { displace, pattern } from "svjeez/fx";
import type { Effect, Paint, SceneElement, Vec } from "svjeez";

import { boxesOf, emitSvg, hitTest, isLane } from "svjeez/render";
import type { Model, SvgWarning } from "svjeez/render";
import { fontFixture } from "../../../fixtures/fonts";

const mono = await font.load(fontFixture("SpaceMono-Regular"));

const theme = tokens({
  light: { ink: "#111111", sky: "#2266FF" },
  dark: { ink: "#EEEEEE", sky: "#88AAFF" },
});

const made = (build: () => SceneElement, duration = 4, still: number | false = 2): Model.Scene =>
  scene(
    {
      size: [200, 100],
      duration,
      title: "Test",
      still,
    },
    build,
  );

const only = (model: Model.Scene): Model.SceneNode => model.root.children[0]!;

const count = (words: string, part: string): number => words.split(part).length - 1;

const emitted = (model: Model.Scene): string => emitSvg(model).replaceAll(/>\s+</g, "><");

const fillAcrossFormsAreMeasuredOnTheNodeSBox = (node: Model.SceneNode | undefined) =>
  node?.kind === "shape" ? node.fill : undefined;

const fillAnAcrossEllipseStretchesToTheBoxCoverTo = (node: Model.SceneNode | undefined) =>
  node?.kind === "shape" ? node.fill : undefined;

const gATrackBlendsAColorIntoAGradientAnd = (x: number) =>
  linear({ from: [0, 0], to: [x, 0], stops: ["#000000", "#FFFFFF"] });

const gAMovingGradientMovesItsPointsBySMILAnd = (
  x: number,
  end: Model.Color | "#FF0000" | "#00FF00",
) =>
  linear({
    from: [0, 0],
    to: [x, 0],
    stops: ["#000000", end === "#FF0000" || end === "#00FF00" ? end : "#000000"],
  });

describe("gradients", () => {
  test("a gradient's stops spread evenly unless they say, and its points stay in the node's frame", () => {
    const node = only(
      made(() =>
        shape({
          geometry: rect(40, 20),
          at: [10, 10],
          fill: linear({ from: [0, 0], to: [40, 0], stops: ["#FF0000", theme.sky, "#0000FF"] }),
        }),
      ),
    );

    expect(node.kind === "shape" && node.fill).toEqual({
      kind: "linear",
      from: [0, 0],
      to: [40, 0],
      stops: [
        { offset: 0, color: [1, 0, 0, 1] },
        { offset: 0.5, color: { kind: "token", name: "sky" } },
        { offset: 1, color: [0, 0, 1, 1] },
      ],
    });
  });

  test("box forms are measured on the node's box: corner to corner along the angle, and out to the farthest corner", () => {
    const [across, round] = made(() =>
      group([
        shape({
          geometry: rect(40, 20),
          fill: linear({ angle: 90, stops: ["#000000", "#FFFFFF"] }),
        }),
        shape({
          geometry: rect(30, 40),
          fill: radial({ center: "top-left", stops: ["#000000", "#FFFFFF"] }),
        }),
      ]),
    ).root.children;

    expect(fillAcrossFormsAreMeasuredOnTheNodeSBox(across)).toMatchObject({
      from: [20, 0],
      to: [20, 20],
    });
    expect(fillAcrossFormsAreMeasuredOnTheNodeSBox(round)).toMatchObject({
      center: [0, 0],
      radius: 50,
    });
  });

  test("an elliptical radial scales about its center, and a circle emits as before", () => {
    const stops = ["#000000", "#FFFFFF"] as const;

    const model = made(() =>
      group([
        shape({
          geometry: rect(200, 100),
          fill: radial({ center: [100, 40], radius: [80, 40], stops }),
        }),
        shape({
          geometry: rect(200, 100),
          fill: radial({ center: [100, 40], radius: [40, 40], stops }),
        }),
      ]),
    );

    const [ellipse, circle40] = model.root.children;
    expect(ellipse?.kind === "shape" && ellipse.fill).toMatchObject({ radius: 80, squash: 0.5 });
    expect(circle40?.kind === "shape" && circle40.fill).not.toHaveProperty("squash");
    const out = emitted(model);
    expect(out).toContain('cx="100" cy="40" r="80"');
    expect(out).toContain('gradientTransform="matrix(1 0 0 0.5 0 20)"');
    expect(count(out, "gradientTransform")).toBe(1);
  });

  test("a box ellipse stretches to the box: cover to the farthest corner, inside to the nearest edges", () => {
    const stops = ["#000000", "#FFFFFF"] as const;

    const [cover, inside, round] = made(() =>
      group([
        shape({ geometry: rect(200, 100), fill: radial({ shape: "ellipse", stops }) }),
        shape({
          geometry: rect(200, 100),
          fill: radial({ shape: "ellipse", fit: "contain", stops }),
        }),
        shape({ geometry: rect(200, 100), fill: radial({ stops }) }),
      ]),
    ).root.children;

    expect(fillAnAcrossEllipseStretchesToTheBoxCoverTo(cover)).toMatchObject({
      center: [100, 50],
      radius: 100 * Math.SQRT2,
      squash: 0.5,
    });
    expect(fillAnAcrossEllipseStretchesToTheBoxCoverTo(inside)).toMatchObject({
      center: [100, 50],
      radius: 100,
      squash: 0.5,
    });
    expect(fillAnAcrossEllipseStretchesToTheBoxCoverTo(round)).toMatchObject({
      center: [100, 50],
      radius: Math.hypot(100, 50),
    });
    expect(fillAnAcrossEllipseStretchesToTheBoxCoverTo(round)).not.toHaveProperty("squash");
  });

  test("a gradient that stays round has no transform", () => {
    const out = emitted(
      made(() =>
        shape({
          geometry: rect(200, 100),
          fill: radial({ center: [10, 10], radius: [30, 30], stops: ["#000000", "#FFFFFF"] }),
        }),
      ),
    );

    expect(out).toContain("<radialGradient");
    expect(out).not.toContain("gradientTransform");
  });

  test("a gradient is checked where it is written", () => {
    const bad: Array<[number, number]> = [
      [0, 4],
      [4, -1],
      [4, Number.NaN],
      [Infinity, 4],
    ];

    for (const radius of bad) {
      expect(() => radial({ center: [0, 0], radius, stops: ["#000000", "#FFFFFF"] })).toThrow(
        "positive radius",
      );
    }

    expect(() => linear({ from: [0, 0], to: [1, 0], stops: ["#000000"] })).toThrow(
      "two stops or more",
    );
    expect(() =>
      linear({
        from: [0, 0],
        to: [1, 0],
        stops: [
          [0.6, "#000000"],
          [0.2, "#FFFFFF"],
        ],
      }),
    ).toThrow("never decrease");
    expect(() => radial({ center: [0, 0], radius: 0, stops: ["#000000", "#FFFFFF"] })).toThrow(
      "positive radius",
    );
  });

  test("a track blends a color into a gradient and gradients of one kind with any stops, and not two kinds", () => {
    const three = linear({ from: [0, 0], to: [5, 0], stops: ["#000000", "#808080", "#FFFFFF"] });

    const bar = only(
      made(() =>
        shape({
          key: "bar",
          geometry: rect(10, 10),
          fill: track<Paint>(gATrackBlendsAColorIntoAGradientAnd(10))
            .to("#FF0000", span(0, 1))
            .to(three, span(1, 1)),
        }),
      ),
    );

    const keys =
      bar.kind === "shape" && bar.fill !== undefined && isLane(bar.fill) ? bar.fill.keys : [];

    const red: Model.Rgba = [1, 0, 0, 1];

    expect(keys.every(({ value }) => "stops" in value && value.stops.length === 3)).toBe(true);
    expect(keys[0].value).toMatchObject({
      to: [10, 0],
      stops: [{ offset: 0 }, { offset: 1 }, { offset: 1 }],
    });
    expect(keys.map(({ value }) => value)).toContainEqual({
      kind: "linear",
      from: [0, 0],
      to: [5, 0],
      stops: [
        { offset: 0, color: red },
        { offset: 0.5, color: red },
        { offset: 1, color: red },
      ],
    });
    expect(() =>
      made(() =>
        shape({
          key: "bar",
          geometry: rect(10, 10),
          fill: track(gATrackBlendsAColorIntoAGradientAnd(10)).to(
            radial({ center: [0, 0], radius: 4, stops: ["#000000", "#FFFFFF"] }),
            span(0, 1),
          ),
        }),
      ),
    ).toThrow("a linear gradient to a radial one, and the two kinds don't blend");
  });

  test("SVG writes one gradient for every use of it, its points moved to where the element's coordinates put the frame", () => {
    const sky = linear({ from: [0, 0], to: [40, 0], stops: [theme.ink, theme.sky] });

    const out = emitted(
      made(() =>
        group([
          shape({ geometry: rect(40, 20), at: [10, 10], fill: sky }),
          shape({
            geometry: rect(40, 20),
            at: [9.5, 9.5],
            anchor: "top-left",
            stroke: { paint: sky },
          }),
          shape({
            geometry: rect(40, 20, { radius: [4, 0, 0, 0] }),
            at: [10, 10],
            fill: sky,
          }),
        ]),
      ),
    );

    expect(count(out, "<linearGradient")).toBe(2);
    expect(out).toContain(
      '<linearGradient id="g1" gradientUnits="userSpaceOnUse" x1="10" y1="10" x2="50" y2="10">',
    );
    expect(out).toContain('<linearGradient id="g2" gradientUnits="userSpaceOnUse" x2="40">');
    expect(out).toContain('<stop stop-color="var(--ink)"/>');
    expect(out).toContain('stroke="url(#g1)"');
    expect(out).toContain('transform="translate(10 10)" fill="url(#g2)"');
  });

  test("a moving gradient moves its points by SMIL and its colors by CSS, with a still twin for reduced motion", () => {
    const out = emitted(
      made(() =>
        shape({
          geometry: rect(40, 20),
          fill: track(gAMovingGradientMovesItsPointsBySMILAnd(10, "#FF0000")).to(
            gAMovingGradientMovesItsPointsBySMILAnd(40, "#00FF00"),
            span(1, 1),
          ),
        }),
      ),
    );

    expect(out).toContain('attributeName="x2" values="10;40"');
    expect(out).toMatch(/@keyframes k1\{[^}]*stop-color:#FF0000/);
    expect(out).toContain('<linearGradient id="g1s" gradientUnits="userSpaceOnUse" x2="40"');
    expect(out).toContain(
      '@media (prefers-reduced-motion:reduce){[fill="url(#g1)"]{fill:url(#g1s)}}',
    );

    const once = emitted(
      made(
        () =>
          shape({
            geometry: rect(40, 20),
            fill: track(gAMovingGradientMovesItsPointsBySMILAnd(10, "#FF0000")).to(
              gAMovingGradientMovesItsPointsBySMILAnd(40, "#FF0000"),
              span(1, 1),
            ),
          }),
        4,
        false,
      ),
    );

    expect(once).not.toContain("g1s");
    expect(once).not.toContain("@keyframes");
  });

  test("a shape whose geometry moves as a whole doesn't take its gradient with it", () => {
    const out = emitted(
      made(() =>
        shape({
          geometry: track(polygon([0, 0], [10, 0], [0, 10])).to(
            polygon([20, 0], [30, 0], [20, 10]),
            span(0, 1),
          ),
          fill: linear({ from: [0, 0], to: [30, 0], stops: ["#000000", "#FFFFFF"] }),
        }),
      ),
    );

    expect(out).not.toContain("translate:");
    expect(out).toContain('attributeName="d"');
  });
});

describe("patterns", () => {
  const dots = pattern({
    size: [10, 10],
    tile: shape({ geometry: circle(2), at: [5, 5], anchor: "top-left", fill: "#FF0000" }),
  });

  test("a pattern lowers its children into a tile, once however many nodes it paints", () => {
    const model = made(() =>
      group([
        shape({ geometry: rect(40, 20), fill: dots }),
        shape({ geometry: rect(40, 20), stroke: { paint: dots } }),
      ]),
    );

    const [a, b] = model.root.children;

    if (a?.kind !== "shape" || b?.kind !== "shape") {
      throw new Error("expected two shapes");
    }
    const fill = a.fill;

    expect(fill).toMatchObject({
      kind: "pattern",
      size: [10, 10],
      offset: [0, 0],
      tile: { children: [{ kind: "shape" }] },
    });
    expect(b.stroke?.color).toBe(fill);
    const warnings: Array<SvgWarning> = [];
    emitSvg(model, { onWarning: (warning) => warnings.push(warning) });
    expect(warnings).toEqual([]);
  });

  test("SVG writes one pattern for every use of it, in the painted node's frame", () => {
    const out = emitted(
      made(() =>
        group([
          shape({ geometry: rect(40, 20), fill: dots }),
          shape({ geometry: rect(40, 20), stroke: { paint: dots } }),
        ]),
      ),
    );

    expect(count(out, "<pattern")).toBe(1);
    expect(out).toContain(
      '<pattern id="p1" patternUnits="userSpaceOnUse" x="0" y="0" width="10" height="10">',
    );
    expect(out).toContain('fill="url(#p1)"');
    expect(out).toContain('stroke="url(#p1)"');
  });

  test("an offset track scrolls the pattern by SMIL, with a still twin", () => {
    const x = track<Vec>([0, 0]).to([10, 0], span(1, 1));

    const out = emitted(
      made(() =>
        shape({
          geometry: rect(40, 20),
          at: [5, 0],
          anchor: "top-left",
          fill: pattern({
            size: [10, 10],
            tile: shape({ geometry: rect(5, 5), fill: "#000000" }),
            offset: x,
          }),
        }),
      ),
    );

    expect(out).toContain('attributeName="x" values="5;15"');
    expect(out).toContain('<pattern id="p1s"');
    expect(out).toContain(
      '@media (prefers-reduced-motion:reduce){[fill="url(#p1)"]{fill:url(#p1s)}}',
    );
  });

  test("a pattern blends with nothing but itself", () => {
    expect(() =>
      made(() =>
        shape({ geometry: rect(4, 4), fill: track<Paint>("#000000").to(dots, span(0, 1)) }),
      ),
    ).toThrow("would blend a pattern with a different paint");
    expect(() =>
      made(() =>
        morph(
          shape({ key: "a", geometry: rect(4, 4), fill: "#000000" }),
          shape({ key: "a", geometry: rect(4, 4), fill: dots }),
          span(0, 1),
        ),
      ),
    ).toThrow("would blend a pattern with a different paint");
    expect(() =>
      made(() => shape({ geometry: rect(4, 4), fill: track<Paint>(dots).to(dots, span(0, 1)) })),
    ).not.toThrow();
  });

  test("a pattern is checked where it is written", () => {
    expect(() => pattern({ size: [0, 10], tile: null })).toThrow("positive numbers");
    expect(() =>
      made(() => shape({ geometry: rect(4, 4), fill: pattern({ size: [4, 4], tile: null }) })),
    ).toThrow("has nothing to draw");
  });
});

const gASpanSAnimatedOpacityWorksBesideAnAnimated = (x: number) =>
  linear({ from: [0, 0], to: [x, 0], stops: ["#000000", "#FFFFFF"] });

const gATextSFillMorphsGradientToGradientAnd = (angle: number) =>
  linear({ angle, stops: ["#000000", "#FFFFFF"] });

describe("gradients on text", () => {
  test("text takes a gradient with points, in its frame, whose origin is its box's top-left", () => {
    const out = emitted(
      made(() =>
        text(
          {
            font: mono,
            size: 10,
            at: [20, 30],
            anchor: "top-left",
            fill: linear({ from: [0, 0], to: [40, 0], stops: ["#000000", "#FFFFFF"] }),
          },
          "Hi",
        ),
      ),
    );

    expect(out).toContain('x1="20" y1="30" x2="60" y2="30"');
    expect(out).toMatch(/<text x="20" y="41\.2"[^>]*fill="url\(#g1\)"/);
  });

  test("a span takes a gradient with points, in the text's frame", () => {
    const out = emitted(
      made(() =>
        text({ font: mono, size: 10, at: [20, 30], anchor: "top-left", fill: "#000000" }, [
          "a ",
          run({ fill: linear({ from: [0, 0], to: [40, 0], stops: ["#FF0000", "#0000FF"] }) }, "b"),
        ]),
      ),
    );

    expect(out).toContain('x1="20" y1="30" x2="60" y2="30"');
    expect(out).toMatch(/<tspan[^>]*fill="url\(#g1\)"[^>]*>b<\/tspan>/);
  });

  test("a box gradient spreads over the whole text's box, a span's too", () => {
    const stops = ["#000000", "#FFFFFF"] as const;

    const model = made(() =>
      text({ font: mono, size: 10, fill: linear({ stops }) }, [
        "ab ",
        run({ fill: radial({ stops }) }, "cd"),
      ]),
    );

    const node = only(model);

    if (node.kind !== "text") {
      throw new Error("a text");
    }
    const { x, y, width, height } = node.box;
    const [first, second] = node.lines[0]!.runs;

    expect(first!.fill).toMatchObject({
      kind: "linear",
      from: [x + 0, y + height / 2],
      to: [x + width, y + height / 2],
    });
    expect(second!.fill).toMatchObject({
      kind: "radial",
      center: [x + width / 2, y + height / 2],
      radius: Math.hypot(width / 2, height / 2),
    });
    expect(emitted(model)).toContain("<radialGradient");
  });

  test("two spans with the same box gradient are one run", () => {
    const g = linear({ angle: 90, stops: ["#000000", "#FFFFFF"] });

    const node = only(
      made(() =>
        text({ font: mono, size: 10, fill: "#000000" }, [
          run({ fill: g }, "ab"),
          run({ fill: g }, "cd"),
        ]),
      ),
    );

    expect(node.kind === "text" && node.lines[0]!.runs.map((r) => r.text)).toEqual(["abcd"]);
  });

  test("text gradients emit cleanly without warnings", () => {
    const model = made(() =>
      text({ font: mono, size: 10, fill: linear({ stops: ["#000000", "#FFFFFF"] }) }, [
        "a ",
        run({ fill: radial({ stops: ["#000000", "#FFFFFF"] }) }, "b"),
      ]),
    );

    const warnings: Array<SvgWarning> = [];
    const out = emitSvg(model, { onWarning: (warning) => warnings.push(warning) });

    expect(warnings).toEqual([]);
    expect(out.replaceAll(/>\s+</g, "><")).toMatch(/<linearGradient.*<radialGradient/);
  });

  test("a span's animated opacity works beside an animated gradient fill", () => {
    const out = emitted(
      made(() =>
        text(
          {
            font: mono,
            size: 10,
            fill: track(gASpanSAnimatedOpacityWorksBesideAnAnimated(10)).to(
              gASpanSAnimatedOpacityWorksBesideAnAnimated(40),
              span(0, 1),
            ),
          },
          ["a ", run({ opacity: track(0).to(1, span(0, 1)) }, "b")],
        ),
      ),
    );

    expect(out).toMatch(/<text[^>]*fill="url\(#g1\)"/);
    expect(out).toMatch(/<tspan[^>]*fill-opacity="0"[^>]*>b<\/tspan>/);
    expect(out).toMatch(/\{fill-opacity:1\}/);
    expect(out).toMatch(
      /<linearGradient id="g1"[^>]*><animate[^>]*attributeName="x2" values="10;40"/,
    );
  });

  test("clip, mask and effects dress a text, and a mask can be text", () => {
    const out = emitted(
      made(() =>
        group([
          text(
            {
              font: mono,
              size: 10,
              fill: "#000000",
              clip: rect(20, 10),
              effects: [shadow({ color: "#000000", blur: 2, opacity: 0.5 })],
            },
            "Hi",
          ),
          shape({
            geometry: rect(80, 40),
            fill: "#2266FF",
            mask: text({ font: mono, size: 20, fill: "#FFFFFF" }, "Hi"),
          }),
        ]),
      ),
    );

    expect(out).toMatch(/<g filter="url\(#f1\)"><text[^>]*clip-path="url\(#c1\)">Hi<\/text><\/g>/);
    expect(out).toMatch(/<mask[^>]*>.*<text[^>]*>Hi<\/text>.*<\/mask>/);
  });

  test("a text's fill morphs gradient to gradient, and not color to gradient", () => {
    const model = made(() =>
      morph(
        text(
          { key: "t", font: mono, size: 10, fill: gATextSFillMorphsGradientToGradientAnd(0) },
          "Hi",
        ),
        text(
          { key: "t", font: mono, size: 10, fill: gATextSFillMorphsGradientToGradientAnd(90) },
          "Hi",
        ),
        span(1, 1),
      ),
    );

    const t = only(model);

    expect(t.kind === "text" && isLane(t.lines[0]!.runs[0]!.fill)).toBe(true);
    expect(() =>
      made(() =>
        morph(
          text({ key: "t", font: mono, size: 10, fill: "#FF0000" }, "Hi"),
          text(
            { key: "t", font: mono, size: 10, fill: gATextSFillMorphsGradientToGradientAnd(0) },
            "Hi",
          ),
          span(0, 1),
        ),
      ),
    ).not.toThrow();
  });
});

describe("clips and masks", () => {
  test("a clip is a clipPath in the element's own coordinates, inside every layer, with its fill rule as clip-rule", () => {
    const model = made(() =>
      group(
        {
          key: "card",
          at: [20, 10],
          rotate: 30,
          clip: subtract(rect(60, 40), polygon([20, 10], [40, 10], [30, 30])),
        },
        shape({ geometry: rect(60, 40), fill: "#FF0000" }),
      ),
    );

    const out = emitted(model);

    const warnings: Array<SvgWarning> = [];
    emitSvg(model, { onWarning: (warning) => warnings.push(warning) });
    expect(warnings).toEqual([]);
    expect(out).toContain(
      '<clipPath id="c1"><path d="M0 0L60 0L60 40L0 40ZM20 10L40 10L30 30Z" clip-rule="evenodd"/>',
    );
    expect(out).toContain('clip-rule="evenodd"');
    expect(out).not.toMatch(/<clipPath[^>]*><[^>]*fill=/);
    expect(out).toMatch(
      /<g transform="translate\(20 10\)" clip-path="url\(#c1\)" style="transform-origin:50px 30px;rotate:30deg">/,
    );
  });

  test("a shape placed by its own coordinates takes its clip moved there", () => {
    const out = emitted(
      made(() =>
        shape({
          geometry: rect(40, 20),
          at: [10, 10],
          fill: "#FF0000",
          clip: rect(20, 20),
        }),
      ),
    );

    expect(out).toContain(
      '<clipPath id="c1"><rect x="10" y="10" width="20" height="20"/></clipPath>',
    );
    expect(out).toContain(
      '<rect x="10" y="10" width="40" height="20" fill="#FF0000" clip-path="url(#c1)"/>',
    );
  });

  test("a clip that moves takes a geometry's routes, inside its clipPath", () => {
    const out = emitted(
      made(() =>
        shape({
          geometry: rect(40, 20),
          fill: "#FF0000",
          clip: track(rect(10, 20)).to(rect(40, 20), span(0, 1)),
        }),
      ),
    );

    expect(out).toContain(
      '<clipPath id="c1"><rect width="40" height="20" style="transform-origin:0 0" class="a m1"/></clipPath>',
    );
    expect(out).toContain("@keyframes k1{0%{scale:0.25 1}25%,100%{scale:1 1}}");
  });

  test("a mask is alpha, drawn in the node's frame, over a region that holds all its content ever covers", () => {
    const model = made(() =>
      group(
        {
          key: "card",
          at: [50, 20],
          mask: shape({
            geometry: rect(30, 30),
            at: track<Vec>([-30, 0]).to([0, 0], span(0, 1)),
            fill: "#000000",
          }),
        },
        shape({ geometry: rect(30, 30), fill: theme.ink }),
      ),
    );

    const out = emitted(model);

    expect(only(model).mask?.key).toBe("card#mask");
    expect(out).toContain(
      '<mask id="m1" maskUnits="userSpaceOnUse" x="-31" y="-1" width="62" height="32" mask-type="alpha">',
    );
    expect(out).toContain('mask="url(#m1)"');
  });

  test("a mask's content is laid out where it stands, and can't be placed from outside", () => {
    const model = made(() =>
      group(
        {
          mask: stack({ direction: "row", gap: 4 }, [
            shape({ geometry: rect(10, 10), fill: "#000000" }),
            shape({ geometry: rect(10, 10), fill: "#000000" }),
          ]),
        },
        shape({ geometry: rect(30, 10), fill: "#FF0000" }),
      ),
    );

    const row = only(model).mask?.kind === "group" ? only(model).mask : undefined;
    const rowStack = row?.kind === "group" ? row.children[0] : undefined;

    expect(rowStack?.kind === "group" && rowStack.children.map((child) => child.at)).toEqual([
      [0, 0],
      [14, 0],
    ]);

    const dot = ref();

    expect(() =>
      made(() =>
        group([
          shape({
            fill: "#000000",
            key: "dot",
            ref: dot,
            geometry: circle(2),
            anchor: "center",
            at: [50, 50],
          }),
          group(
            {
              mask: shape({
                key: "spot",
                geometry: circle(4),
                anchor: "center",
                at: dot.center,
                fill: "#000000",
              }),
            },
            shape({ geometry: rect(30, 10), fill: "#FF0000" }),
          ),
        ]),
      ),
    ).toThrow('shape() "spot" is in the mask of group()');
  });

  test("hit tests and boxes stop at a clip's box", () => {
    const model = made(() =>
      shape({
        key: "bar",
        geometry: rect(100, 20),
        at: [0, 0],
        fill: "#FF0000",
        clip: rect(30, 20),
      }),
    );

    expect(boxesOf(model).bar).toEqual({ x: 0, y: 0, width: 30, height: 20 });
    expect(hitTest(model, [20, 10])?.key).toBe("bar");
    expect(hitTest(model, [60, 10])).toBeUndefined();
  });
});

describe("clips and masks sized by the node's box", () => {
  test("a clip given as a function of the box gets the node's box, its center and its rect", () => {
    const seen: Array<Model.Box> = [];

    const model = made(() =>
      stack(
        {
          key: "s",
          padding: 3,
          clip: (own) => {
            seen.push(own);

            return moved(circle(5), own.center);
          },
        },
        [
          shape({ key: "a", geometry: rect(10, 10), fill: "#000000" }),
          shape({ key: "b", geometry: rect(10, 10), fill: "#000000" }),
        ],
      ),
    );

    const clip = only(model).clip;

    expect(seen[0]).toMatchObject({ x: 0, y: 0, width: 16, height: 26, center: [8, 13] });
    expect(clip !== undefined && !isLane(clip) && clip.kind).toBe("path");
    expect(
      clip !== undefined && !isLane(clip) && clip.kind === "path" && clip.contours[0]!.start,
    ).toEqual([13, 13]);
  });

  test("a mask given as a function of the box covers text of any width", () => {
    const model = made(() =>
      text(
        {
          key: "t",
          font: mono,
          size: 12,
          fill: "#000000",
          mask: (own) =>
            shape({
              geometry: own.rect,
              at: track<Vec>([-own.width, 0]).to([0, 0], span(0, 1)),
              anchor: "top-left",
              fill: "#000000",
            }),
        },
        "any words at all",
      ),
    );

    const { box, mask } = only(model);
    const wipe = mask?.kind === "group" ? mask.children[0] : undefined;

    expect(wipe?.box).toEqual({ x: 0, y: 0, width: box.width, height: box.height });
    expect(wipe && isLane(wipe.at) && wipe.at.keys[0].value).toEqual([-box.width, 0]);
  });

  test("moved() shifts any geometry, so a moving round window needs no path data", () => {
    const disc = moved(circle(10), [30, 40]);

    const model = made(() =>
      group(
        { key: "g", clip: track(disc).to(moved(circle(10), [60, 40]), span(0, 1)) },
        shape({ geometry: rect(100, 100), fill: "#000000" }),
      ),
    );

    expect(disc.kind === "path" && disc.contours[0]!.start).toEqual([40, 40]);
    expect(moved(rect(4, 2), [1, 1])).toMatchObject({ kind: "path" });
    expect(moved(polygon([0, 0], [1, 0], [0, 1]), [2, 3])).toEqual({
      kind: "points",
      points: [
        [2, 3],
        [3, 3],
        [2, 4],
      ],
      closed: true,
    });
    expect(isLane(only(model).clip!)).toBe(true);
  });

  test("a box-sized clip on a group that holds an anchored node says its box isn't known yet", () => {
    const card = ref();

    expect(() =>
      made(() =>
        group([
          shape({
            key: "card",
            ref: card,
            geometry: rect(10, 10),
            at: [50, 50],
            fill: "#000000",
          }),
          group(
            { key: "g", clip: (own) => own.rect },
            shape({
              key: "dot",
              geometry: circle(2),
              at: card.center,
              anchor: "top-left",
              fill: "#000000",
            }),
          ),
        ]),
      ),
    ).toThrow(
      'The clip of group() "g" is sized by its box, but shape() "dot" inside it is placed by an anchor',
    );
  });
});

const warnedSVGDrawsBlurAndShadowExactlyAndWarnsOnly = (effect: Effect) => {
  const warnings: Array<SvgWarning> = [];
  emitSvg(
    made(() => shape({ fill: "#000000", key: "a", geometry: rect(4, 4), effects: [effect] })),
    { onWarning: (warning) => warnings.push(warning) },
  );

  return warnings.map((entry) => [entry.severity, entry.message]);
};

describe("effects", () => {
  test("a filter holds the effects in order, over the node's reach and the effects' own", () => {
    const out = emitted(
      made(() =>
        shape({
          geometry: rect(40, 20),
          at: [10, 10],
          fill: "#FF0000",
          effects: [blur(2), shadow({ color: theme.ink, offset: [0, 4], blur: 3, opacity: 0.5 })],
        }),
      ),
    );

    expect(out).toContain(
      '<filter id="f1" filterUnits="userSpaceOnUse" x="-6" y="-2" width="72" height="52" color-interpolation-filters="sRGB"><feGaussianBlur stdDeviation="2"/><feDropShadow dx="0" dy="4" stdDeviation="3" flood-opacity="0.5" flood-color="var(--ink)"/></filter>',
    );
    expect(out).toContain('filter="url(#f1)"');
  });

  test("a filter's region holds a child that turns and grows, wherever its turn takes it", () => {
    const out = emitted(
      made(() =>
        group(
          { effects: [blur(1)] },
          shape({
            geometry: rect(20, 20),
            at: [40, 40],
            fill: "#FF0000",
            rotate: track(0).to(45, span(0, 1)),
            scale: track(1).to(2, span(0, 1)),
          }),
        ),
      ),
    );

    expect(out).toContain('x="17" y="17" width="66" height="66"');
  });

  test("an effect that changes nothing writes no filter", () => {
    const out = emitted(
      made(() =>
        shape({
          geometry: rect(40, 20),
          fill: "#FF0000",
          effects: [blur(0), shadow({ color: "#00000000", blur: 4 })],
        }),
      ),
    );

    expect(out).not.toContain("<filter");
  });

  test("effects come after the clip, on an element around it, and turn with the node's layers", () => {
    const out = emitted(
      made(() =>
        shape({
          geometry: rect(40, 20),
          fill: "#FF0000",
          clip: rect(20, 20),
          rotate: track(0).to(90, span(0, 1)),
          effects: [shadow({ color: "#000000", offset: [2, 2], blur: 2 })],
        }),
      ),
    );

    expect(out).toMatch(
      /<g filter="url\(#f1\)"[^>]*class="a m1"><rect width="40" height="20" fill="#FF0000" clip-path="url\(#c1\)"\/><\/g>/,
    );
    expect(out).toContain('x="-5" y="-5" width="34" height="34"');
  });

  test("a blur that moves animates its filter by SMIL, with a still twin a reduced-motion viewer sees", () => {
    const out = emitted(
      made(() =>
        shape({
          geometry: rect(40, 20),
          fill: "#FF0000",
          effects: [blur(track(8).to(0, span(0, 1), { curve: ease.linear }))],
        }),
      ),
    );

    expect(out).toContain('attributeName="stdDeviation" values="8;0"');
    expect(out).toContain('<filter id="f1s"');
    expect(out).toContain('[filter="url(#f1)"]{filter:url(#f1s)}');
    expect(out).toContain('x="-25" y="-25" width="90" height="70"');
  });

  test("an effect's lengths are checked, and a fixedWidth stroke can't be bounded under one", () => {
    expect(() =>
      made(() => shape({ fill: "#000000", key: "a", geometry: rect(4, 4), effects: [blur(-1)] })),
    ).toThrow('blur on shape() "a" needs a finite length of 0 or more, got -1.');
    expect(() =>
      emitted(
        made(() =>
          shape({
            key: "a",
            geometry: rect(4, 4),
            stroke: { paint: "#000000", fixedWidth: true },
            effects: [blur(1)],
          }),
        ),
      ),
    ).toThrow('"a" has a fixedWidth stroke inside the effects of "a"');
  });

  test("SVG draws blur and shadow exactly, and warns only for a blur under 1.5", () => {
    expect(warnedSVGDrawsBlurAndShadowExactlyAndWarnsOnly(blur(1))).toEqual([
      ["warning", expect.stringContaining("blur under 1.5")],
    ]);
    expect(warnedSVGDrawsBlurAndShadowExactlyAndWarnsOnly(blur(2))).toEqual([]);
    expect(warnedSVGDrawsBlurAndShadowExactlyAndWarnsOnly(blur(0))).toEqual([]);
    expect(
      warnedSVGDrawsBlurAndShadowExactlyAndWarnsOnly(blur(track(4).to(0, span(0, 1)))),
    ).toEqual([["warning", expect.stringContaining("blur under 1.5")]]);
    expect(
      warnedSVGDrawsBlurAndShadowExactlyAndWarnsOnly(
        shadow({ color: "#000000", blur: 3, opacity: 0.5 }),
      ),
    ).toEqual([]);
    expect(
      warnedSVGDrawsBlurAndShadowExactlyAndWarnsOnly(
        shadow({ color: "#000000", blur: 1, opacity: 0.5 }),
      ),
    ).toEqual([["warning", expect.stringContaining("blur under 1.5")]]);
  });
});

const drawnAdjustAndDisplace = (...effects: Array<Effect>) =>
  emitted(made(() => shape({ geometry: rect(40, 20), at: [10, 10], fill: "#FF0000", effects })));

describe("adjust and displace", () => {
  test("adjust writes a primitive per change, in order, and skips what stays", () => {
    const out = drawnAdjustAndDisplace(
      adjust({ saturate: 1.5, hue: 90, brightness: 1.2, contrast: 0.8 }),
    );

    expect(out).toContain(
      '<feColorMatrix type="saturate" values="1.5"/><feColorMatrix type="hueRotate" values="90"/><feComponentTransfer><feFuncR type="linear" slope="1.2"/><feFuncG type="linear" slope="1.2"/><feFuncB type="linear" slope="1.2"/></feComponentTransfer><feComponentTransfer><feFuncR type="linear" slope="0.8" intercept="0.1"/>',
    );
    expect(drawnAdjustAndDisplace(adjust({ hue: 30 }))).toContain(
      '<feColorMatrix type="hueRotate" values="30"/></filter>',
    );
    expect(drawnAdjustAndDisplace(adjust({}))).not.toContain("<filter");
  });

  test("adjust animates its attributes", () => {
    const out = drawnAdjustAndDisplace(
      adjust({
        saturate: track(1).to(0, span(0, 1), { curve: ease.linear }),
        contrast: track(1).to(2, span(0, 1), { curve: ease.linear }),
      }),
    );

    expect(out).toContain('attributeName="values" values="1;0"');
    expect(out).toContain('attributeName="slope" values="1;2"');
    expect(out).toContain('attributeName="intercept" values="0;-0.5"');
    expect(out).toContain('<filter id="f1s"');
  });

  test("displace reads the noise by name, after the effects before it", () => {
    const out = drawnAdjustAndDisplace(
      blur(2),
      displace({ scale: 6, frequency: 0.05, seed: 3, octaves: 2 }),
    );

    expect(out).toContain(
      '<feGaussianBlur result="e0" stdDeviation="2"/><feTurbulence type="fractalNoise" numOctaves="2" seed="3" result="n0" baseFrequency="0.05"/><feDisplacementMap in="e0" in2="n0" xChannelSelector="R" yChannelSelector="G" scale="6"/>',
    );
    expect(drawnAdjustAndDisplace(displace({ scale: 6, frequency: 0.05, seed: 1 }))).toContain(
      '<feDisplacementMap in="SourceGraphic" in2="n0"',
    );
    expect(drawnAdjustAndDisplace(displace({ scale: 0, frequency: 0.05, seed: 1 }))).not.toContain(
      "<filter",
    );
  });

  test("a displacement grows the filter region by its largest scale", () => {
    expect(drawnAdjustAndDisplace(displace({ scale: 10, frequency: 0.05, seed: 1 }))).toContain(
      'x="-1" y="-1" width="62" height="42"',
    );
    expect(
      drawnAdjustAndDisplace(
        displace({ scale: track(0).to(20, span(0, 1)), frequency: 0.05, seed: 1 }),
      ),
    ).toContain('x="-11" y="-11" width="82" height="62"');
  });

  test("they lower to model effects and are checked", () => {
    const node = only(
      made(() =>
        shape({
          geometry: rect(4, 4),
          fill: "#000000",
          effects: [adjust({ hue: 10 }), displace({ scale: 2, frequency: 1, seed: 4 })],
        }),
      ),
    );

    expect(node.effects).toEqual([
      { kind: "adjust", saturate: 1, hue: 10, brightness: 1, contrast: 1 },
      { kind: "displace", scale: 2, frequency: 1, seed: 4, octaves: 1 },
    ]);

    const bad = (effect: Effect) => () =>
      made(() => shape({ key: "a", fill: "#000000", geometry: rect(4, 4), effects: [effect] }));

    expect(bad(adjust({ saturate: -1 }))).toThrow(
      'adjust saturate on shape() "a" needs a finite number of 0 or more, got -1.',
    );
    expect(bad(adjust({ contrast: -0.5 }))).toThrow("adjust contrast");
    expect(bad(adjust({ hue: Infinity }))).toThrow("adjust hue");
    expect(bad(displace({ scale: -1, frequency: 1, seed: 1 }))).toThrow("displace scale");
    expect(bad(displace({ scale: 1, frequency: -1, seed: 1 }))).toThrow("displace frequency");
    expect(bad(displace({ scale: 1, frequency: 1, seed: 1.5 }))).toThrow("displace seed");
    expect(bad(displace({ scale: 1, frequency: 1, seed: 1, octaves: 0 }))).toThrow(
      "displace octaves",
    );
  });
});

const gGradientsClipsAndEffectsBlendBetweenStates = (x: number) =>
  linear({ from: [0, 0], to: [x, 0], stops: ["#000000", "#FFFFFF"] });

describe("morph", () => {
  test("gradients, clips and effects blend between states", () => {
    const model = made(() =>
      morph(
        shape({
          key: "card",
          geometry: rect(40, 20),
          fill: gGradientsClipsAndEffectsBlendBetweenStates(10),
          clip: rect(10, 20),
        }),
        shape({
          key: "card",
          geometry: rect(40, 20),
          fill: gGradientsClipsAndEffectsBlendBetweenStates(40),
          clip: rect(40, 20),
          effects: [shadow({ color: "#000000", blur: 4, opacity: 0.5 })],
        }),
        span(1, 1),
      ),
    );

    const card = only(model);

    if (card.kind !== "shape") {
      throw new Error("a shape");
    }
    expect(card.fill && "kind" in card.fill && card.fill.kind).toBe("lane");
    expect(card.clip && "kind" in card.clip && card.clip.kind).toBe("lane");
    expect(card.effects[0]).toMatchObject({ kind: "shadow", blur: 4, opacity: { kind: "lane" } });

    const shown = card.effects[0]!.kind === "shadow" ? card.effects[0]!.opacity : 0;

    expect(isLane(shown) && [shown.keys[0].value, shown.keys.at(-1)!.value]).toEqual([0, 0.5]);
  });

  test("adjust and displace blend between states, or from nothing", () => {
    const model = made(() =>
      morph(
        shape({ key: "a", geometry: rect(4, 4), fill: "#000000" }),
        shape({
          key: "a",
          geometry: rect(4, 4),
          fill: "#000000",
          effects: [adjust({ saturate: 0 }), displace({ scale: 8, frequency: 0.1, seed: 2 })],
        }),
        span(0, 1),
      ),
    );

    const [tone, warp] = only(model).effects;

    expect(tone).toMatchObject({ kind: "adjust", saturate: { kind: "lane" }, hue: 0 });
    expect(warp).toMatchObject({
      kind: "displace",
      scale: { kind: "lane" },
      seed: 2,
      frequency: 0.1,
    });

    expect(() =>
      made(() =>
        morph(
          shape({
            key: "a",
            geometry: rect(4, 4),
            fill: "#000000",
            effects: [displace({ scale: 1, frequency: 1, seed: 1 })],
          }),
          shape({
            key: "a",
            geometry: rect(4, 4),
            fill: "#000000",
            effects: [displace({ scale: 1, frequency: 1, seed: 2 })],
          }),
          span(0, 1),
        ),
      ),
    ).toThrow("seed or octaves differ");
  });

  test("a gradient fades in from a clear color, a color blends into a gradient, and two kinds of effect don't", () => {
    const g = linear({ from: [0, 0], to: [10, 0], stops: ["#000000", "#FFFFFF"] });

    const model = made(() =>
      morph(
        shape({ fill: "#00000000", key: "a", geometry: rect(4, 4) }),
        shape({ key: "a", geometry: rect(4, 4), fill: g }),
        span(0, 1),
      ),
    );

    const a = only(model);

    expect(
      a.kind === "shape" && a.fill !== undefined && isLane(a.fill) && a.fill.keys[0].value,
    ).toMatchObject({
      stops: [{ color: [0, 0, 0, 0] }, { color: [0, 0, 0, 0] }],
    });

    expect(() =>
      made(() =>
        morph(
          shape({ key: "a", geometry: rect(4, 4), fill: "#FF0000" }),
          shape({ key: "a", geometry: rect(4, 4), fill: g }),
          span(0, 1),
        ),
      ),
    ).not.toThrow();
    expect(() =>
      made(() =>
        morph(
          shape({ fill: "#000000", key: "a", geometry: rect(4, 4), effects: [blur(2)] }),
          shape({
            fill: "#000000",
            key: "a",
            geometry: rect(4, 4),
            effects: [shadow({ color: "#000000" })],
          }),
          span(0, 1),
        ),
      ),
    ).toThrow('can\'t blend the effects of shape() "a"');
  });
});

describe("subtract", () => {
  test("cuts holes inside the base as one even-odd path, and drops cuts that miss it", () => {
    const ring = subtract(circle(20), circle(10), polygon([12, -2], [16, -2], [14, 2]));

    expect(ring.kind === "path" && ring.rule).toBe("evenodd");
    expect(ring.kind === "path" && ring.contours.length).toBe(3);
    expect(subtract(rect(10, 10), polygon([50, 50], [60, 50], [55, 60]))).toMatchObject({
      contours: [{}],
    });
  });

  test("a hole in a hole already cut keeps cutting, and anything a single even-odd path would draw wrong is an error", () => {
    const card = subtract(rect(100, 40), polygon([10, 10], [20, 10], [15, 20]));

    expect(subtract(card, polygon([60, 10], [80, 10], [70, 30]))).toMatchObject({
      contours: [{}, {}, {}],
    });
    expect(() => subtract(rect(10, 10), rect(20, 5))).toThrow("crosses or touches the base's edge");
    expect(() => subtract(rect(10, 10), rect(10, 10))).toThrow("crosses or touches");
    expect(() =>
      subtract(
        rect(40, 40),
        polygon([5, 5], [20, 5], [20, 20]),
        polygon([10, 6], [25, 6], [25, 30]),
      ),
    ).toThrow("overlaps or touches cut 1");
    expect(() => subtract(rect(10, 10), circle(50))).toThrow("covers the whole base");
    expect(() => subtract(polygon([0, 0], [10, 10], [10, 0], [0, 10]), circle(1))).toThrow(
      "never crosses itself",
    );
  });
});

const cardAMorphBlendsAShadowSColorBetweenStates = (color: "#000000" | "#ff0000") =>
  shape({
    key: "c",
    geometry: rect(20, 20),
    fill: "#ffffff",
    effects: [shadow({ color, blur: 4 })],
  });

describe("one stroke, colors that move", () => {
  test("a container's stroke is the same stroke a shape takes, width track and all", () => {
    const model = made(() =>
      stack(
        {
          key: "card",
          padding: 4,
          fill: "#ffffff",
          stroke: { paint: "#000000", width: track(1).to(4, span(0, 1)) },
        },
        shape({ geometry: rect(10, 10), fill: "#ff0000" }),
      ),
    );

    const card = only(model);
    const back = card.kind === "group" ? card.children[0] : undefined;

    expect(back?.kind === "shape" && isLane(back.stroke!.width)).toBe(true);
  });

  test("a shadow's color can move like its other values", () => {
    const model = made(() =>
      shape({
        geometry: rect(20, 20),
        fill: "#ffffff",
        effects: [
          shadow({ color: track<`#${string}`>("#000000").to("#ff0000", span(0, 1)), blur: 4 }),
        ],
      }),
    );

    const node = only(model);
    const [effect] = node.effects;

    expect(effect?.kind === "shadow" && isLane(effect.color)).toBe(true);
    expect(emitted(model)).toContain("flood-color");
  });

  test("a morph blends a shadow's color between states", () => {
    const model = made(() =>
      morph(
        cardAMorphBlendsAShadowSColorBetweenStates("#000000"),
        cardAMorphBlendsAShadowSColorBetweenStates("#ff0000"),
        span(0, 1),
      ),
    );
    const [effect] = only(model).effects;

    expect(effect?.kind === "shadow" && isLane(effect.color)).toBe(true);
  });
});
