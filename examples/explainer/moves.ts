import { ease, track } from "svjeez";
import type { Paint, Vec } from "svjeez";
import { BLIP } from "../blip";
import { theme } from "../theme";

/** How long a hop takes, in seconds. Every move fits in one hop and starts over with the next. */
export const HOP = 1.5;

/** Crouches, stretches through the air and splats on landing, for Blip's `stretch`. */
export const boing = () =>
  track<Vec>([
    [0.1, [1, 1]],
    [0.4, [1.4, 0.5]],
    [0.52, [0.7, 1.38]],
    [0.77, [0.9, 1.12]],
    [1.12, [0.85, 1.25]],
    [1.22, [1.55, 0.45]],
    [1.35, [0.9, 1.12]],
    [1.5, [1, 1], ease.pop],
  ]).loop(HOP);

/** Runs the bulb through the palette, for Blip's `glow`. */
export const flash = () =>
  track<Paint>([
    [0.35, BLIP.yellow],
    [0.45, theme.red],
    [0.65, theme.cyan],
    [0.85, theme.green],
    [1.05, theme.magenta],
    [1.25, theme.red],
    [1.5, BLIP.yellow],
  ]).loop(HOP);

/** Looks left, up, right and down, for Blip's `look`. */
export const glance = () =>
  track<Vec>([
    [0.15, [0, 0]],
    [0.25, [-14, 0]],
    [0.45, [-14, 0]],
    [0.55, [0, -9]],
    [0.85, [0, -9]],
    [0.95, [14, 0]],
    [1.1, [14, 0]],
    [1.2, [0, 7]],
    [1.5, [0, 0]],
  ]).loop(HOP);

const pedal = (x: number, first: number, second: number) => ({
  offset: track<Vec>([
    [0.35, [0, 0]],
    [0.45, [x, first]],
    [0.58, [x, second], ease.inOut],
    [0.71, [x, first], ease.inOut],
    [0.84, [x, second], ease.inOut],
    [0.97, [x, first], ease.inOut],
    [1.1, [x, second], ease.inOut],
    [1.3, [0, 0]],
  ]).loop(HOP),
});

/** Pedals in the air, one foot up while the other is down, for Blip's `feet`. */
export const kick = () => ({ left: pedal(-18, 18, 2), right: pedal(18, 2, 18) });

/** Turns once in the air, for Blip's `body`. */
export const flip = () => ({
  rotate: track([
    [0.4, 0],
    [1.15, 360, ease.inOut],
  ]).loop(HOP),
});
