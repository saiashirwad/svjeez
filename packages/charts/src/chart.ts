import { area as d3area, line as d3line } from "d3-shape";
import { circle, enter, group, linear, path, rect, shape, text, track } from "svjeez";
import type { Anim, SceneElement, Vec, PathBuilder, StrokeProps } from "svjeez";

import { SceneError } from "svjeez/render";
import { curve } from "./curve.ts";
import { TICK, layoutOf } from "./layout.ts";
import type { Layout } from "./layout.ts";
import type { AreaOptions, BarsOptions, ChartProps, Datum, LineOptions, Series } from "./types.ts";

const sharedHelper = (value: number) => value >= 0 && value < 1;

/** The share of a line's draw that each dot grows over once the line reaches it, and the label comes in over at its end. */
const DOT_POP = 0.08;
const LABEL_IN = 0.15;

/** What a part of a series is while the whole is drawn to `draw`: nothing animates when there is no draw. */
const drawing =
  (draw: Anim<number> | undefined) =>
  <U>(fn: (progress: number) => U): Anim<U> | undefined =>
    draw === undefined ? undefined : track.map(draw, fn);

/** A part's own progress, 0 to 1, while the series draws from `from` to `to`. */
const partOf = (
  draw: Anim<number> | undefined,
  from: number,
  to: number,
): Anim<number> | undefined => (draw === undefined ? undefined : track.window(draw, from, to));

const strokes = (...rows: ReadonlyArray<readonly [Vec, Vec]>): PathBuilder =>
  rows.reduce((p, [from, to]) => p.moveTo(from).lineTo(to), path());

interface Look {
  readonly props: ChartProps;
  readonly layout: Layout;
  readonly size: number;
}

const axesLayer = ({ props, layout, size }: Look): SceneElement => {
  const { width, height, yTicks, xTicks, horizontal } = layout;
  const bottom = height;
  const [low, high] = layout.yDomain;
  const band = props.x.kind === "band";

  const guides = [
    ...yTicks.map(({ at }): readonly [Vec, Vec] =>
      horizontal
        ? [
            [at, 0],
            [at, height],
          ]
        : [
            [0, at],
            [width, at],
          ],
    ),
    ...(band
      ? []
      : xTicks.map(({ at }): readonly [Vec, Vec] => [
          [at, 0],
          [at, bottom],
        ])),
  ];

  const marks = [
    ...yTicks.map(({ at }): readonly [Vec, Vec] =>
      horizontal
        ? [
            [at, bottom - TICK],
            [at, bottom + TICK],
          ]
        : [
            [-TICK, at],
            [TICK, at],
          ],
    ),
    ...(band
      ? []
      : xTicks.map(({ at }): readonly [Vec, Vec] => [
          [at, bottom - TICK],
          [at, bottom + TICK],
        ])),
    ...(low < 0 && high > 0
      ? [
          (horizontal
            ? [
                [layout.zero, 0],
                [layout.zero, height],
              ]
            : [
                [0, layout.zero],
                [width, layout.zero],
              ]) as readonly [Vec, Vec],
        ]
      : []),
  ];

  return group({ key: "axes", motion: props.axesIn && enter(props.axesIn) }, [
    props.grid &&
      shape({
        key: "grid",
        geometry: strokes(...guides),
        stroke: { paint: props.axis, width: 1, ...props.grid },
        opacity: 0.25,
      }),
    shape({ key: "ticks", geometry: strokes(...marks), stroke: { paint: props.axis, width: 1 } }),
    shape({
      key: "axes",
      geometry: path().moveTo([0, 0]).lineTo([0, bottom]).lineTo([width, bottom]),
      stroke: { paint: props.axis, width: 1.5 },
    }),
    yTicks.map(({ value, at, label }) =>
      text(
        {
          key: `y:${value}`,
          font: props.font,
          size,
          at: horizontal ? [at, bottom + TICK + size] : [-TICK - 3, at],
          anchor: horizontal ? "baseline" : "right",
          fill: props.label,
        },
        label,
      ),
    ),
    xTicks.map(({ value, at, label }) =>
      text(
        {
          key: `x:${value}`,
          font: props.font,
          size,
          at: horizontal ? [-TICK - 3, at] : [at, bottom + TICK + size],
          anchor: horizontal ? "right" : "baseline",
          fill: props.label,
        },
        label,
      ),
    ),
  ]);
};

interface BarsProps {
  readonly look: Look;
  readonly data: ReadonlyArray<Datum<string>>;
  readonly options: BarsOptions;
  readonly slot: { readonly index: number; readonly count: number };
}

const barsLayer = ({
  look: { props, layout, size },
  data,
  options,
  slot,
}: BarsProps): SceneElement => {
  const { plot, zero, horizontal } = layout;
  const { radius = 3, color, draw } = options;
  const stagger = options.stagger ?? 0.3;
  const bands = layout.bands.length;

  if (typeof stagger !== "function" && !sharedHelper(stagger)) {
    throw new SceneError(
      `bars("${options.name}") has a stagger of ${stagger}.`,
      "Give a share of the draw from 0 up to, but not including, 1.",
    );
  }

  const windowOf = (i: number): readonly [start: number, length: number] => {
    if (typeof stagger !== "function") {
      return [bands > 1 ? (stagger * i) / (bands - 1) : 0, 1 - stagger];
    }

    const start = stagger(i, bands);

    if (!(Number.isFinite(start) && sharedHelper(start))) {
      throw new SceneError(
        `bars("${options.name}") has a stagger function that gave ${start} for bar ${i} of ${bands}.`,
        "Return each bar's start as a share of the draw, from 0 up to, but not including, 1.",
      );
    }

    return [start, 1 - start];
  };

  const gap = slot.count > 1 ? 2 : 0;
  const width = plot.bandwidth / slot.count;
  const barWidth = Math.max(1, width - gap);
  const r = Math.min(radius, barWidth / 2);
  const format = options.values === true ? layout.yFormat : options.values || undefined;
  const valueAt = (value: number): number => (horizontal ? plot.x(value) : plot.y(value));
  const byKey = new Map(data);

  const parts = layout.bands.flatMap(({ key, at }, i) => {
    const value = byKey.get(key);

    if (value === undefined) {
      return [];
    }
    const up = value >= 0;
    const length = Math.abs(zero - valueAt(value));
    const x = at + slot.index * width + gap / 2;

    const radii = horizontal
      ? up
        ? ([0, r, r, 0] as const)
        : ([r, 0, 0, r] as const)
      : up
        ? ([r, r, 0, 0] as const)
        : ([0, 0, r, r] as const);
    const [start, grow] = windowOf(i);
    const grown = drawing(partOf(draw, start, start + grow));

    const bar = shape({
      key,
      geometry: horizontal
        ? rect(length, barWidth, { radius: radii })
        : rect(barWidth, length, { radius: radii }),
      at: horizontal ? [zero, x] : [x, zero],
      anchor: horizontal ? (up ? "top-left" : "top-right") : up ? "bottom-left" : "top-left",
      origin: horizontal ? (up ? "left" : "right") : up ? "bottom" : "top",
      scale: grown((progress): Vec => (horizontal ? [progress, 1] : [1, progress])),
      fill: color,
    });

    if (!format) {
      return [bar];
    }

    const rest: Vec = horizontal
      ? [valueAt(value) + (up ? 4 : -4), x + barWidth / 2]
      : [x + barWidth / 2, valueAt(value) + (up ? -4 : 4)];
    const lift = up ? 4 : -4;
    const shown = partOf(draw, start + 0.6 * grow, start + grow);

    return [
      bar,
      text(
        {
          key: `${key}:value`,
          font: props.font,
          size,
          at:
            drawing(shown)((progress): Vec =>
              horizontal
                ? [rest[0] - (1 - progress) * lift, rest[1]]
                : [rest[0], rest[1] + (1 - progress) * lift],
            ) ?? rest,
          anchor: horizontal ? (up ? "left" : "right") : up ? "bottom" : "top",
          fill: props.label,
          opacity: shown,
        },
        format(value),
      ),
    ];
  });

  return group({ key: options.name }, parts);
};

const reaches = (points: ReadonlyArray<Vec>): ReadonlyArray<{ at: Vec; fraction: number }> => {
  let previous: Vec | undefined;
  let length = 0;
  const sums = points.map((at) => {
    if (previous) {
      length += Math.hypot(at[0] - previous[0], at[1] - previous[1]);
    }
    previous = at;
    return { at, length };
  });
  const total = length || 1;
  return sums.map(({ at, length: distance }) => ({ at, fraction: distance / total }));
};

/** The share of a series' draw at which its line lands, so its last dot and its label come in after it. */
const landing = ({ dots, label }: LineOptions): number =>
  1 - (label ? LABEL_IN : dots ? DOT_POP : 0);

interface LineProps {
  readonly look: Look;
  readonly points: ReadonlyArray<Vec>;
  readonly options: LineOptions;
  readonly fill?: SceneElement;
  readonly stroked?: boolean;
}

const lineLayer = ({
  look: { props, size },
  points,
  options,
  fill,
  stroked = true,
}: LineProps): SceneElement => {
  const { color, draw, label } = options;

  const stroke: StrokeProps = {
    paint: color,
    width: 2.5,
    cap: "round",
    join: "round",
    ...options.stroke,
  };

  const width =
    typeof stroke.width === "number" && Number.isFinite(stroke.width) ? stroke.width : 2.5;
  const landed = landing(options);

  const d = d3line<Vec>()
    .x((p) => p[0])
    .y((p) => p[1])
    .curve(options.curve ?? curve.linear)
    .digits(1)(points);

  const radius = options.dots === true ? 4 : options.dots || 0;
  const last = points.at(-1);
  if (!last || d === null) {
    throw new SceneError("A chart line needs at least one point.");
  }
  const along = reaches(points);
  const rest: Vec = [last[0] + (radius || width) + 8, last[1]];
  const shown = label ? partOf(draw, landed, 1) : undefined;

  return group({ key: options.name }, [
    fill,
    stroked &&
      shape({
        key: "line",
        geometry: path.parse(d),
        stroke,
        trim: drawing(partOf(draw, 0, landed))((progress): Vec => [0, progress]),
      }),
    radius > 0 &&
      along.map(({ at, fraction }, i) =>
        shape({
          key: `dot:${i}`,
          geometry: circle(radius),
          at,
          anchor: "center",
          fill: color,
          scale: partOf(draw, fraction * landed, fraction * landed + DOT_POP),
        }),
      ),
    label
      ? text(
          {
            key: "label",
            font: props.font,
            size,
            at: drawing(shown)((progress): Vec => [rest[0] - (1 - progress) * 8, rest[1]]) ?? rest,
            anchor: "left",
            fill: color,
            opacity: shown,
          },
          label,
        )
      : undefined,
  ]);
};

interface AreaProps {
  readonly look: Look;
  readonly data: ReadonlyArray<Datum>;
  readonly options: AreaOptions;
}

const pointsOn = (plot: Layout["plot"], data: ReadonlyArray<Datum>): Array<Vec> =>
  data.map(([x, y]) => [plot.x(x), plot.y(y)]);

const areaLayer = ({ look, data, options }: AreaProps): SceneElement => {
  const { plot, yDomain, width, height } = look.layout;
  const [low, high] = yDomain;
  const { color, draw } = options;
  const baseline = options.baseline ?? 0;

  if (!Number.isFinite(baseline)) {
    throw new SceneError(
      `area("${options.name}") has a baseline of ${baseline}.`,
      "Give a finite y value.",
    );
  }

  const base = plot.y(Math.min(Math.max(baseline, low), high));
  const points = pointsOn(plot, data);
  const top = Math.min(base, ...points.map(([, y]) => y));

  const d = d3area<Vec>()
    .x((p) => p[0])
    .y0(base)
    .y1((p) => p[1])
    .curve(options.curve ?? curve.linear)
    .digits(1)(points);

  const fade = shape({
    geometry: rect(width, height),
    fill: linear({
      from: [0, top],
      to: [0, base],
      stops: [
        [0, "#00000066"],
        [1, "#00000000"],
      ],
    }),
  });

  if (d === null) {
    throw new SceneError("A chart area needs at least one point.");
  }
  const fill = shape({ key: "fill", geometry: path.parse(d), fill: color, mask: fade });

  const wipe = partOf(draw, 0, landing(options));
  const wiped =
    wipe === undefined
      ? fill
      : group({ key: "fill", clip: rect(width, height) }, [
          group(
            {
              clip: rect(width, height),
              at: track.map(wipe, (progress): Vec => [-(1 - progress) * width, 0]),
            },
            [
              group({ at: track.map(wipe, (progress): Vec => [(1 - progress) * width, 0]) }, [
                fill,
              ]),
            ],
          ),
        ]);

  return lineLayer({ look, points, options, fill: wiped, stroked: options.line !== false });
};

/**
 * Draws axes, grid and series inside `size`. Series come from `bars()`, `line()` and `area()`;
 * `children` receives the plot's scales so you can place marks in data space.
 */
export const chart = (props: ChartProps): SceneElement => {
  const { size: area, x, y = {}, series, at = [0, 0], textSize = 12 } = props;

  if (!(textSize > 0)) {
    throw new SceneError(`textSize is ${textSize}.`, "Give a positive size.");
  }
  const layout = layoutOf(area, x, y, series, props.orientation);
  const look: Look = { props, layout, size: textSize };
  const count = series.filter((s) => s.kind === "bars").length;
  let placed = 0;

  const drawn = series.map((s: Series) => {
    const options = { ...s.options, name: s.options.name };

    if (s.kind === "bars") {
      return barsLayer({ look, data: s.data, options, slot: { index: placed++, count } });
    }

    if (s.kind === "line") {
      return lineLayer({ look, points: pointsOn(layout.plot, s.data), options });
    }

    return areaLayer({ look, data: s.data, options });
  });

  return group({ key: props.key, at }, [axesLayer(look), drawn, props.children?.(layout.plot)]);
};
