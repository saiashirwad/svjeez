import { channelsOf, valueOf } from "./channels";
import type { Channel, ChannelValue, ChannelValues } from "./channels";
import { easeAt } from "../model/ease-at";
import { EPSILON } from "../model/time";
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
