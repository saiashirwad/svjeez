import {
  circle,
  ease,
  group,
  length,
  line,
  merge,
  path,
  rect,
  ride,
  shape,
  text,
  track,
} from "svjeez";
import type { Anim, Geometry, SceneElement, Span } from "svjeez";
import { geist, mono, theme } from "./ink";
import type { Inks } from "./ink";

export type Stage = "build" | "preview" | "approval" | "production";
export const commit = "8e9d6c8";

export const stations = {
  build: [0, 0],
  preview: [320, 0],
  approval: [690, 116],
  production: [1000, 0],
} as const;

/** Both versions have the same endpoints and bends. In the direct route the bends lie flat. */
export const route = (stages: ReadonlyArray<Stage>) => {
  const [gateX, depth] = stations.approval;
  const y = stages.includes("approval") ? depth : 0;
  const preview = path().moveTo(stations.build).lineTo(stations.preview);
  const checkpoint = preview
    .lineTo([382, 0])
    .quadTo([402, 0], [418, y * 0.14])
    .lineTo([506, y * 0.86])
    .quadTo([522, y], [542, y])
    .lineTo([gateX, y]);
  const rail = checkpoint
    .lineTo([760, y])
    .quadTo([780, y], [796, y * 0.86])
    .lineTo([884, y * 0.14])
    .quadTo([900, 0], [920, 0])
    .lineTo(stations.production);
  const total = length(rail);

  const position = {
    build: 0,
    preview: length(preview) / total,
    approval: length(checkpoint) / total,
    production: 1,
  };
  return { rail, position };
};

const revision = (ink: Inks): SceneElement =>
  group([
    shape({ geometry: line([0, -41], [0, 0]), stroke: { paint: ink.signal, width: 2 } }),
    shape({ geometry: circle(10), fill: ink.signal }),
    text({ font: mono, size: 23, fill: ink.signal, at: [0, -50], anchor: "baseline" }, commit),
  ]);

// Trace the right pause bar upwards so the two bottom ends meet at the elbow of the check.
const paused = merge(line([-5, -7], [-5, 7]), line([5, 7], [5, -7]));
const checked = merge(line([-9, 0], [-2.5, 6]), line([-2.5, 6], [9, -6.5]));
export const signOff = (when: Span) => track(paused).to(checked, when, { curve: ease.inOut });

interface Run {
  readonly progress?: Anim<number>;
  readonly rail?: Anim<Geometry>;
  readonly gateOpacity?: Anim<number>;
  readonly gateMark?: Anim<Geometry>;
  readonly ink?: Inks;
}

export const pipeline = (
  stages: ReadonlyArray<Stage>,
  { progress = 1, rail, gateOpacity = 1, gateMark = checked, ink = theme }: Run = {},
): SceneElement => {
  const journey = route(stages);

  return group([
    shape({
      geometry: rail ?? journey.rail,
      stroke: { paint: ink.rail, width: 9, cap: "round" },
    }),
    shape({
      geometry: journey.rail,
      stroke: { paint: ink.signal, width: 9, cap: "round" },
      draw: progress,
    }),
    group({ motion: ride(journey.rail, progress) }, revision(ink)),
    stages.map((stage, index) => {
      const gate = stage === "approval";
      const next = stages[index + 1];
      const arrival = journey.position[stage];
      const handoff = next === undefined ? Infinity : journey.position[next];
      const onArrival = <T>(before: T, after: T) =>
        track.map(progress, (p) => (p < arrival ? before : after));
      const scale = track.map(progress, (p) => (p >= arrival && p < handoff ? 1.45 : 1));

      const marker =
        stage === "production"
          ? rect(32, 32, { radius: 5, anchor: "center" })
          : circle(gate ? 21 : 15);
      return group({ key: stage, offset: stations[stage], opacity: gate ? gateOpacity : 1 }, [
        group({ origin: "own", scale }, [
          shape({ geometry: marker, fill: onArrival(ink.rail, ink.signal) }),
          gate &&
            shape({
              geometry: gateMark,
              stroke: {
                paint: onArrival(ink.onRail, ink.paper),
                width: 3.5,
                cap: "round",
              },
            }),
        ]),
        text(
          {
            font: geist,
            weight: 600,
            size: 33,
            letterSpacing: -1.1,
            fill: onArrival(ink.muted, ink.signal),
            at: [0, 60],
            anchor: "baseline",
          },
          stage,
        ),
      ]);
    }),
  ]);
};
