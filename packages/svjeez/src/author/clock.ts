import { SceneError } from "../model/scene-error";
import type { Seconds } from "../model/time";
import { checkName } from "./names";
import { checkWindow, isWhen } from "./span";
import type { Interval } from "./span";

/** A clock that page code can drive: a part of the scene that counts its own `over` seconds, and plays at `start` in the static file. */
export interface Clock {
  readonly name: string;
  readonly start: Seconds;
  readonly duration: Seconds;
}

class Named implements Clock {
  constructor(
    readonly name: string,
    readonly start: Seconds,
    readonly duration: Seconds,
  ) {}
}

// eslint-disable-next-line @nkzw/no-instanceof -- A clock must be created by clock(), not merely resemble its public interface.
export const isClock = (value: unknown): value is Clock => value instanceof Named;

/** A clock named `name` that runs `demo.duration` seconds, and plays at `demo.start` in the plain SVG. */
export const clock = (name: string, demo: Interval): Clock => {
  checkName(name, "clock()", 'clock("open", span(1, 0.4))');

  if (!isWhen(demo) || demo.duration === undefined) {
    throw new SceneError(
      `clock("${name}") needs the span it plays at in the static file, with a length, got ${String(demo)}.`,
      `Write it as clock("${name}", span(1, 0.4)).`,
    );
  }

  checkWindow(demo.start, demo.duration, `clock("${name}")`);

  return new Named(name, demo.start, demo.duration);
};
