import { isArray, isString } from "../model/guards";
import { SceneError } from "../model/scene-error";
import type { Seconds } from "../model/time";
import type { Curve } from "./spring";

/** What a `series({ share })` tweens across its seams. */
export interface SeriesShare {
  /** The key, or keys, of the nodes that carry over: one node with that key in each child that has it. */
  readonly keys: string | ReadonlyArray<string>;
  /**
   * Seconds the tween takes, centered on the seam. Left out, it is the overlap of the two children (with a negative
   * `gap`), and with no overlap the node snaps from one child's version to the next.
   */
  readonly duration?: Seconds;
  readonly curve?: Curve;
}

export type Share = string | ReadonlyArray<string> | SeriesShare;

export interface Seams {
  readonly keys: ReadonlyArray<string>;
  readonly duration?: Seconds;
  readonly curve?: Curve;
}

export const seamsOf = (share: Share): Seams => {
  const given: SeriesShare = isString(share) || isArray(share) ? { keys: share } : share;
  const keys = isString(given.keys) ? [given.keys] : [...given.keys];

  if (keys.length === 0 || keys.some((key) => !isString(key) || key === "")) {
    throw new SceneError(
      `series({ share }) needs one key or more, got ${JSON.stringify(given.keys)}.`,
      'Name the keyed node every child draws, as in series({ share: "horizon" }, [...]).',
    );
  }

  if (given.duration !== undefined && !(given.duration >= 0 && Number.isFinite(given.duration))) {
    throw new SceneError(
      `series({ share }) needs a duration of 0 or more seconds, got ${given.duration}.`,
    );
  }

  return {
    keys,
    ...(given.duration !== undefined && { duration: given.duration }),
    ...(given.curve !== undefined && { curve: given.curve }),
  };
};
