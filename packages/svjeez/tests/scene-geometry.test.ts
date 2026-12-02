import { describe, expect, test } from "bun:test";
import {
  arc,
  circle,
  ease,
  ellipse,
  group,
  line,
  path,
  picture,
  polygon,
  rect,
  sampled,
  scene,
  sequence,
  shape,
  span,
  track,
} from "svjeez";
import type { SceneElement, Vec } from "svjeez";
import { emitSvg, isLane } from "svjeez/render";
import type { Model, SvgWarning } from "svjeez/render";

const made = (build: () => SceneElement, duration = 4): Model.Scene =>
  scene({ size: [200, 100], duration, title: "Test" }, build);

const only = (model: Model.Scene): Model.SceneNode => model.root.children[0]!;

const shapeOf = (model: Model.Scene): Model.ShapeNode => {
  const node = only(model);

  if (node.kind !== "shape") {
    throw new Error(`expected a shape, got a ${node.kind}`);
  }

  return node;
};

const geometryLane = (model: Model.Scene): Model.Lane<Model.Geometry> => {
  const { geometry } = shapeOf(model);

  if (!isLane(geometry)) {
    throw new Error("expected a geometry lane");
  }

  return geometry;
};

const structure = (geometry: Model.Geometry): string =>
  geometry.kind === "path"
    ? geometry.contours.map((c) => `${c.curves.length}${c.closed ? "z" : ""}`).join(",")
    : geometry.kind;

const body = (build: () => SceneElement, duration = 4): string =>
  emitSvg(made(build, duration)).split("</style>").at(-1)!;

const css = (build: () => SceneElement): string => emitSvg(made(build)).split("</style>")[0]!;

const morphs = (out: string): Array<string> =>
  /attributeName="d" values="([^"]*)"/.exec(out)?.[1]?.split(";") ?? [];

const commands = (d: string): string => d.replaceAll(/[^A-Za-z]/g, "");

const ends = (d: string): [number, number] => {
  const at: [number, number] = [0, 0];

  for (const [, command, list] of d.matchAll(/([A-Za-z])([^A-Za-z]*)/g)) {
    const numbers = (list!.match(/-?[\d.]+/g) ?? []).map(Number);

    if (command === "M") {
      [at[0], at[1]] = [numbers[0]!, numbers[1]!];
    } else if (command === "c" || command === "l") {
      [at[0], at[1]] = [at[0] + numbers.at(-2)!, at[1] + numbers.at(-1)!];
    }
  }

  return at;
};

describe("animated geometry", () => {
  test("keys of one parametric kind stay that kind, and the box and origin are the first key's", () => {
    const model = made(() =>
      shape({
        fill: "#000000",
        geometry: track(rect(10, 10)).to(rect(40, 20, { radius: 4 }), span(0, 1)),
      }),
    );

    const lane = geometryLane(model);

    expect(lane.keys.map((key) => key.value.kind)).toEqual(["rect", "rect", "rect"]);
    expect(lane.keys[1].value).toEqual({ kind: "rect", size: [40, 20], radius: [4, 4, 4, 4] });
    expect(shapeOf(model).box).toEqual({ x: 0, y: 0, width: 10, height: 10 });
    expect(shapeOf(model).origin).toEqual([5, 5]);
  });

  test("any other pair of kinds becomes paths with the same contours and curve counts", () => {
    const lane = geometryLane(
      made(() =>
        shape({
          fill: "#000000",
          geometry: track(rect(20, 20))
            .to(ellipse(10, 6), span(0, 1))
            .to(path.parse("M0 0L10 0L5 8Z M20 0L30 0L25 8Z"), span(1, 1)),
        }),
      ),
    );

    const shapes = new Set(lane.keys.map((key) => structure(key.value)));

    expect(lane.keys.every((key) => key.value.kind === "path")).toBe(true);
    expect([...shapes]).toHaveLength(1);
  });

  test("polygons blend by point when they have as many points, and match as paths when not", () => {
    const tri = polygon([0, 0], [10, 0], [5, 8]);

    const same = geometryLane(
      made(() =>
        shape({
          fill: "#000000",
          geometry: track(tri).to(polygon([0, 0], [20, 0], [10, 16]), span(0, 1)),
        }),
      ),
    );

    const other = geometryLane(
      made(() =>
        shape({
          fill: "#000000",
          geometry: track(tri).to(polygon([0, 0], [10, 0], [10, 10], [0, 10]), span(0, 1)),
        }),
      ),
    );

    expect(same.keys[0].value.kind).toBe("points");
    expect(other.keys[0].value.kind).toBe("path");
  });

  test("a contour closed in one key and open in another is open in all", () => {
    const lane = geometryLane(
      made(() =>
        shape({
          fill: "#000000",
          geometry: track(rect(20, 20)).to(line([0, 0], [20, 20]), span(0, 1)),
        }),
      ),
    );

    expect(
      lane.keys.every((key) => key.value.kind === "path" && !key.value.contours[0]!.closed),
    ).toBe(true);
  });

  test("a nonzero and an evenodd path can't blend", () => {
    const evenodd: Model.Geometry = {
      kind: "path",
      rule: "evenodd",
      contours: [
        {
          start: [0, 0],
          curves: [
            [
              [0, 0],
              [1, 0],
              [1, 0],
            ],
          ],
          closed: false,
        },
      ],
    };

    expect(() =>
      made(() =>
        shape({
          fill: "#000000",
          geometry: track(path.parse("M0 0L2 0L2 2Z")).to(evenodd, span(0, 1)),
        }),
      ),
    ).toThrow("morphs between a shape with holes cut by subtract() and one without");
  });

  test("a cut inside a transition stops at the geometry between, by parameter", () => {
    const lane = geometryLane(
      made(() =>
        shape({
          fill: "#000000",
          geometry: track(arc({ radius: 10, sweep: 0 }))
            .to(arc({ radius: 10, sweep: 200 }), span(0, 2), { curve: ease.linear })
            .repeat({ until: 3 }),
        }),
      ),
    );

    expect(lane.keys.map((key) => key.value)).toContainEqual({
      kind: "arc",
      radius: 10,
      start: 0,
      sweep: 100,
    });
  });

  test("a looped morph inside a sequence is rotated with a real geometry at the seam", () => {
    const lane = geometryLane(
      made(() =>
        sequence(
          { when: span(0.5) },
          shape({
            fill: "#000000",
            geometry: track(rect(10, 10))
              .to(rect(30, 10), span(0, 1), { curve: ease.linear })
              .to(rect(10, 10), span(1, 1), { curve: ease.linear })
              .loop(2),
          }),
        ),
      ),
    );

    expect(lane.keys[0].value).toEqual({ kind: "rect", size: [20, 10], radius: [0, 0, 0, 0] });
  });

  test("SVG draws a moving geometry as one path whose d animates through SMIL, with the same commands in every key", () => {
    const out = body(() =>
      shape({
        geometry: track(rect(10, 10)).to(circle(20), span(0, 1)),
        at: [50, 50],
        fill: "#FF0000",
      }),
    );

    const values = morphs(out);

    expect(out).toContain('<path d="M');
    expect(values.length).toBeGreaterThan(1);
    expect(new Set(values.map(commands)).size).toBe(1);
  });

  test("an unstroked radius is a CSS scale of the widest circle, around its center", () => {
    const out = emitSvg(
      made(() => shape({ geometry: track(circle(4)).to(circle(20), span(0, 1)), fill: "#FF0000" })),
    );

    expect(out).toContain('<circle r="20" fill="#FF0000" class="a m1 fb"/>');
    expect(out).toContain("scale:0.2");
    expect(out).not.toContain("<animate");
  });

  test("a stroked radius animates r, since a scale would scale the stroke too", () => {
    const out = body(() =>
      shape({
        geometry: track(circle(4)).to(circle(20), span(0, 1)),
        stroke: { paint: "#FF0000" },
      }),
    );

    expect(out).toContain('attributeName="r" values="4;20"');
    expect(out).not.toContain('attributeName="d"');
  });

  test("a stroked rect animates its own width, height and radius, and only those that change", () => {
    const out = body(() =>
      shape({
        geometry: track(rect(10, 10, { radius: 2 })).to(rect(40, 10, { radius: 4 }), span(0, 1)),
        stroke: { paint: "#FF0000" },
      }),
    );

    expect(out).toContain('<rect width="40" height="10" rx="4"');
    expect(out).toContain('attributeName="width"');
    expect(out).toContain('attributeName="rx"');
    expect(out).not.toContain('attributeName="height"');
    expect(out).not.toContain('attributeName="d"');
  });

  test("a line with one moving end animates that end, and one with more moves d", () => {
    const one = body(() =>
      shape({
        geometry: track(line([0, 0], [10, 0])).to(line([0, 0], [30, 0]), span(0, 1)),
        stroke: { paint: "#FF0000" },
      }),
    );

    const both = morphs(
      body(() =>
        shape({
          geometry: track(line([0, 0], [10, 0])).to(line([5, 5], [30, 20]), span(0, 1)),
          stroke: { paint: "#FF0000" },
        }),
      ),
    );

    expect(one).toContain('attributeName="x2" values="10;30"');
    expect(both.map(commands)).toEqual(["Ml", "Ml"]);
  });

  test("a geometry that only moves is drawn still, with a CSS translate", () => {
    const style = emitSvg(
      made(() =>
        shape({
          geometry: track(polygon([0, 0], [10, 0], [5, 8])).to(
            polygon([20, 10], [30, 10], [25, 18]),
            span(0, 1),
          ),
          stroke: { paint: "#FF0000" },
        }),
      ),
    );

    expect(style).toContain('<polygon points="0 0 10 0 5 8"');
    expect(style).toContain("translate:20px 10px");
    expect(style).not.toContain("<animate");
  });

  test("an arc on one circle is its widest arc, opened and turned by a CSS dash", () => {
    const style = css(() =>
      shape({
        geometry: track(arc({ radius: 40, start: 0, sweep: 90 })).to(
          arc({ radius: 40, start: 90, sweep: 180 }),
          span(0, 1),
        ),
        stroke: { paint: "#FF0000", width: 2 },
      }),
    );

    const out = body(() =>
      shape({
        geometry: track(arc({ radius: 40, start: 0, sweep: 90 })).to(
          arc({ radius: 40, start: 90, sweep: 180 }),
          span(0, 1),
        ),
        stroke: { paint: "#FF0000", width: 2 },
      }),
    );

    expect(out).toContain('<path d="M40 0A40 40 0 1 1 0 -40"');
    expect(out).not.toContain("<animate");
    expect(style).toContain("stroke-dasharray:0.333 2;stroke-dashoffset:0");
    expect(style).toContain("stroke-dasharray:0.667 2;stroke-dashoffset:-0.333");
    expect(style).not.toContain("visibility");
  });

  test("a dashed arc with round caps keeps its dot at no length, as a still arc of no sweep draws one", () => {
    const style = css(() =>
      shape({
        geometry: track(arc({ radius: 40, sweep: 0 })).to(
          arc({ radius: 40, sweep: 300 }),
          span(0, 1),
        ),
        stroke: { paint: "#FF0000", width: 2, cap: "round" },
      }),
    );

    expect(style).toContain("stroke-dasharray:0 2;stroke-dashoffset:0");
    expect(style).not.toContain("visibility");
  });

  test("a sweep that changes direction can't be one dash, so it moves d", () => {
    const values = morphs(
      body(() =>
        shape({
          geometry: track(arc({ radius: 40, sweep: -90 })).to(
            arc({ radius: 40, sweep: 90 }),
            span(0, 1),
          ),
          stroke: { paint: "#FF0000" },
        }),
      ),
    );

    expect(values.length).toBeGreaterThan(2);
  });

  test("an arc whose path moves stays on its circle between keys, not on a blend between two paths", () => {
    const values = morphs(
      body(() =>
        shape({
          geometry: track(arc({ radius: 40, sweep: 10 })).to(
            arc({ radius: 40, sweep: 350 }),
            span(0, 2),
          ),
          stroke: { paint: "#FF0000", width: 2, dash: [4, 4] },
        }),
      ),
    );

    expect(values.length).toBeGreaterThan(10);
    expect(new Set(values.map(commands)).size).toBe(1);

    for (const d of values) {
      const [x, y] = ends(d);

      expect(Math.hypot(x, y)).toBeCloseTo(40, 1);
    }
  });

  test("an ease in steps is written as cuts, since SMIL can't blend path data in steps", () => {
    const out = body(() =>
      shape({
        geometry: track(rect(10, 10)).to(circle(10), span(0, 1), { curve: ease.steps(3) }),
        fill: "#FF0000",
      }),
    );

    expect(morphs(out)).toHaveLength(4);
    expect(out).toContain('calcMode="discrete"');
  });
});

describe("strokes, scales and trims", () => {
  test("an animated stroke width is a CSS lane", () => {
    const style = css(() =>
      shape({
        geometry: circle(10),
        stroke: { paint: "#FF0000", width: track(2).to(8, span(0, 1)) },
      }),
    );

    expect(style).toContain("stroke-width:2");
    expect(style).toContain("stroke-width:8");
  });

  test("a scale that differs across and down writes both into one CSS scale", () => {
    const style = css(() =>
      shape({
        geometry: rect(10, 10),
        scale: track<Vec>([1, 1]).to([2, 0.5], span(0, 1)),
        fill: "#FF0000",
      }),
    );

    expect(style).toContain("scale:1 1");
    expect(style).toContain("scale:2 0.5");
  });

  test("a trim whose start moves writes the dash, and hides at no length", () => {
    const style = css(() =>
      shape({
        geometry: circle(10),
        stroke: { paint: "#FF0000", width: 3, cap: "round" },
        trim: track<Vec>([0, 0]).to([0.2, 0.7], span(0, 1)).to([1, 1], span(2, 1)),
      }),
    );

    expect(style).toContain("stroke-dasharray:0 2;stroke-dashoffset:0;visibility:hidden");
    expect(style).toContain("stroke-dasharray:0.5 2;stroke-dashoffset:-0.2;visibility:visible");
    expect(style).toContain("stroke-dasharray:0 2;stroke-dashoffset:-1;visibility:hidden");
  });

  test("a static trim with no length draws no stroke, so a round cap leaves no dot", () => {
    expect(
      body(() =>
        shape({
          geometry: circle(10),
          stroke: { paint: "#FF0000", cap: "round" },
          trim: [0.5, 0.5],
        }),
      ),
    ).toContain('<circle r="10" fill="none"/>');
  });

  test("a moving trim with a butt cap needs no visibility, so a filled shape stays one element", () => {
    const style = css(() =>
      shape({
        geometry: rect(10, 10),
        fill: "#00FF00",
        stroke: { paint: "#FF0000" },
        trim: track<Vec>([0, 0]).to([0, 1], span(0, 1)),
      }),
    );

    expect(style).toContain("stroke-dashoffset:1}");
    expect(style).not.toContain("visibility");
  });

  test("a moving trim on a filled shape strokes an element of its own when its caps must hide, so hiding them keeps the fill", () => {
    const out = body(() =>
      shape({
        geometry: rect(10, 10),
        at: [5, 5],
        anchor: "top-left",
        fill: "#00FF00",
        stroke: { paint: "#FF0000", cap: "round" },
        trim: track<Vec>([0, 0]).to([0, 1], span(0, 1)),
      }),
    );

    expect(out).toMatch(
      /<g transform="translate\(5\.5 5\.5\)">\s*<rect width="10" height="10" fill="#00FF00"\/>\s*<rect width="10" height="10" fill="none" stroke="#FF0000" stroke-linecap="round"/,
    );
  });

  test("an opacity cut over a moving trim writes opacity, so the trim's own visibility can't show through", () => {
    const style = css(() =>
      group(
        { opacity: track(0).set(1, span(1)).set(0, span(3)) },
        shape({
          geometry: circle(10),
          stroke: { paint: "#FF0000", cap: "round" },
          trim: track<Vec>([0, 0]).to([0, 1], span(0, 1)),
        }),
      ),
    );

    expect(style).toContain("opacity:0");
    expect(style).not.toContain("visibility:hidden;}");
  });
});

describe("a dash under a trim", () => {
  test("a still trim keeps the dashes inside it, each cut at its ends, as one dash array", () => {
    const out = body(() =>
      shape({
        geometry: line([0, 0], [100, 0]),
        stroke: { paint: "#000000", width: 2, dash: [10, 5] },
        trim: [0.12, 0.5],
      }),
    );

    expect(out).toContain('stroke-dasharray="10 5 10 5 5 101" stroke-dashoffset="-15"');
    expect(out).not.toContain("pathLength");
  });

  test("a dash of no length is a dot where it lies, and a trim that keeps no dash draws no stroke", () => {
    expect(
      body(() =>
        shape({
          geometry: line([0, 0], [100, 0]),
          stroke: { paint: "#000000", cap: "round", dash: [0, 10] },
          trim: [0.15, 0.4],
        }),
      ),
    ).toContain('stroke-dasharray="0 10 0 10 0 101" stroke-dashoffset="-20"');
    expect(
      body(() =>
        shape({
          geometry: line([0, 0], [100, 0]),
          fill: "#00FF00",
          stroke: { paint: "#000000", dash: [10, 20] },
          trim: [0.11, 0.29],
        }),
      ),
    ).not.toContain("stroke=");
  });

  test("a moving trim masks the dashed stroke with the trimmed one, and leaves the fill whole", () => {
    const model = made(() =>
      shape({
        key: "ring",
        geometry: circle(10),
        at: [50, 50],
        anchor: "top-left",
        fill: "#00FF00",
        stroke: { paint: "#000000", width: 2, dash: [4, 2], cap: "round" },
        trim: track<Vec>([0, 0]).to([0, 1], span(0, 2)),
      }),
    );

    const warnings: Array<SvgWarning> = [];
    const out = emitSvg(model, { onWarning: (warning) => warnings.push(warning) });

    expect(out).toMatch(
      /<mask id="m\d*"[^>]*>\s*<circle r="10" fill="none" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round"/,
    );
    expect(out).toMatch(/<circle r="10" fill="#00FF00"\/>/);
    expect(out).toMatch(
      /<circle r="10" fill="none" stroke="#000000" stroke-width="2" stroke-linecap="round" stroke-dasharray="4 2" mask="url\(#m\d*\)"/,
    );
    expect(warnings).toEqual([
      expect.objectContaining({
        key: "ring",
        severity: "warning",
        message: expect.stringContaining("dashed stroke trimmed while it moves"),
      }),
    ]);
  });

  test("with butt caps a moving trim over a dash is exact", () => {
    const model = made(() =>
      shape({
        geometry: circle(10),
        stroke: { paint: "#000000", dash: [4, 2] },
        trim: track<Vec>([0, 0]).to([0, 1], span(0, 2)),
      }),
    );

    const warnings: Array<SvgWarning> = [];
    emitSvg(model, { onWarning: (warning) => warnings.push(warning) });
    expect(warnings).toEqual([]);
  });
});

describe("images", () => {
  const pic = picture.from('<svg xmlns="http://www.w3.org/2000/svg" width="40" height="20"/>');

  test("an image fills a frame of its own, keeping its ratio when given one side", () => {
    const model = made(() => picture({ src: pic, at: [10, 10], anchor: "top-left", width: 80 }));
    const node = only(model);

    expect(node).toMatchObject({
      kind: "picture",
      size: [80, 40],
      box: { x: 0, y: 0, width: 80, height: 40 },
    });
    expect(emitSvg(model)).toContain(
      '<image x="10" y="10" width="80" height="40" preserveAspectRatio="none" href="data:image/svg+xml,',
    );
  });
});

const usesRepeatedDrawingsAreShared = (out: string): Array<string> =>
  out.match(/<use href="#[^"]+"[^>]*>/g) ?? [];

describe("repeated drawings are shared", () => {
  const wing = polygon(
    ...Array.from(
      { length: 80 },
      (_, i) => [Math.cos(i) * 30 + 40, Math.sin(i * 2) * 30 + 40] as const,
    ),
  );

  test("the same still drawing at several places is written once and used at each", () => {
    const out = emitSvg(
      made(() =>
        group([
          shape({ geometry: wing, fill: "#FF0000", at: [0, 0], anchor: "top-left" }),
          shape({ geometry: wing, fill: "#FF0000", at: [100, 0], anchor: "top-left" }),
          shape({ geometry: wing, fill: "#FF0000", at: [0, 100], anchor: "top-left" }),
        ]),
      ),
    );

    const [defs, body] = out.split("</defs>");

    expect(defs).toContain("<defs>");
    expect(defs!.match(/<polygon/g)).toHaveLength(1);
    expect(body).not.toContain("<polygon");
    expect(usesRepeatedDrawingsAreShared(body!)).toHaveLength(3);
    expect(out).toMatch(/<use href="#u\d+"/);
  });

  test("a group of shapes drawn at different offsets is shared as one group", () => {
    const out = emitSvg(
      made(() =>
        group(
          [10, 100, 200].map((x) =>
            group({ key: String(x), at: [x, 0] }, [
              shape({ geometry: wing, fill: "#FF0000" }),
              shape({ geometry: wing, fill: "#00FF00", at: [50, 50], anchor: "top-left" }),
            ]),
          ),
        ),
      ),
    );

    expect(out.match(/<polygon/g)).toHaveLength(2);
    expect(out.match(/<g id="u\d+">/g)).toHaveLength(1);
    expect(out.match(/<use transform="translate\(\d+ 0\)" href="#u1"\/>/g)).toHaveLength(3);
  });

  test("a drawing that moves is shared, and each copy keeps its own motion", () => {
    const out = emitSvg(
      made(() =>
        group([
          shape({ geometry: wing, fill: "#FF0000", rotate: track(0).to(90, span(0, 1)) }),
          shape({
            geometry: wing,
            fill: "#FF0000",
            rotate: track(0).to(90, span(0, 1)),
            at: [100, 0],
            anchor: "top-left",
          }),
          shape({
            geometry: wing,
            fill: "#FF0000",
            rotate: track(0).to(90, span(0, 1)),
            at: [0, 100],
            anchor: "top-left",
          }),
        ]),
      ),
    );

    expect(out.match(/<polygon/g)).toHaveLength(1);
    expect(usesRepeatedDrawingsAreShared(out)).toHaveLength(3);
    expect(usesRepeatedDrawingsAreShared(out).every((use) => use.includes('class="a m1"'))).toBe(
      true,
    );
  });

  test("a tiny drawing is not shared: it has to save at least 64 bytes", () => {
    const out = emitSvg(
      made(() =>
        group([
          shape({ geometry: circle(4), fill: "#FF0000", at: [0, 0], anchor: "top-left" }),
          shape({ geometry: circle(4), fill: "#FF0000", at: [50, 0], anchor: "top-left" }),
        ]),
      ),
    );

    expect(out.match(/<circle/g)).toHaveLength(2);
    expect(usesRepeatedDrawingsAreShared(out)).toHaveLength(0);
  });

  test("sources: true shares nothing, so every node keeps its own element", () => {
    const model = made(() =>
      group([
        shape({ geometry: wing, fill: "#FF0000", at: [0, 0], anchor: "top-left" }),
        shape({ geometry: wing, fill: "#FF0000", at: [100, 0], anchor: "top-left" }),
        shape({ geometry: wing, fill: "#FF0000", at: [0, 100], anchor: "top-left" }),
      ]),
    );

    const out = emitSvg(model, { sources: true });

    expect(out.match(/<polygon/g)).toHaveLength(3);
    expect(usesRepeatedDrawingsAreShared(out)).toHaveLength(0);
  });
});

describe("sampled", () => {
  test("sampled keeps two keys for a straight line and cuts at a jump", () => {
    const linear = only(
      made(() =>
        shape({
          fill: "#000000",
          geometry: circle(4),
          rotate: sampled((t) => t * 90, span(0, 2), { tolerance: 0.1 }),
        }),
      ),
    );

    const stepped = only(
      made(() =>
        shape({
          fill: "#000000",
          geometry: circle(4),
          rotate: sampled((t) => (t < 1 ? 0 : 90), span(0, 2), { tolerance: 0.1 }),
        }),
      ),
    );

    const rotate = linear.layers[0]!.rotate;
    const jumped = stepped.layers[0]!.rotate;

    expect(isLane(rotate) && rotate.keys.map((key) => [key.t, key.value])).toEqual([
      [0, 0],
      [2, 180],
      [4, 180],
    ]);
    expect(isLane(jumped) && jumped.keys.some((key) => key.ease?.kind === "steps")).toBe(true);
  });

  test("sampled geometry keeps its kind", () => {
    const lane = geometryLane(
      made(() =>
        shape({
          geometry: sampled((t) => arc({ radius: 10, sweep: 30 + 300 * t * t }), span(0, 1), {
            tolerance: 0.2,
          }),
          stroke: { paint: "#FF0000" },
        }),
      ),
    );

    expect(lane.keys.every((key) => key.value.kind === "arc")).toBe(true);
    expect(lane.keys.length).toBeGreaterThan(3);
  });

  test("sampled tracks in a layer each simplify with their own tolerance", () => {
    const node = only(
      made(() =>
        shape({
          fill: "#000000",
          geometry: circle(4),
          motion: {
            offset: sampled((t): Vec => [t * 10, 0], span(0, 1), { tolerance: 0.1 }),
            opacity: sampled((t) => 1 - t / 2, span(0, 1), { tolerance: 0.01 }),
          },
        }),
      ),
    );

    const [layer] = node.layers;

    expect(isLane(layer!.offset) && layer!.offset.keys[1].value).toEqual([10, 0]);
    expect(isLane(layer!.opacity) && layer!.opacity.keys[1].value).toBe(0.5);
  });

  test("sampled throws on a geometry that changes its structure", () => {
    expect(() =>
      sampled((t) => (t < 0.5 ? rect(1, 1) : circle(1)), span(0, 1), { tolerance: 0.1 }),
    ).toThrow("doesn't match the first sample");
  });
});

const caughtRectCircleAndEllipseTakeNumbersAndPointAt = (
  attempt: () => ReturnType<typeof rect>,
): string => {
  try {
    attempt();
  } catch (error) {
    return String(error instanceof Error ? error.stack : error);
  }

  return "";
};

describe("animated sizes", () => {
  test("rect, circle and ellipse take numbers and point at track(rect(...)) for animation", () => {
    const wide = track(10).to(50, span(0, 1));

    const messages = [
      // @ts-expect-error a track is not a number
      caughtRectCircleAndEllipseTakeNumbersAndPointAt(() => rect(wide, 10)),
      // @ts-expect-error a track is not a number
      caughtRectCircleAndEllipseTakeNumbersAndPointAt(() => circle(wide)),
      // @ts-expect-error a track is not a number
      caughtRectCircleAndEllipseTakeNumbersAndPointAt(() => ellipse(5, wide)),
    ];

    for (const message of messages) {
      expect(message).toContain("takes plain numbers");
      expect(message).not.toContain("[object Object]");
      expect(message).toContain("track(");
    }
  });
});
