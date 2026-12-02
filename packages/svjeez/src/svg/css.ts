import { channelsOf, formatValue, valueOf } from "./channels";
import type { ChannelValues } from "./channels";
import type { Canvas } from "./compile";
import { num } from "../model/format";
import { foldKeys, moving, thinKeys } from "./keys";
import type { Key } from "./keys";
import { DEFAULT_EASE, ease, isHold } from "../model/time";
import type { Ease, Seconds } from "../model/time";

export type Emit = "value" | "visibility" | "dash";

const seconds = (canvas: Canvas, scene: Seconds): string => `${num(scene / canvas.playbackRate)}s`;

const short = (value: number): string => num(value).replace(/^(-?)0\./, "$1.");

const timing = (curve: Ease): string => {
  switch (curve.kind) {
    case "linear":
      return "linear";
    case "bezier":
      return `cubic-bezier(${curve.points.map(short).join(",")})`;
    case "steps":
      return `steps(${curve.count})`;
  }
};

const BASE_TIMING = timing(DEFAULT_EASE);

interface Stops {
  /** The percent of each key. */
  readonly at: ReadonlyArray<string>;
  /** For each key, the stop just before the next one when that segment is a hold, else undefined. */
  readonly before: ReadonlyArray<string | undefined>;
}

/** `down` rounds each stop to the tick at or before its time, so a step that lands at t is already in force at t. */
const percents = (lane: string, keys: ReadonlyArray<Key>, period: Seconds, down = false): Stops => {
  for (const places of [3, 4, 5, 6]) {
    const at = keys.map((key) => (key.t / period) * 100);

    const out = at.map(
      (value) =>
        `${num(down ? Math.floor(value * 10 ** places + 1e-6) / 10 ** places : value, places)}%`,
    );

    if (new Set(out).size !== out.length) {
      continue;
    }
    const taken = new Set(out);
    const step = 10 ** -places;

    const before = keys.map((key, index) => {
      const next = at[index + 1];
      const current = out[index];
      if (
        next === undefined ||
        current === undefined ||
        !moving(keys, index) ||
        !isHold(key.ease)
      ) {
        return undefined;
      }
      const stop = `${num(Number(num(next, places)) - step, places)}%`;

      if (taken.has(stop) || Number.parseFloat(stop) <= Number.parseFloat(current)) {
        return undefined;
      }
      taken.add(stop);

      return stop;
    });

    return { at: out, before };
  }

  throw new Error(
    `Two keys of ${lane} are too close to tell apart on a ${num(period)}s timeline: ${keys.map((key) => key.t).join(", ")}.`,
  );
};

interface Frames {
  /** Each stop group: its selectors, the timing it says for itself, and what it sets. */
  readonly blocks: ReadonlyArray<{
    readonly selectors: string;
    readonly suffix: string;
    readonly set: string;
  }>;
  readonly timing: string;
}

const frames = (
  lane: string,
  emit: Emit,
  all: ReadonlyArray<Key>,
  period: Seconds,
  holds: boolean,
  joins: boolean,
): Frames => {
  const folded = emit === "value" ? foldKeys(lane, all) : all;
  const keys = joins ? joinedKeys(folded, period) : folded;
  const counts = new Map<string, number>();
  keys.forEach((key, index) => {
    if (moving(keys, index) && !(holds && isHold(key.ease))) {
      counts.set(timing(key.ease), (counts.get(timing(key.ease)) ?? 0) + 1);
    }
  });

  const [laneTiming] = [...counts].reduce<[string, number]>(
    (best, entry) => (entry[1] > best[1] ? entry : best),
    [BASE_TIMING, counts.get(BASE_TIMING) ?? 0],
  );

  const blocks = new Map<string, { selectors: Array<string>; suffix: string; set: string }>();
  const stops = percents(lane, keys, period, emit === "visibility");
  const { at } = stops;
  const before = holds ? stops.before : stops.before.map(() => undefined);
  keys.forEach((key, index) => {
    const own = timing(key.ease);
    const beforeStop = before[index];
    const held = beforeStop !== undefined;

    const suffix =
      moving(keys, index) && !held && own !== laneTiming ? `animation-timing-function:${own}` : "";

    const set = cssDeclarations(lane, emit, key.values);
    const id = `${set};${suffix}`;
    const block = blocks.get(id) ?? { selectors: [], suffix, set };

    const stop = at[index];
    if (stop === undefined) {
      throw new Error(`Missing CSS stop for key ${index} of ${lane}.`);
    }
    block.selectors.push(stop, ...(beforeStop === undefined ? [] : [beforeStop]));
    blocks.set(id, block);
  });

  return {
    blocks: [...blocks.values()].map(({ selectors, suffix, set }) => ({
      selectors: selectors.join(","),
      suffix,
      set,
    })),
    timing: laneTiming,
  };
};

/**
 * The stops of one lane. A hold is written as a stop just before the next key, unless saying steps(1) once is shorter.
 * Evenly spaced holds may be said as one steps(n) segment instead, when that is shorter.
 */
const cssFrames = (
  lane: string,
  emit: Emit,
  all: ReadonlyArray<Key>,
  period: Seconds,
  joins = false,
): Frames => {
  const shortest = (keys: ReadonlyArray<Key>): Frames => {
    const classic = frames(lane, emit, keys, period, false, joins);

    const said =
      classic.timing === timing(ease.hold)
        ? `animation-timing-function:${classic.timing};`.length
        : 0;

    if (emit === "visibility") {
      return classic;
    }
    const exact = frames(lane, emit, keys, period, true, joins);

    return bodyOf(exact).length <= bodyOf(classic).length + said ? exact : classic;
  };

  const plain = shortest(all);
  const holds = emit === "value" ? thinKeys(all, period, "holds") : all;

  if (holds === all) {
    return plain;
  }
  const stepped = shortest(holds);
  const cost = (each: Frames) =>
    bodyOf(each).length + (each.timing === BASE_TIMING ? 0 : each.timing.length);

  return cost(stepped) < cost(plain) ? stepped : plain;
};

const bodyOf = (frames: Frames): string =>
  frames.blocks
    .map(({ selectors, suffix, set }) => `${selectors}{${set}${suffix && `;${suffix}`}}`)
    .join("");

/** What two lanes must share to run in one @keyframes: when each stop falls, how it eases, and the clock it runs on. */
const skeleton = (frames: Frames, lane: { readonly period: Seconds; readonly snapped: Seconds }) =>
  [
    frames.timing,
    lane.period,
    lane.snapped,
    ...frames.blocks.map(({ selectors, suffix }) => `${selectors}|${suffix}`),
  ].join("/");

export interface Group {
  readonly body: string;
  readonly timing: string;
  readonly snapped: Seconds;
}

/** An element's lanes with the same stops and clock become one @keyframes. */
export const cssGroups = (
  lanes: ReadonlyArray<{
    readonly key: string;
    readonly emit: Emit;
    readonly keys: ReadonlyArray<Key>;
    readonly period: Seconds;
    readonly snapped: Seconds;
    readonly joins?: boolean;
  }>,
): Array<Group> => {
  const groups = new Map<string, { frames: Array<Frames>; snapped: Seconds }>();

  for (const lane of lanes) {
    const frames = cssFrames(lane.key, lane.emit, lane.keys, lane.period, lane.joins);
    const id = skeleton(frames, lane);
    const group = groups.get(id) ?? { frames: [], snapped: lane.snapped };

    group.frames.push(frames);
    groups.set(id, group);
  }

  return [...groups.values()].map(({ frames, snapped }) => {
    const [first] = frames;
    if (!first) {
      throw new Error("An animation group must contain frames.");
    }
    return {
      body: bodyOf({
        timing: first.timing,
        blocks: first.blocks.map((block, index) => ({
          ...block,
          set: frames
            .map((each) => {
              const matching = each.blocks[index];
              if (!matching) {
                throw new Error("Grouped animations must have matching stops.");
              }
              return matching.set;
            })
            .join(";"),
        })),
      }),
      timing: first.timing,
      snapped,
    };
  });
};

/** A length in px, with no unit on zero. */
export const length = (value: number): string => {
  const text = formatValue(value);

  return text === "0" ? text : `${text}px`;
};

const isWhole = (values: ChannelValues): boolean =>
  values.drawStart === undefined && (values.whole ?? ((values.draw ?? 0) >= 1 ? 1 : 0)) === 1;

/**
 * A dash pattern ends in caps, so a closed shape drawn in full would lack the join at its first vertex. Once the draw is whole its dashes are
 * dropped. A dash list only flips between two stops (halfway), so each flip gets a stop a hair before or after the key, holding the dashes.
 * Only lanes of closed shapes ask for this: an open stroke has no join to lose, so it keeps its stops.
 */
const joinedKeys = (keys: ReadonlyArray<Key>, period: Seconds): ReadonlyArray<Key> => {
  const step = period / 50_000;

  return keys.flatMap((key, index): Array<Key> => {
    if (!isWhole(key.values)) {
      return [key];
    }
    const whole = { ...key, values: { ...key.values, whole: 1 } };
    const [previous, next] = [keys[index - 1], keys[index + 1]];
    const before = previous && !isWhole(previous.values);
    const after = next && !isWhole(next.values);

    return [
      ...(before ? [{ ...key, t: key.t - step, values: { ...key.values, whole: 0 } }] : []),
      whole,
      ...(after ? [{ ...key, t: key.t + step, values: { ...key.values, whole: 0 } }] : []),
    ];
  });
};

/** Only the stops around a whole draw say their dashes; every other stop leaves the pinned "1 2" alone. */
const dashed = (values: ChannelValues): string =>
  values.whole === undefined ? "" : `;stroke-dasharray:${values.whole === 1 ? "none" : "1 2"}`;

export const cssDeclarations = (lane: string, emit: Emit, values: ChannelValues): string => {
  if (emit === "visibility") {
    return `visibility:${values.opacity === 0 ? "hidden" : "visible"}`;
  }

  if (values.drawStart !== undefined) {
    const from = values.drawStart;
    const length = Math.max(0, (values.draw ?? 0) - from);
    const dash = `stroke-dasharray:${num(length)} 2;stroke-dashoffset:${num(-from)}`;

    return emit === "dash" ? dash : `${dash};visibility:${length > 0 ? "visible" : "hidden"}`;
  }

  if (emit === "dash") {
    return `stroke-dashoffset:${num(1 - (values.draw ?? 0))}${dashed(values)}`;
  }

  switch (lane) {
    case "translate":
      return `translate:${length(values.x ?? 0)} ${length(values.y ?? 0)}`;
    case "rotate":
      return `rotate:${formatValue(values.rotate)}deg`;
    case "skew":
      return `transform:skewX(${formatValue(values.skew)}deg)`;
    case "offset-distance":
      return `offset-distance:${formatValue(values.offsetDistance)}%`;
    case "scale":
      if (values.scaleY === undefined) {
        return `scale:${formatValue(values.scale)}`;
      }

      return `scale:${formatValue(values.scale ?? 1)} ${formatValue(values.scaleY)}`;
    case "draw": {
      const drawn = values.draw ?? 0;

      return `stroke-dashoffset:${num(1 - drawn)}${dashed(values)};visibility:${drawn > 0 ? "visible" : "hidden"}`;
    }

    default: {
      const [target] = channelsOf(values);

      if (!target) {
        throw new Error(`Lane ${lane} has no value.`);
      }
      const value = valueOf(values, target);

      return `${lane}:${formatValue(value)}`;
    }
  }
};

export const classBody = (
  canvas: Canvas,
  lanes: ReadonlyArray<{ readonly snapped: Seconds }>,
  names: ReadonlyArray<string>,
  timings: ReadonlyArray<string>,
): string => {
  const off = lanes.some((lane) => lane.snapped !== canvas.duration);

  return [
    `animation-name:${names.join(",")}`,
    off && `animation-duration:${lanes.map((lane) => seconds(canvas, lane.snapped)).join(",")}`,
    !canvas.loop &&
      off &&
      `animation-iteration-count:${lanes.map((lane) => Math.round(canvas.duration / lane.snapped)).join(",")}`,
    timings.some((entry) => entry !== BASE_TIMING) &&
      `animation-timing-function:${timings.join(",")}`,
  ]
    .filter(Boolean)
    .join(";");
};

export const baseRule = (canvas: Canvas): string =>
  `.${canvas.prefix}a{animation-duration:${seconds(canvas, canvas.duration)};animation-iteration-count:${canvas.loop ? "infinite" : 1};animation-fill-mode:both;animation-timing-function:${BASE_TIMING};animation-delay:var(--t0,0s)}`;

export const REDUCED_MOTION = "@media (prefers-reduced-motion:reduce){";

export const freezeRule = (
  canvas: Canvas,
  hasRules: boolean,
  stills: ReadonlyArray<string>,
): string =>
  canvas.stillAt === undefined || (!hasRules && stills.length === 0)
    ? ""
    : `${REDUCED_MOTION}${hasRules ? `.${canvas.prefix}a{animation-delay:-${seconds(canvas, canvas.stillAt)}!important;animation-play-state:paused!important}` : ""}${stills.join("")}}`;
