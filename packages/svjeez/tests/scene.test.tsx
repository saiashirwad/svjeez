import { describe, expect, test } from "bun:test";
import {
  Group,
  Sequence,
  Shape,
  arc,
  circle,
  ease,
  enter,
  mix,
  path,
  rect,
  sampled,
  scene,
  span,
  tokens,
  track,
} from "svjeez";
import type { SceneElement, Track, Vec, Layer, Layers } from "svjeez";

import { isLane, isScene, placements, svg, SceneError } from "svjeez/tools";
import type { Model } from "svjeez/tools";

import { restyle } from "svjeez/page";
import { diagnose, FEATURES } from "../src/model/backend";

const theme = tokens({ light: { ink: "#111111" }, dark: { ink: "#EEEEEE" } });

const made = (build: () => SceneElement, duration = 4): Model.Scene =>
  scene({ size: [200, 100], duration, title: "Test" }, build);

const only = (model: Model.Scene): Model.SceneNode => model.root.children[0]!;

describe("lowering", () => {
  test("a node is keyed by its place, its key or its ref, under its parent", () => {
    const model = made(() => (
      <Group>
        <Shape fill="#000000" geometry={circle(4)} />
        <Group key="card">
          <Shape fill="#000000" key="title" geometry={rect(10, 4)} />
          <Shape fill="#000000" geometry={rect(10, 4)} />
        </Group>
      </Group>
    ));

    const [dot, card] = model.root.children;

    expect(dot!.key).toBe("#0");
    expect(card?.kind === "group" && card.children.map((child) => child.key)).toEqual([
      "card/title",
      "card/#1",
    ]);
  });

  test("two siblings with one key throw", () => {
    expect(() =>
      made(() => (
        <Group>
          <Shape fill="#000000" key="a" geometry={circle(4)} />
          <Shape fill="#000000" key="a" geometry={circle(4)} />
        </Group>
      )),
    ).toThrow('Two nodes are both keyed "a"');
  });

  test("boxes are measured in the node's own frame, and a group covers its children where they rest", () => {
    const model = made(() => (
      <Group offset={[50, 50]}>
        <Shape fill="#000000" geometry={rect(20, 10)} at={[5, 5]} />
        <Shape
          fill="#000000"
          geometry={circle(4)}
          anchor="center"
          at={track([40, 0]).to([90, 0], span(0, 1))}
        />
        <Shape
          fill="#000000"
          geometry={path().moveTo([0, 0]).curveTo([0, 40], [30, 40], [30, 0])}
        />
      </Group>
    ));

    const group = only(model);

    expect(group.box).toEqual({ x: 0, y: -4, width: 44, height: 34 });
    expect(group.kind === "group" && group.children[2]!.box).toEqual({
      x: 0,
      y: 0,
      width: 30,
      height: 30,
    });
    expect(group.origin).toEqual([22, 13]);
  });

  test("an arc's box is its whole circle's, so it turns around the center", () => {
    const ring = only(
      made(() => <Shape fill="#000000" geometry={arc({ radius: 10, sweep: 90 })} />),
    );

    expect(ring.origin).toEqual([0, 0]);
  });

  test("a track inside a sequence lands on the scene's clock", () => {
    const node = only(
      made(() => (
        <Sequence when={span(1)}>
          <Shape
            fill="#000000"
            geometry={circle(4)}
            opacity={track(0).to(1, span(0.5, 1), { curve: ease.linear })}
          />
        </Sequence>
      )),
    );

    const [layer] = node.layers;
    const opacity = layer!.opacity;

    expect(isLane(opacity) && opacity.keys.map((key) => [key.t, key.value])).toEqual([
      [0, 0],
      [1.5, 0],
      [2.5, 1],
      [4, 1],
    ]);
    expect(isLane(opacity) && opacity.keys[2]!.ease).toEqual(ease.linear);
  });

  test("a track that never changes is a plain value, and a layer that changes nothing is left out", () => {
    const node = only(
      made(() => (
        <Shape fill="#000000" geometry={circle(4)} opacity={track(1)} motion={{ rotate: 0 }} />
      )),
    );

    expect(node.layers).toEqual([]);
  });

  test("a loop's period is snapped to divide the scene", () => {
    const node = only(
      made(
        () => (
          <Shape
            fill="#000000"
            geometry={circle(4)}
            rotate={track(0).to(360, span(0, 1.5), { curve: ease.linear }).loop(1.5)}
          />
        ),
        4,
      ),
    );

    const rotate = node.layers[0]!.rotate;

    expect(isLane(rotate) && rotate.period).toBeCloseTo(4 / 3);
  });

  test("a track that outruns its sequence names it", () => {
    expect(() =>
      made(() => (
        <Sequence when={span(1, 1)}>
          <Shape fill="#000000" geometry={circle(4)} opacity={track(0).to(1, span(0.5, 1))} />
        </Sequence>
      )),
    ).toThrow("past the 1s <Sequence when={span(1, 1)}>");
  });

  test("tokens the scene uses are declared with both values", () => {
    const model = made(() => <Shape geometry={circle(4)} fill={theme.ink} />);

    expect(model.tokens.ink).toEqual({
      light: [17 / 255, 17 / 255, 17 / 255, 1],
      dark: [238 / 255, 238 / 255, 238 / 255, 1],
    });
    expect(only(model).kind === "shape" && only(model)).toMatchObject({
      fill: { kind: "token", name: "ink" },
    });
  });
});

const bodyTheSVGBackend = (build: () => SceneElement): string =>
  svg.emit(made(build)).split("</style>").at(-1)!;

const buildAGroupWithNothingOfItsOwnWritesNo = () => (
  <Group>
    <Group key="row">
      <Shape fill="#000000" geometry={circle(4)} />
      <Shape fill="#000000" geometry={circle(4)} anchor="center" at={[10, 0]} />
    </Group>
  </Group>
);

describe("the SVG backend", () => {
  test("nothing is inherited: a shape with no fill says so", () => {
    expect(
      bodyTheSVGBackend(() => <Shape geometry={circle(4)} stroke={{ paint: "#FF0000" }} />),
    ).toContain('<circle r="4" fill="none" stroke="#FF0000"/>');
  });

  test("a token is a CSS variable with a light and a dark value", () => {
    const out = svg.emit(made(() => <Shape geometry={circle(4)} fill={theme.ink} />));

    expect(out).toContain("svg{--ink:#EEEEEE}");
    expect(out).toContain("@media (prefers-color-scheme:light){svg{--ink:#111111}}");
    expect(out).toContain('fill="var(--ink)"');
  });

  test("a mix of tokens is blended live from them, so restyling the theme restyles it", () => {
    const wash = mix(theme.ink, "#FFFFFF", 0.75);
    const out = svg.emit(made(() => <Shape geometry={circle(4)} fill={wash} />));

    expect(wash).toMatchObject({ name: "ink-75-cFFFFFF", light: "#c4c4c4", dark: "#fbfbfb" });
    expect(out).toContain(
      "svg{--ink:#EEEEEE;--ink-75-cFFFFFF:color-mix(in srgb,var(--ink) 25%,#FFFFFF)}",
    );
    expect(out).toContain("@media (prefers-color-scheme:light){svg{--ink:#111111}}");

    const other = tokens({ light: { ink: "#222222" }, dark: { ink: "#DDDDDD" } });

    expect(restyle(out, { theme: other })).toContain(
      "<style>svg{--ink:#DDDDDD}@media (prefers-color-scheme:light){svg{--ink:#222222}}</style></svg>",
    );
  });

  test("mix() of two hex colors is a hex color", () => {
    expect(mix("#000000", "#FFFFFF", 0.5)).toBe("#808080");
    expect(() => mix("#000000", "#FFFFFF", 1 - 2)).toThrow(SceneError);
  });

  test("mix() blends alpha as color-mix() does: with transparent, the same color fainter", () => {
    expect(mix("#0A6CFF", "#00000000", 0.75)).toBe("#0a6cff40");
    expect(mix(theme.ink, "#00000000", 0.5).name).toBe("ink-50-c00000000");
  });

  test("a shape placed by its own coordinates turns around its fill box", () => {
    expect(
      bodyTheSVGBackend(() => (
        <Shape
          fill="#000000"
          geometry={rect(20, 10)}
          at={[5, 5]}
          rotate={track(0).to(360, span(0, 2), { curve: ease.linear }).loop(2)}
        />
      )),
    ).toMatch(/<rect x="5" y="5" width="20" height="10" fill="#000000" class="a m1 fb"\/>/);
  });

  test("anything else turns around its origin, written out", () => {
    expect(
      bodyTheSVGBackend(() => (
        <Group
          offset={[50, 50]}
          rotate={track(0).to(360, span(0, 2), { curve: ease.linear }).loop(2)}
        >
          <Shape fill="#000000" geometry={rect(20, 10)} />
          <Shape fill="#000000" geometry={rect(4, 4)} at={[16, 6]} />
        </Group>
      )),
    ).toContain(
      '<g transform="translate(50 50)" style="transform-origin:60px 55px" class="a m1" fill="#000000">',
    );
  });

  test("a group that only places one node is written as that node, placed by both", () => {
    const out = bodyTheSVGBackend(() => (
      <Group
        offset={[50, 50]}
        rotate={track(0).to(360, span(0, 2), { curve: ease.linear }).loop(2)}
      >
        <Shape geometry={path().moveTo([0, 0]).lineTo([20, 10])} stroke={{ paint: "#FF0000" }} />
      </Group>
    ));

    expect(out).not.toContain("<g");
    expect(out).toContain(
      '<path d="M0 0L20 10" transform="translate(50 50)" fill="none" stroke="#FF0000" style="transform-origin:60px 55px" class="a m1"/>',
    );
  });

  test("layers share an element while that keeps their order, and nest when it would not", () => {
    const shared = bodyTheSVGBackend(() => (
      <Shape
        fill="#000000"
        geometry={circle(4)}
        rotate={track(0).to(360, span(0, 2), { curve: ease.linear }).loop(2)}
        motion={{ offset: track<Vec>([0, 0]).to([10, 0], span(0, 1)) }}
      />
    ));

    const nested = bodyTheSVGBackend(() => (
      <Shape
        fill="#000000"
        geometry={circle(4)}
        motion={[
          { rotate: track(0).to(90, span(0, 1)) },
          { offset: track<Vec>([0, 0]).to([10, 0], span(0, 1)) },
        ]}
      />
    ));

    expect(shared).not.toContain("<g");
    expect(nested).toMatch(/<g style="transform-origin:0 0" class="a m\d">\s*<circle/);
  });

  test("an entrance folds into the node's own opacity, so no wrapper draws it", () => {
    const out = svg.emit(
      made(() => (
        <Shape fill="#000000" geometry={circle(4)} opacity={0.5} motion={enter(span(0, 1))} />
      )),
    );

    expect(out).toContain('<circle r="4" fill="#000000" class="a m1"/>');
    expect(out).toContain("opacity:0.5");
    expect(out).not.toContain("<g");
  });

  test("two layers that move at once nest, since one lane can't hold their product", () => {
    expect(
      bodyTheSVGBackend(() => (
        <Shape
          fill="#000000"
          geometry={circle(4)}
          opacity={track(1).to(0.5, span(0, 2))}
          motion={enter(span(0, 1))}
        />
      )),
    ).toMatch(/<g class="a m\d">\s*<circle r="4" fill="#000000" class="a m\d"\/>/);
  });

  test("a group with nothing of its own writes no element, but keeps one when asked for keys", () => {
    expect(bodyTheSVGBackend(buildAGroupWithNothingOfItsOwnWritesNo)).not.toContain("<g");
    expect(svg.emit(made(buildAGroupWithNothingOfItsOwnWritesNo), { sources: true })).toContain(
      '<g data-key="row">',
    );
  });

  test("a point that goes round is a few curved keys, drawn on a motion path", () => {
    const angle = track(0).to(360, span(0, 2), { curve: ease.inOut });

    const model = made(() => (
      <Shape
        fill="#000000"
        geometry={circle(3)}
        anchor="center"
        at={angle.map((a): [number, number] => [
          100 + 40 * Math.cos((a * Math.PI) / 180),
          50 + 40 * Math.sin((a * Math.PI) / 180),
        ])}
      />
    ));

    const at = only(model).at;

    expect(isLane(at) && at.keys.some((key) => key.via)).toBe(true);
    expect(isLane(at) && at.keys.length).toBeLessThan(8);

    const out = svg.emit(model).split("</style>").at(-1)!;

    expect(out).toMatch(
      /<g style="scale:\.0625;offset-path:path\('M2240 800C[^']*'\);offset-rotate:0deg" class="a m1">\s*<circle r="3" fill="#000000" style="scale:16"\/>/,
    );
    expect(svg.emit(model)).toContain("offset-distance:100%");
  });

  test("a curved lane whose ease leaves 0 to 1 is refused, not drawn off its path", () => {
    const model = made(() => <Shape fill="#000000" key="dot" geometry={circle(3)} />);

    const dot = only(model);

    const bent: Model.Scene = {
      ...model,
      root: {
        ...model.root,
        children: [
          {
            ...dot,
            at: {
              kind: "lane",
              keys: [
                { t: 0, value: [0, 0] },
                {
                  t: 1,
                  value: [10, 0],
                  ease: ease.bezier(0.3, 1.5, 0.6, 1),
                  via: [
                    [3, 5],
                    [7, 5],
                  ],
                },
              ],
            },
          },
        ],
      },
    };

    expect(() => svg.emit(bent)).toThrow("an ease that leaves 0 to 1");
  });

  test("a feature the backend can't draw is named with its node, before anything is written", () => {
    const model = made(() => <Shape fill="#000000" key="dot" geometry={circle(4)} />);

    const dot = only(model);

    const blurred: Model.Scene = {
      ...model,
      root: { ...model.root, children: [{ ...dot, effects: [{ kind: "blur", radius: 2 }] }] },
    };

    const flat = {
      name: "Flat",
      supports: { ...svg.supports, blur: { level: "none", note: "no filters." } },
    } as const;

    expect(
      diagnose(blurred, flat).map((entry) => [entry.severity, entry.feature, entry.key]),
    ).toEqual([["error", "blur", "dot"]]);
    expect(diagnose(blurred, flat)[0]!.message).toBe(
      '<Shape> "dot" uses a blur, which Flat can\'t draw: no filters.',
    );

    const warned: Array<string> = [];

    svg.emit(blurred, { onWarning: (warning) => warned.push(`${warning.feature} ${warning.key}`) });
    expect(warned).toEqual([]);

    const faint: Model.Scene = {
      ...model,
      root: { ...model.root, children: [{ ...dot, effects: [{ kind: "blur", radius: 1 }] }] },
    };

    svg.emit(faint, { onWarning: (warning) => warned.push(`${warning.feature} ${warning.key}`) });
    expect(warned).toEqual(["softBlur dot"]);
  });

  test("every feature has words an author knows, not its id", () => {
    for (const [feature, words] of Object.entries(FEATURES)) {
      expect(svg.supports).toHaveProperty(feature);

      expect(words).toBeDefined();
      expect(words).not.toMatch(/[A-Z]/);
    }
  });
});

describe("isScene", () => {
  test("knows a scene model by its shape, and nothing else", () => {
    const model = made(() => <Shape geometry={circle(4)} fill="#FF0000" />);

    expect(isScene(model)).toBe(true);
    expect(isScene(structuredClone({ ...model, fonts: {} }))).toBe(true);
    expect(isScene(svg.emit(model))).toBe(false);
    expect(isScene(() => model)).toBe(false);
    expect(isScene({ ...model, root: null })).toBe(false);
    expect(isScene(null)).toBe(false);
  });
});

const refusedMotionLayers = (
  layers: Layers | Track<number> | Record<string, number> | Array<Layer | Track<number>>,
) =>
  made(() => (
    // SAFETY: the test hands over what the types refuse, to read the error.
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- Exercise the runtime rejection of deliberately invalid untyped input.
    <Shape fill="#000000" geometry={rect(10, 10)} motion={layers as never} />
  ));

const matrixAtMotionLayers = (model: Model.Scene, t: number) =>
  placements(model, t).find((placed) => placed.key === "#0")!.matrix;

describe("motion layers", () => {
  test("a track, or a key a layer does not hold, throws with a fix", () => {
    expect(() => refusedMotionLayers(track(0).to(1, span(0, 1)))).toThrow(
      /motion on .* takes layers: plain objects of offset, rotate, scale, skew and opacity/,
    );
    expect(() => refusedMotionLayers({ opacity: 1, glow: 3 })).toThrow(/gives it "glow"/);

    const error = (() => {
      try {
        refusedMotionLayers([{ opacity: 1 }, track(0)]);
      } catch (error_) {
        return error_;
      }
    })();

    expect(error).toBeInstanceOf(SceneError);
    expect(error).toHaveProperty("fix", expect.stringContaining("motion={{ opacity: track(0)"));
  });

  test("an outer layer's offset is not scaled by what is inside it", () => {
    const model = made(() => (
      <Shape
        fill="#000000"
        geometry={rect(10, 10)}
        scale={2}
        motion={[
          { offset: track<Vec>([0, 0]).to([10, 0], span(0, 1), { curve: ease.linear }) },
          false,
        ]}
      />
    ));

    expect(matrixAtMotionLayers(model, 1)[4] - matrixAtMotionLayers(model, 0)[4]).toBeCloseTo(
      10,
      5,
    );
    expect(matrixAtMotionLayers(model, 1)[0]).toBeCloseTo(2, 5);
  });

  test("scales of the layers and the node multiply, and a missing key rests", () => {
    const model = made(() => (
      <Shape
        fill="#000000"
        geometry={rect(10, 10)}
        scale={2}
        motion={[{ scale: track(1).to(3, span(0, 1), { curve: ease.linear }) }, { rotate: 0 }]}
      />
    ));

    expect(matrixAtMotionLayers(model, 0)[0]).toBeCloseTo(2, 5);
    expect(matrixAtMotionLayers(model, 1)[0]).toBeCloseTo(6, 5);
    expect(matrixAtMotionLayers(model, 1)[1]).toBeCloseTo(0, 5);
  });

  test("sampled gives a track of what the function returns, which feeds at and a layer", () => {
    const num: Track<number> = sampled(() => 5, span(0, 1), { tolerance: 0.1 });
    const point: Track<Vec> = sampled((t): Vec => [t * 10, 0], span(0, 1), { tolerance: 0.1 });

    // @ts-expect-error: a number sampler is not a point track.
    const wrong: Track<Vec> = num;

    expect([num, wrong]).toHaveLength(2);

    const model = made(() => (
      <Group>
        <Shape key="a" fill="#000000" geometry={circle(4)} at={point} />
        <Shape
          key="b"
          fill="#000000"
          geometry={circle(4)}
          motion={{
            offset: point,
            opacity: sampled((t) => 1 - t / 2, span(0, 1), { tolerance: 0.01 }),
          }}
        />
      </Group>
    ));

    expect(model.root.children).toHaveLength(2);
  });
});

const markedSceneMarkers = (markers: Record<string, number>, duration = 4) =>
  scene({ size: [10, 10], duration, title: "Markers", markers }, () => (
    <Shape geometry={rect(1, 1)} fill="#000000" />
  ));

describe("scene markers", () => {
  test("are kept on the scene for the CLI to read", () => {
    expect(markedSceneMarkers({ handoff: 1.5, end: 4 }).markers).toEqual({ handoff: 1.5, end: 4 });
  });

  test("are left off a scene that has none", () => {
    expect(markedSceneMarkers({}).markers).toBeUndefined();
  });

  test("a marker that is negative, past the duration or not finite is an error naming it", () => {
    for (const time of [-1, 4.5, Number.NaN, Infinity]) {
      expect(() => markedSceneMarkers({ bad: time })).toThrow(
        `scene() needs the marker "bad" at a time from 0 to the duration, 4s, got ${time}.`,
      );
    }
  });
});
