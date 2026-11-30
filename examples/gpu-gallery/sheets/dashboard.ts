import {
  alpha,
  arc,
  circle,
  count,
  ease,
  group,
  line,
  linear,
  merge,
  numeral,
  polar,
  polygon,
  radial,
  rect,
  scene,
  shape,
  span,
  text,
  track,
} from "svjeez";
import type { Scene, SceneElement, Seconds, Vec } from "svjeez";
import { blur } from "svjeez";
import type { Anim } from "svjeez";
import { geist, mono } from "../../fonts/faces";

const WIDTH = 1600;
const HEIGHT = 700;
const DURATION = 9;
const SWEEP = 270;
const START = 135;
const RADIUS = 285;
const INK = "#e8edf5";
const DIM = "#8791a1";
const CYAN = "#5ad1ff";
const RED = "#ff4d4d";

const angle = (value: number, max: number) => START + (SWEEP * value) / max;
/** The needles' curve, a smoothstep: `needlesAt` samples it as the tracks play it. */
const smooth = (k: number) => k * k * (3 - 2 * k);
/** The value of keyframes at time t, eased by `smooth` between keys. */
const sampled = (keys: ReadonlyArray<readonly [number, number]>, t: Seconds) => {
  const next = keys.findIndex(([time]) => time > t);
  const [t0, v0] = keys[next - 1] ?? keys.at(-1) ?? [0, 0];
  const [t1, v1] = keys[next] ?? [t0, v0];

  return t1 > t0 ? v0 + (v1 - v0) * smooth((t - t0) / (t1 - t0)) : v0;
};

/** The speed at full throttle, km/h. */
export const TOP = 220;
const SETTLE = 0.9;

/** How the cluster is driven. */
export interface Drive {
  /** 0 to 1, set from the gallery; undefined plays the demo drive the cluster loops through. */
  readonly throttle?: number | undefined;
  /** Where the needles were when the throttle last changed, and the scene time it changed at; undefined once settled. */
  readonly change?:
    | { readonly speed: number; readonly rpm: number; readonly at: Seconds }
    | undefined;
}

const speed: ReadonlyArray<readonly [number, number]> = [
  [0, 0],
  [1.6, 96],
  [3.2, 132],
  [4.6, 118],
  [6.4, 184],
  [7.8, 60],
  [9, 0],
];
const revs: ReadonlyArray<readonly [number, number]> = [
  [0, 0.9],
  [1.6, 3.4],
  [2.4, 2.1],
  [3.2, 3.0],
  [4.6, 2.6],
  [5.4, 2.2],
  [6.4, 5.2],
  [7.8, 2.4],
  [9, 0.9],
];

// A round gauge: bezel, face, fine ticks, numerals, a colored band and a sweeping needle.
const gauge = (
  center: Vec,
  max: number,
  major: number,
  minor: number,
  redFrom: number,
  needle: Anim<number>,
  unit: string,
): Array<SceneElement> => {
  const ticks = (from: number, to: number, step: number, inner: number, outer: number) =>
    merge(
      ...Array.from({ length: Math.round((to - from) / step) + 1 }, (_, i) => {
        const a = angle(from + i * step, max);

        return line(polar(inner, a), polar(outer, a));
      }),
    );
  const inRed = (value: number) => value >= redFrom - 1e-9;

  return [
    group({ offset: center }, [
      shape({
        geometry: circle(RADIUS + 16),
        fill: "#0b0d11",
        stroke: { paint: "#2a303b", width: 8 },
      }),
      shape({
        geometry: circle(RADIUS),
        fill: radial({
          center: [0.5, 0.45],
          radius: RADIUS,
          stops: [
            [0, "#1d2330"],
            [0.75, "#10141b"],
            [1, "#07090c"],
          ],
        }),
      }),
      shape({ geometry: circle(RADIUS - 3), stroke: { paint: "#3a4252", width: 1 } }),
      shape({
        geometry: arc({ radius: RADIUS - 30, start: START, sweep: SWEEP }),
        stroke: { paint: "#2b3442", width: 3 },
      }),
      shape({
        geometry: arc({
          radius: RADIUS - 30,
          start: angle(redFrom, max),
          sweep: SWEEP - (angle(redFrom, max) - START),
        }),
        stroke: { paint: RED, width: 6 },
        effects: [blur(5)],
      }),
      shape({
        geometry: arc({
          radius: RADIUS - 30,
          start: angle(redFrom, max),
          sweep: SWEEP - (angle(redFrom, max) - START),
        }),
        stroke: { paint: RED, width: 3 },
      }),
      shape({
        geometry: ticks(0, redFrom - minor, minor, RADIUS - 36, RADIUS - 52),
        stroke: { paint: DIM, width: 1 },
      }),
      shape({
        geometry: ticks(redFrom, max, minor, RADIUS - 36, RADIUS - 52),
        stroke: { paint: "#ff7b7b", width: 1 },
      }),
      shape({
        geometry: ticks(0, max, major / 2, RADIUS - 36, RADIUS - 62),
        stroke: { paint: INK, width: 1.8 },
      }),
      shape({
        geometry: ticks(0, max, major, RADIUS - 36, RADIUS - 76),
        stroke: { paint: INK, width: 3.5, cap: "round" },
      }),
      ...Array.from({ length: Math.round(max / major) + 1 }, (_, i) =>
        text(
          {
            font: geist,
            size: 28,
            at: polar(RADIUS - 112, angle(i * major, max)),
            anchor: "center",
            fill: inRed(i * major) ? "#ff7b7b" : INK,
          },
          String(i * major),
        ),
      ),
      text({ font: mono, size: 15, at: [0, 112], anchor: "center", fill: DIM }, unit),
    ]),
    group({ offset: center, origin: "own", rotate: needle }, [
      shape({
        geometry: polygon([-34, -4], [RADIUS - 62, -1.4], [RADIUS - 62, 1.4], [-34, 4]),
        fill: CYAN,
      }),
      shape({
        geometry: polygon(
          [RADIUS - 160, -2.2],
          [RADIUS - 62, -1.4],
          [RADIUS - 62, 1.4],
          [RADIUS - 160, 2.2],
        ),
        fill: "#bdeeff",
      }),
      shape({ geometry: circle(24), fill: "#12161d", stroke: { paint: "#3a4252", width: 3 } }),
      shape({ geometry: circle(8), fill: CYAN }),
    ]),
  ].flat();
};

const history = [
  0.1, 0.18, 0.3, 0.26, 0.42, 0.6, 0.55, 0.7, 0.62, 0.5, 0.58, 0.82, 0.9, 0.74, 0.5, 0.3, 0.2, 0.1,
];
const chartBox = { x: 660, y: 348, w: 280, h: 120 };
const chart = polygon(
  history.map((v, i): Vec => [
    chartBox.x + (i * chartBox.w) / (history.length - 1),
    chartBox.y + chartBox.h - v * (chartBox.h - 10) - 4,
  ]),
);
const trace = line(
  history.map((v, i): Vec => [
    chartBox.x + (i * chartBox.w) / (history.length - 1),
    chartBox.y + chartBox.h - v * (chartBox.h - 10) - 4,
  ]),
);
/** The speed (km/h) and revs (x 1000 rpm) a throttle settles at. */
const settled = (throttle: number) => ({ speed: throttle * TOP, rpm: 0.9 + throttle * 5.3 });

/**
 * Where the needles are at scene time `t` in `state`: the demo drive's keyframes, or eased from where they were when
 * the throttle changed to where it settles. Before the change in the loop they show the settled value, as the scene does.
 */
export const needlesAt = (state: Drive, t: Seconds) => {
  if (state.throttle === undefined) {
    return { speed: sampled(speed, t), rpm: sampled(revs, t) };
  }

  const to = settled(state.throttle);
  const { change } = state;

  if (!change) {
    return to;
  }

  const at = Math.min(change.at, DURATION - SETTLE);
  const k = t < at ? 1 : smooth(Math.min(1, (t - at) / SETTLE));

  return {
    speed: change.speed + (to.speed - change.speed) * k,
    rpm: change.rpm + (to.rpm - change.rpm) * k,
  };
};

/** The cluster in `state`: the demo drive, or the needles easing on the scene's own timeline to a throttle set from outside. */
export default (state: Drive): Scene => {
  const to = state.throttle === undefined ? undefined : settled(state.throttle);
  const at = state.change && Math.min(state.change.at, DURATION - SETTLE);
  /** A needle's angle track: the demo keyframes, the settled value, or eased from the change. */
  const needle = (
    max: number,
    demo: ReadonlyArray<readonly [number, number]>,
    from: number | undefined,
    target: number | undefined,
  ) =>
    target === undefined
      ? track.keyframes(
          demo.map(([t, v]): [number, number, typeof smooth] => [t, angle(v, max), smooth]),
        )
      : at === undefined || from === undefined
        ? track(angle(target, max))
        : track(angle(target, max))
            .set(angle(from, max), span(at, 0))
            .to(angle(target, max), span(at, SETTLE), { curve: smooth });
  const speedTrack = needle(240, speed, state.change?.speed, to?.speed);

  return scene(
    {
      size: [WIDTH, HEIGHT],
      duration: DURATION,
      title: "Instrument cluster",
      desc: "A car instrument cluster: a speedometer and a tachometer with fine ticks, sweeping needles and a trace chart between them.",
      loop: true,
    },
    () =>
      group([
        shape({
          geometry: rect(WIDTH, HEIGHT),
          fill: linear({
            angle: 90,
            stops: [
              [0, "#12151b"],
              [1, "#07080b"],
            ],
          }),
        }),
        shape({
          geometry: rect(WIDTH - 24, HEIGHT - 24, { radius: 40 }),
          at: [12, 12],
          stroke: { paint: "#2a303b", width: 2 },
        }),

        ...gauge([340, 360], 240, 20, 4, 200, speedTrack, "KM/H"),
        ...gauge(
          [1260, 360],
          8,
          1,
          0.2,
          6.5,
          needle(8, revs, state.change?.rpm, to?.rpm),
          "RPM x 1000",
        ),

        // The center stack.
        text({ font: geist, size: 46, at: [800, 112], anchor: "center", fill: INK }, "D"),
        text({ font: mono, size: 15, at: [800, 148], anchor: "center", fill: DIM }, "DRIVE"),
        text({ font: mono, size: 22, at: [800, 200], anchor: "center", fill: INK }, "14:32"),
        text(
          { font: mono, size: 12, at: [800, 224], anchor: "center", fill: DIM },
          "12.4 C   SUN 30 NOV",
        ),
        shape({ geometry: line([670, 252], [930, 252]), stroke: { paint: "#2a303b", width: 1 } }),
        text(
          { font: geist, size: 64, at: [800, 318], anchor: "center", fill: INK },
          count(
            speedTrack.map((a) => ((a - START) / SWEEP) * 240),
            { format: numeral({ decimals: 0 }) },
          ),
        ),

        shape({
          geometry: rect(chartBox.w + 8, chartBox.h + 8, { radius: 8 }),
          at: [chartBox.x - 4, chartBox.y - 4],
          fill: "#0a0c10",
          stroke: { paint: "#2a303b", width: 1.5 },
        }),
        shape({
          geometry: merge(
            ...Array.from({ length: 5 }, (_, i) =>
              line(
                [chartBox.x, chartBox.y + 6 + i * 27],
                [chartBox.x + chartBox.w, chartBox.y + 6 + i * 27],
              ),
            ),
          ),
          stroke: { paint: "#5b6678", width: 0.6, dash: [2, 3] },
        }),
        shape({
          geometry: merge(
            ...Array.from({ length: 13 }, (_, i) =>
              line(
                [chartBox.x + i * (chartBox.w / 12), chartBox.y + chartBox.h - 6],
                [chartBox.x + i * (chartBox.w / 12), chartBox.y + chartBox.h],
              ),
            ),
          ),
          stroke: { paint: DIM, width: 0.8 },
        }),
        shape({
          geometry: chart,
          fill: linear({
            angle: 90,
            stops: [
              [0, alpha(CYAN, 0.28)],
              [1, alpha(CYAN, 0)],
            ],
          }),
          fillOpacity: track(0).to(1, span(0.5, 5.5)).to(0, span(8, 1)),
        }),
        shape({
          geometry: trace,
          stroke: { paint: CYAN, width: 2.2, cap: "round", join: "round" },
          draw: track(0).to(1, span(0, 6), { curve: ease.linear }),
          opacity: track(1).to(0, span(8, 1)),
        }),
        text(
          {
            font: mono,
            size: 10,
            at: [chartBox.x, chartBox.y + chartBox.h + 20],
            anchor: "baseline-left",
            fill: DIM,
          },
          "-60 S",
        ),
        text(
          {
            font: mono,
            size: 10,
            at: [chartBox.x + chartBox.w, chartBox.y + chartBox.h + 20],
            anchor: "baseline-right",
            fill: DIM,
          },
          "NOW",
        ),
        text(
          {
            font: mono,
            size: 10,
            at: [chartBox.x + chartBox.w / 2, chartBox.y + chartBox.h + 20],
            anchor: "center",
            fill: DIM,
          },
          state.throttle === undefined
            ? "THROTTLE %"
            : `THROTTLE ${Math.round(state.throttle * 100)} %`,
        ),

        // Fuel and temperature bars.
        ...(["FUEL", "TEMP"] as const).flatMap((label, i) => [
          text(
            { font: mono, size: 11, at: [670, 548 + i * 42], anchor: "baseline-left", fill: DIM },
            label,
          ),
          shape({
            geometry: rect(210, 8, { radius: 4 }),
            at: [720, 540 + i * 42],
            fill: "#232a36",
          }),
          shape({
            geometry: rect(i === 0 ? 142 : 104, 8, { radius: 4 }),
            at: [720, 540 + i * 42],
            fill: i === 0 ? "#6ee7a0" : CYAN,
          }),
          shape({
            geometry: merge(
              ...Array.from({ length: 11 }, (_, k) =>
                line([720 + k * 21, 554 + i * 42], [720 + k * 21, 559 + i * 42]),
              ),
            ),
            stroke: { paint: DIM, width: 0.8 },
          }),
        ]),
        text({ font: mono, size: 18, at: [800, 640], anchor: "center", fill: INK }, "128 440 KM"),
        text(
          { font: mono, size: 9, at: [800, 662], anchor: "center", fill: DIM },
          "TRIP A 412.6 KM   AVG 6.8 L/100 KM   RANGE 486 KM",
        ),

        // Warning lights.
        ...[0, 1, 2, 3].map((i) =>
          shape({
            geometry: circle(7),
            offset: [736 + i * 42, 508],
            fill: (["#6ee7a0", "#5ad1ff", "#2a303b", "#ffb000"] as const)[i] ?? "#2a303b",
            opacity: i === 2 ? 1 : 0.9,
          }),
        ),
      ]),
  );
};
