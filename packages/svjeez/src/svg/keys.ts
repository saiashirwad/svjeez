import { channelsOf, valueOf } from "./channels";
import type { Channel, ChannelValue, ChannelValues } from "./channels";
import { easeAt } from "../model/ease-at";
import { EPSILON, ease, isHold } from "../model/time";
import type { Source } from "../model/ir";
import type { Ease, Seconds } from "../model/time";
import { blendPaths } from "../model/paths";
import { isNumber } from "../model/guards";

export interface Key {
  /** Where the motion that starts at this key was written, when tracing. */
  readonly source?: Source;
  readonly t: Seconds;
  readonly values: ChannelValues;
  readonly ease: Ease;
}

const same = (a: ChannelValues, b: ChannelValues): boolean =>
  channelsOf(a).every((target) => valueOf(a, target) === valueOf(b, target));

const FOLD_LANES = new Set(["translate", "rotate", "skew", "width", "height"]);
const FOLD_TOLERANCE = 0.1;

export const foldKeys = (lane: string, keys: ReadonlyArray<Key>): ReadonlyArray<Key> => {
  const [first] = keys;
  if (!first || !FOLD_LANES.has(lane) || keys.length < 3) {
    return keys;
  }
  const targets = channelsOf(first.values);

  const nums = keys.map((key) =>
    targets.map((target) => {
      const value = valueOf(key.values, target);

      return typeof value === "number" && Number.isFinite(value) ? value : undefined;
    }),
  );

  if (nums.some((row) => row.some((value) => value === undefined))) {
    return keys;
  }

  const linear = (index: number): boolean => keys[index]?.ease.kind === "linear";

  const fits = (from: number, to: number): boolean => {
    const start = keys[from];
    const end = keys[to];
    if (!start || !end || !linear(from)) {
      return false;
    }
    const span = end.t - start.t;

    for (let k = from + 1; k < to; k++) {
      const key = keys[k];
      if (!key || !linear(k)) {
        return false;
      }
      const amount = span > 0 ? (key.t - start.t) / span : 0;

      for (let c = 0; c < targets.length; c++) {
        const [a, b, value] = [nums[from]?.[c], nums[to]?.[c], nums[k]?.[c]];
        if (a === undefined || b === undefined || value === undefined) {
          return false;
        }

        if (Math.abs(a + (b - a) * amount - value) > FOLD_TOLERANCE) {
          return false;
        }
      }
    }

    return true;
  };

  const kept: Array<Key> = [first];
  let anchor = 0;

  while (anchor < keys.length - 1) {
    let next = anchor + 1;

    while (next + 1 < keys.length && fits(anchor, next + 1)) {
      next++;
    }
    const key = keys[next];
    if (!key) {
      return keys;
    }
    kept.push(key);
    anchor = next;
  }

  return kept.length === keys.length ? keys : kept;
};

/** Values are printed to three decimals; a dropped key may sit up to half of the last one off the motion that replaces it. */
const HALF_DIGIT = 0.0005 + 1e-12;

/** Stops are printed to a thousandth of a percent of the period at the coarsest; a step edge may move half of that. */
const HALF_STOP = 0.000005;

/** Channels that also flip a dash or a visibility at a threshold, which a straight line does not keep. */
const THRESHOLDS = new Set<Channel>(["draw", "drawStart", "whole"]);

/**
 * Drops keys the motion passes through anyway, in runs of one kind. A run of linear segments becomes one segment when
 * each inner key lies within half a printed digit of the line between the run's ends, at its time. A run of holds evenly
 * spaced in time and value becomes one steps(n) segment under the same bound, each step edge within half a printed stop
 * of its key. The two kinds share no inner key, so thinning one after the other drops nothing twice. The played value
 * is linear between keys, so it strays from the scene by at most half a printed digit more than the rounding of each
 * key already lets it. The first and last keys stay, and a lane whose keys set different channels, or a threshold
 * channel, is left alone.
 */
export const thinKeys = (
  keys: ReadonlyArray<Key>,
  period: Seconds,
  runs: "linear" | "holds",
): ReadonlyArray<Key> => {
  const [first] = keys;
  const last = keys.at(-1);
  if (!first || !last || keys.length < 3) {
    return keys;
  }
  const targets = channelsOf(first.values);

  if (
    targets.some((target) => THRESHOLDS.has(target)) ||
    keys.some((key) => channelsOf(key.values).join() !== targets.join())
  ) {
    return keys;
  }

  const rows = keys.map((key) => targets.map((target) => valueOf(key.values, target)));

  /** Every key strictly between from and to lies on the motion from one to the other, at the share it is given. */
  const between = (from: number, to: number, share: (index: number) => number): boolean => {
    for (let index = from + 1; index < to; index++) {
      const amount = share(index);

      const on = targets.every((_, c) => {
        const [a, b, value] = [rows[from]?.[c], rows[to]?.[c], rows[index]?.[c]];

        return isNumber(a) && isNumber(b) && isNumber(value)
          ? Math.abs(a + (b - a) * amount - value) <= HALF_DIGIT
          : a === b && a === value;
      });

      if (!on) {
        return false;
      }
    }

    return true;
  };

  const eases = (from: number, to: number, test: (curve: Ease) => boolean): boolean =>
    keys.slice(from, to).every((key) => test(key.ease));

  const line = (from: number, to: number): boolean => {
    const [start, end] = [keys[from], keys[to]];

    return (
      start !== undefined &&
      end !== undefined &&
      end.t > start.t &&
      eases(from, to, (curve) => curve.kind === "linear") &&
      between(from, to, (index) => ((keys[index]?.t ?? Number.NaN) - start.t) / (end.t - start.t))
    );
  };

  const stairs = (from: number, to: number): boolean => {
    const [start, end] = [keys[from], keys[to]];
    if (!start || !end || end.t <= start.t || !eases(from, to, isHold)) {
      return false;
    }
    const share = (index: number) => (index - from) / (to - from);

    return (
      keys
        .slice(from + 1, to)
        .every(
          (key, index) =>
            Math.abs(start.t + (end.t - start.t) * share(from + 1 + index) - key.t) <=
            HALF_STOP * period,
        ) && between(from, to, share)
    );
  };

  const kept: Array<Key> = [];
  let anchor = 0;

  while (anchor < keys.length - 1) {
    const start = keys[anchor];
    if (!start) {
      return keys;
    }
    let end = anchor + 1;

    while (end + 1 < keys.length && (runs === "linear" ? line : stairs)(anchor, end + 1)) {
      end++;
    }
    kept.push(
      runs === "holds" && end > anchor + 1 ? { ...start, ease: ease.steps(end - anchor) } : start,
    );
    anchor = end;
  }
  kept.push(last);

  return kept.length === keys.length ? keys : kept;
};

export const moving = (keys: ReadonlyArray<Key>, index: number): boolean => {
  const current = keys[index];
  const next = keys[index + 1];

  return current !== undefined && next !== undefined && !same(current.values, next.values);
};

const blend = (
  target: Channel,
  a: ChannelValue,
  b: ChannelValue | undefined,
  amount: number,
): ChannelValue => {
  if (isNumber(a) && isNumber(b)) {
    return a + (b - a) * amount;
  }

  if (target !== "d" || b === undefined) {
    return a;
  }

  return blendPaths(String(a), String(b), amount);
};

export const channelsAt = (keys: ReadonlyArray<Key>, t: Seconds): ChannelValues => {
  const index = keys.findLastIndex((key) => key.t <= t + EPSILON);
  const [from, to] = [keys[index], keys[index + 1]];

  if (!from) {
    throw new Error(`No animation key at or before ${t}.`);
  }
  if (!to) {
    return from.values;
  }
  const amount = easeAt(from.ease, (t - from.t) / (to.t - from.t));

  // SAFETY: from.values and the result share their keys, each a Channel name with a value of that target's kind.
  return Object.fromEntries(
    channelsOf(from.values).map((target) => {
      const value = valueOf(from.values, target);
      if (value === undefined) {
        throw new Error(`Channel ${target} has no value.`);
      }
      return [target, blend(target, value, valueOf(to.values, target), amount)];
    }),
  ) as ChannelValues;
};
