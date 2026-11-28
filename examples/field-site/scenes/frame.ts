import { required } from "../../required.ts";
import { group, moved, path, rect, sequence, shape, span, text, track } from "svjeez";
import { intro } from "./annotations";
import { HEIGHT, STEP, UNIT, WIDTH, equipotential } from "./field";
import { COOL, INK, MUTED, TEXT, WARM, mono } from "./style";

/** The engineering frame: a hairline border, rulers along the top and left in u, and a scale bar. On the intro clock the border and ticks draw in and the numbers follow them. */
const marksFixture = (length: number, every: number) =>
  Array.from(
    { length: Math.floor((length - 40) / every) },
    (_, index) => 20 + every * (index + 1),
  ).filter((at) => at < length - 20);

const numbersFixture = (length: number) =>
  Array.from({ length: Math.floor(length / UNIT) - 1 }, (_, index) => (index + 1) * UNIT);

const drawnFixture = (start: number, duration: number) => track(0).to(1, span(start, duration));

const shownFixture = (at: number, length: number) =>
  track(0).to(1, span(0.1 + (0.8 * at) / length, 0.25));

const ticksFixture = (length: number, every: number, long: number, across: boolean) =>
  marksFixture(length, every).reduce(
    (drawn, at) =>
      across
        ? drawn.moveTo([at, 20]).lineTo([at, 20 + long])
        : drawn.moveTo([20, at]).lineTo([20 + long, at]),
    path(),
  );

export const rulers = () => {
  const hair = { paint: "#3A4556", width: 1 } as const;

  return sequence({ clock: intro }, [
    group([
      shape({
        geometry: moved(rect(WIDTH - 40, HEIGHT - 40), [20, 20]),
        stroke: { paint: "#1E2633", width: 1 },
        draw: drawnFixture(0, 1),
      }),
      shape({
        geometry: ticksFixture(WIDTH, 20, 4, true),
        stroke: hair,
        draw: drawnFixture(0.1, 0.8),
      }),
      shape({
        geometry: ticksFixture(HEIGHT, 20, 4, false),
        stroke: hair,
        draw: drawnFixture(0.1, 0.8),
      }),
      shape({
        geometry: ticksFixture(WIDTH, UNIT, 9, true),
        stroke: hair,
        draw: drawnFixture(0.1, 0.8),
      }),
      shape({
        geometry: ticksFixture(HEIGHT, UNIT, 9, false),
        stroke: hair,
        draw: drawnFixture(0.1, 0.8),
      }),
      numbersFixture(WIDTH).map((at) =>
        text(
          {
            key: `x-${at}`,
            opacity: shownFixture(at, WIDTH),
            font: mono,
            size: 10,
            fill: MUTED,
            at: [at + 4, 31],
            anchor: [0, 0.5],
          },
          String(at / UNIT),
        ),
      ),
      numbersFixture(HEIGHT).map((at) =>
        text(
          {
            key: `y-${at}`,
            opacity: shownFixture(at, HEIGHT),
            font: mono,
            size: 10,
            fill: MUTED,
            at: [33, at + 8],
            anchor: [0, 0.5],
          },
          String(at / UNIT),
        ),
      ),
      shape({
        geometry: path()
          .moveTo([60, 950])
          .lineTo([60, 958])
          .lineTo([60 + UNIT, 958])
          .lineTo([60 + UNIT, 950]),
        stroke: { paint: TEXT, width: 1.5 },
        draw: drawnFixture(0.6, 0.4),
      }),
      text(
        {
          font: mono,
          size: 12,
          fill: TEXT,
          at: [60 + UNIT + 12, 958],
          anchor: [0, 0.5],
          opacity: shownFixture(HEIGHT, HEIGHT),
        },
        "1 u",
      ),
    ]),
  ]);
};

const LEVELS = Array.from({ length: 13 }, (_, index) => (index - 6) * STEP).filter(
  (level) => level !== 0,
);

/** Without WebGPU: the equipotentials of the charges where they start, worked out when the scene builds. */
export const fallback = () =>
  group({ clip: rect(WIDTH, HEIGHT) }, [
    shape({ geometry: rect(WIDTH, HEIGHT), fill: INK }),
    LEVELS.map((value) =>
      shape({
        key: `level-${value}`,
        geometry: equipotential(value, 8).reduce(
          (drawn, points) =>
            points
              .slice(1)
              .reduce((more, point) => more.lineTo(point), drawn.moveTo(required(points[0]))),
          path(),
        ),
        stroke: { paint: value > 0 ? WARM : COOL, width: 1.2 },
        opacity: 0.25 + 0.1 * Math.abs(value),
      }),
    ),
  ]);
