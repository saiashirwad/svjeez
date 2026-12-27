import { timeline } from "svjeez";

export const W = 960;
export const H = 540;

/** The fall, beat by beat. `dawn` brings back the sky that `dark` starts from. */
export const t = timeline({
  dark: 0.5,
  accrete: 1.3,
  open: 0.4,
  lens: 0.8,
  hud: 1.2,
  ignite: 0.8,
  title: 3.8,
  collapse: 0.5,
  fall: 1.1,
  black: 0.4,
  dawn: 1.2,
});

export const WHITE = "#FFF6E6";

/** The disk's plane: tipped 12 degrees and seen almost edge on. */
export const TILT = { rotate: -12, scale: [1, 0.22], origin: "own" } as const;
