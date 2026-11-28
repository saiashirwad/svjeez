import { expect, test } from "bun:test";
import {
  Group,
  Shape,
  alpha,
  circle,
  ease,
  enter,
  exit,
  line,
  mix,
  morph,
  path,
  polygon,
  rect,
  scene,
  span,
  through,
  tokens,
  track,
  wiggle,
} from "svjeez";
import type {
  SceneOptions,
  StackProps,
  CenterProps,
  PictureProps,
  EnterOptions,
  MorphOptions,
  SpringOptions,
  RideOptions,
  SystemFontOptions,
  PathOptions,
  TextPath,
  TextStrokeProps,
  TransitionOptions,
  When,
  SceneElement,
} from "svjeez";
import { isLane, svg } from "svjeez/tools";
import type { CaptureSession, CaptureOptions } from "svjeez/frames";

// These imports are part of the public contract, checked by the package typecheck.
type PublicOptions =
  | SceneOptions
  | StackProps
  | CenterProps
  | PictureProps
  | EnterOptions
  | MorphOptions
  | SpringOptions
  | RideOptions
  | SystemFontOptions
  | PathOptions
  | TextPath
  | TextStrokeProps
  | TransitionOptions
  | CaptureSession
  | CaptureOptions;

const options = { curve: ease.linear } satisfies PublicOptions;

const made = (build: () => SceneElement) =>
  scene({ size: [100, 100], duration: 8, title: "API consistency" }, build);

test("color interpolation follows progress, including alpha and live token mixes", () => {
  expect(mix("#f00", "#00f", 0)).toBe("#ff0000");
  expect(mix("#f00", "#00f", 1)).toBe("#0000ff");
  expect(mix("#f00", "#00f", 0.25)).toBe("#bf0040");
  expect(alpha("#ff0000", 0.25)).toBe("#ff000040");
  expect(alpha("#ff0000", 0)).toBe("#ff000000");

  const theme = tokens({
    light: { a: "#ff0000", b: "#0000ff" },
    dark: { a: "#00ff00", b: "#ffffff" },
  });

  const color = mix(theme.a, theme.b, 0.25);
  expect(color.light).toBe("#bf0040");
  expect(color.dark).toBe("#40ff40");
  const emitted = svg.emit(made(() => <Shape geometry={rect(20, 20)} fill={color} />));
  expect(emitted).toContain("color-mix(in srgb,var(--a) 75%,var(--b))");
});

test("fractional token mixes retain distinct names and live CSS weights", () => {
  const theme = tokens({ light: { ink: "#000000" }, dark: { ink: "#ffffff" } });
  const first = mix(theme.ink, "#ffffff", 0.251);
  const second = mix(theme.ink, "#ffffff", 0.254);
  expect(first.name).not.toBe(second.name);

  const output = svg.emit(
    made(() => (
      <Group>
        <Shape geometry={rect(20, 20)} fill={first} />
        <Shape geometry={rect(20, 20)} fill={second} />
      </Group>
    )),
  );

  expect(output).toContain(`--${first.name}:color-mix(in srgb,var(--ink) 74.9%,#FFFFFF)`);
  expect(output).toContain(`--${second.name}:color-mix(in srgb,var(--ink) 74.6%,#FFFFFF)`);
  expect(first.name).toMatch(/^[A-Za-z_][\w-]*$/);
});

test("token palettes reject missing entries in either scheme", () => {
  expect(() => tokens<string>({ light: { ink: "#000" }, dark: {} })).toThrow(
    'a light "ink" and no dark one',
  );
  expect(() => tokens<string>({ light: {}, dark: { ink: "#fff" } })).toThrow(
    'a dark "ink" and no light one',
  );
  expect(tokens({ light: {}, dark: {} })).toEqual({});
});

const shapeAllTransitionsInferSpringDurationAndAgreeWithExplicit = (
  motion: ReturnType<typeof enter>,
) => <Shape geometry={rect(20, 20)} fill="#000" motion={motion} />;

test("all transitions infer spring duration and agree with explicit timing", () => {
  const spring = ease.spring();
  const implicit = span(0.5);
  const explicit = span(0.5, spring.settle);
  expect(track(0).to(1, implicit, { curve: spring }).span.duration).toBe(spring.settle);

  for (const recipe of [enter, exit]) {
    expect(
      svg.emit(
        made(() =>
          shapeAllTransitionsInferSpringDurationAndAgreeWithExplicit(
            recipe(implicit, { curve: spring }),
          ),
        ),
      ),
    ).toBe(
      svg.emit(
        made(() =>
          shapeAllTransitionsInferSpringDurationAndAgreeWithExplicit(
            recipe(explicit, { curve: spring }),
          ),
        ),
      ),
    );
  }

  const before = <Shape key="box" geometry={rect(20, 20)} fill="#000" />;
  const after = <Shape key="box" geometry={rect(40, 40)} fill="#000" />;
  expect(svg.emit(made(() => morph(before, after, implicit, { curve: spring })))).toBe(
    svg.emit(made(() => morph(before, after, explicit, { curve: spring }))),
  );
  expect(() =>
    morph.between([before, after, before], [span(0), span(spring.settle)], {
      curve: [spring, spring],
    }),
  ).not.toThrow();
  expect(() =>
    morph.between([before, after, before], [span(0), span(0.1)], { curve: spring }),
  ).toThrow("must follow");
});

test("transitions reject missing non-spring durations and invalid intervals at author time", () => {
  const transitions = [
    (when: When) => track(0).to(1, when, options),
    (when: When) => enter(when),
    (when: When) => exit(when),
    (when: When) => morph(<Group />, <Group />, when),
  ];

  for (const transition of transitions) {
    expect(() => transition(span(0))).toThrow("needs a spring");
    expect(() => transition(span(0, 0))).toThrow("positive duration");
    expect(() => transition({ start: Number.NaN, duration: 1 })).toThrow();
  }
});

const buildWiggleAnimatesSkewDeterministicallyAndReturnsToItsStart = () =>
  made(() => (
    <Shape
      geometry={rect(20, 20)}
      fill="#000"
      motion={wiggle({ skew: 10 }, { seed: 1, period: 2 })}
    />
  ));

test("wiggle animates skew deterministically and returns to its start", () => {
  const model = buildWiggleAnimatesSkewDeterministicallyAndReturnsToItsStart();
  const layer = model.root.children[0]!.layers.find((layer) => layer.skew !== undefined);
  expect(layer).toBeDefined();
  expect(isLane(layer!.skew)).toBe(true);

  if (isLane(layer!.skew)) {
    const values = layer!.skew.keys.map((key) => key.value);
    expect(new Set(values).size).toBeGreaterThan(1);
    expect(values.at(-1)).toBe(values[0]);
  }

  expect(svg.emit(model)).toBe(
    svg.emit(buildWiggleAnimatesSkewDeterministicallyAndReturnsToItsStart()),
  );
});

test("mapping rejects unsupported sources, but derived outputs stay composable", () => {
  expect(() => {
    // @ts-expect-error string tracks cannot be sampled as mapping sources
    track("a").map((value) => value.length);
  }).toThrow("number or point track");
  expect(() => {
    // @ts-expect-error through has the same numeric/point source restriction
    through(track("a"), (value) => value.length);
  }).toThrow("number or point track");
  expect(() => {
    // @ts-expect-error composition has the same source restriction
    track("a").with(track(0));
  }).toThrow("number or point tracks");

  const geometry = track(0)
    .to(1, span(0, 1))
    .map((n) => `${n}`)
    .map((s) => circle(Number(s) + 2));

  expect(() => made(() => <Shape geometry={geometry} fill="#000" />)).not.toThrow();
});

test("point constructors reject non-finite coordinates consistently", () => {
  for (const coordinate of [Number.NaN, Infinity, -Infinity]) {
    for (const build of [
      () => line([0, 0], [coordinate, 0]),
      () => polygon([0, 0], [1, 1], [coordinate, 0]),
      () => path().moveTo([coordinate, 0]),
      () => path().moveTo([0, 0]).lineTo([coordinate, 0]),
      () => path().moveTo([0, 0]).curveTo([0, 0], [coordinate, 0], [1, 1]),
      () => path().moveTo([0, 0]).quadTo([coordinate, 0], [1, 1]),
    ]) {
      expect(build).toThrow("finite point");
    }
  }
});

test("Group rejects backdrop props instead of silently discarding them", () => {
  expect(() =>
    // @ts-expect-error backdrop props belong to layouts, not Group
    Group({ fill: "#ff0000" }),
  ).toThrow("does not paint a backdrop");
});
