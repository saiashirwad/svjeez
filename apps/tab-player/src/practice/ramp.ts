import { Schema } from "effect";

/** A tempo ramp: start at `start` bpm, add `step` every `every` loop passes, stop at `max`. */
export const Ramp = Schema.Struct({
  start: Schema.Finite,
  step: Schema.Finite,
  every: Schema.Int.check(Schema.isGreaterThanOrEqualTo(1)),
  max: Schema.Finite,
});
export type Ramp = typeof Ramp.Type;

/** The tempo for the pass after `passes` completed ones: the start, plus a step every `every` passes, held at `max`. */
export const bpmAfter = (ramp: Ramp, passes: number): number => {
  const next = ramp.start + ramp.step * Math.floor(passes / Math.max(1, ramp.every));

  return ramp.step < 0 ? Math.max(ramp.max, next) : Math.min(ramp.max, next);
};

/** The ramp's fields as typed in the panel, as text. */
export interface RampDraft {
  readonly start: string;
  readonly step: string;
  readonly every: string;
  readonly max: string;
}

/** The ramp a draft says, or nothing where a field isn't a number or the step would never reach `max`. */
export const parseRamp = (draft: RampDraft): Ramp | undefined => {
  const [start, step, every, max] = [draft.start, draft.step, draft.every, draft.max].map((text) =>
    text.trim() === "" ? Number.NaN : Number(text),
  );

  return start !== undefined &&
    step !== undefined &&
    every !== undefined &&
    max !== undefined &&
    [start, step, every, max].every(Number.isFinite) &&
    start >= 30 &&
    start <= 240 &&
    max >= 30 &&
    max <= 240 &&
    Number.isInteger(every) &&
    every >= 1 &&
    step !== 0 &&
    (step > 0 ? max >= start : max <= start)
    ? { start, step, every, max }
    : undefined;
};

/** What the player was doing at one moment: the cursor, and the loop it repeats, in seconds. */
export interface Moment {
  readonly time: number;
  readonly playing: boolean;
  readonly loop: readonly [number, number] | null;
}

/** How near the loop's ends a jump must start and land to count as the player wrapping, in seconds. */
export const WRAP_WINDOW = 0.5;

/**
 * Whether the player went around its loop between two moments: it plays, repeats the same loop, and the cursor jumped
 * back from the loop's last stretch to its first. A seek elsewhere in the loop is not a pass.
 */
export const wrapped = (before: Moment, after: Moment): boolean => {
  const [start, end] = before.loop ?? [0, 0];

  return (
    before.playing &&
    after.playing &&
    before.loop !== null &&
    after.loop !== null &&
    Math.abs(after.loop[0] - start) < 1e-3 &&
    Math.abs(after.loop[1] - end) < 1e-3 &&
    after.time < before.time &&
    before.time >= end - Math.min(WRAP_WINDOW, (end - start) / 2) &&
    before.time <= end + WRAP_WINDOW &&
    after.time <= start + WRAP_WINDOW
  );
};

/** A ramp as people say it: `70→100 bpm +4 / 2 passes`. */
export const rampLabel = ({ start, step, every, max }: Ramp): string =>
  `${start}→${max} bpm ${step < 0 ? "−" : "+"}${Math.abs(step)} / ${every} ${every === 1 ? "pass" : "passes"}`;

/** The ramp a drill starts with at `bpm`: from 70% of it up to it, 4 bpm more every 2 passes. */
export const draftAt = (bpm: number): RampDraft => {
  const top = Math.max(40, Math.min(240, Math.round(bpm)));

  return {
    start: String(Math.max(30, Math.round(top * 0.7))),
    step: "4",
    every: "2",
    max: String(top),
  };
};
