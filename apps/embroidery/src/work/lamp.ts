/**
 * The lamp over the card. Silk catches light by the way its floats lie: a float's tone is scattered by hand at draw
 * time, and the light then lifts it toward the next tone up the silk's ramp or sinks it toward the next one down,
 * by how its bin of float directions faces the lamp. That happens in CSS, from one custom property per bin, so a
 * moving lamp redraws nothing.
 */
import { SLOTS, TONES } from "./materials.ts";
import { BINS } from "./phulkari.ts";

/** How many tones a bin that catches the light fully (or not at all) moves a float, in tones per unit of light. */
const REACH = 1.5;

/** The light on each bin of float directions, 0 in shadow to 1 fully lit, from a lamp in direction `angle` (radians). Floats lying across the lamp catch it; those pointing at it don't. A `strength` below 1 evens the light out. */
export const litAt = (angle: number, strength: number) =>
  Array.from(
    { length: BINS },
    (_, bin) => 0.5 + (Math.abs(Math.sin((bin * Math.PI) / BINS - angle)) - 0.5) * strength,
  );

/** The lamp straight overhead, as the card was lit before it moved. */
export const OVERHEAD = -Math.PI / 2;

/** A tone as the light leaves it: toward the next tone up by `up`, or the next down by `down` (CSS percentages). */
const lit = (tone: (at: number) => string, at: number, up: string, down: string) => {
  const raised =
    at < TONES.length - 1 ? `color-mix(in oklab, ${tone(at)}, ${tone(at + 1)} ${up})` : tone(at);
  return at > 0 ? `color-mix(in oklab, ${raised}, ${tone(at - 1)} ${down})` : raised;
};

/**
 * The page's lamp CSS. `--lit-<bin>` is the light on a bin, the card's own once the lamp moves it and the overhead
 * lamp's anywhere else, and `--<slot>-<tone>-a<bin>` each silk's tone for that bin, from the page's tones.
 */
export const lampCSS = `:root{${litAt(OVERHEAD, 1)
  .map((l, bin) => `--lit-${bin}:${l.toFixed(3)};`)
  .join("")}}
:root,.card{${Array.from({ length: BINS }, (_, bin) => [
  `--up-${bin}:max(0%,calc((var(--lit-${bin}) - 0.5) * ${REACH * 100}%));`,
  `--down-${bin}:max(0%,calc((0.5 - var(--lit-${bin})) * ${REACH * 100}%));`,
  ...SLOTS.flatMap((slot) =>
    TONES.map(
      (name, at) =>
        `--${slot}-${name}-a${bin}:${lit((i) => `var(--${slot}-${TONES[i]})`, at, `var(--up-${bin})`, `var(--down-${bin})`)};`,
    ),
  ),
])
  .flat()
  .join("")}}`;

/** A slot's tones, as the overhead lamp leaves them in each bin, for a picture that stands alone. */
export const overheadTones = (
  slot: (typeof SLOTS)[number],
  tones: ReadonlyArray<readonly [string, string]>,
) =>
  litAt(OVERHEAD, 1).flatMap((l, bin) =>
    TONES.map(
      (name, at) =>
        [
          `${slot}-${name}-a${bin}`,
          lit(
            (i) => tones[i]?.[1] ?? "",
            at,
            `${Math.max(0, (l - 0.5) * REACH * 100).toFixed(1)}%`,
            `${Math.max(0, (0.5 - l) * REACH * 100).toFixed(1)}%`,
          ),
        ] as const,
    ),
  );
