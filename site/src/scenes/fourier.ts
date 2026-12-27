import { plane, tex } from "@svjeez/math";
import {
  circle,
  ease,
  enter,
  exit,
  group,
  line,
  morph,
  rect,
  scene,
  shape,
  span,
  text,
  track,
} from "svjeez";
import type { Child, Vec } from "svjeez";
import { theme } from "../../../examples/theme";
import { chrome } from "./kit";

const W = 504;
const H = 340;
const D = 12;

/** Pixels for a square wave of height 1. */
const A = 46;
const CX = 116;
const CY = 204;
const X0 = 248;
const X1 = 480;

const steady = { curve: ease.linear };
const smooth = { curve: ease.bezier(1 / 3, 0, 2 / 3, 1) };

/** A beat: the pen crosses the plot as the first circle turns once, then goes back as another circle joins. */
const [turn, pause] = span(1.2, 1.8).chain(0.45);
const BEAT = turn.duration + pause.duration;

/** When circle `i` joins, and its term with it. */
const joins = (i: number) => (i === 0 ? span(0.5, 0.6) : pause.shift((i - 1) * BEAT));

const circles = [theme.blue, theme.green, theme.orange, theme.magenta].map((color, i) => {
  const n = 2 * i + 1;

  return { n, color, radius: (4 * A) / (Math.PI * n), size: track(0).to(1, joins(i), smooth) };
});

/** Turns a group counterclockwise about its own [0, 0], `n` times in each beat. */
const spin = (n: number) => ({
  origin: "own" as const,
  rotate: track(0)
    .to(-360 * n, turn, steady)
    .to(-360 * n, pause)
    .repeat({ until: D }),
});

/** The circles, each turning on the tip of the one before, and `rider` on the last tip. */
const chain = (rider: Child, drawn?: (each: (typeof circles)[number]) => Child): Child =>
  circles.reduceRight<Child>(
    (next, each) =>
      group(spin(each.n), [
        drawn?.(each),
        group({ at: each.size.map((size): Vec => [size * each.radius, 0]) }, next),
      ]),
    rider,
  );

const pen = track(X0).to(X1, turn, steady).to(X0, pause, smooth).repeat({ until: D });
const shown = enter(span(0.9, 0.4));

const graph = plane({ x: [0, 2 * Math.PI], y: [-60, 60], size: [X1 - X0, 120] });

const opening = String.raw`f(t) \approx \frac{4}{\pi}\Bigl(\color{blue}\sin t`;
const closing = String.raw`\color{blue}\Bigr)`;

/** What each later circle adds to the formula. A plus keeps the color of the term before it. */
const terms = [
  String.raw`\color{blue} + \color{green}\frac{\sin 3t}{3}`,
  String.raw`\color{green} + \color{orange}\frac{\sin 5t}{5}`,
  String.raw`\color{orange} + \color{magenta}\frac{\sin 7t}{7}`,
  String.raw`\color{magenta} + \cdots`,
];

/** Draws `source` alone, where it falls after the opening and the first `count` terms. */
const after = (count: number, source: string) =>
  String.raw`\phantom{${opening}${terms.slice(0, count).join("")}}${source}`;

/** Its left edge centers the formula at its longest. */
const formula = { size: 17, at: [72, 56], fill: theme.text, colors: theme } as const;

const written = span(2);

export default scene(
  {
    size: [W, H],
    duration: D,
    title: "Fourier series",
    desc: "Four circles for the odd harmonics join one at a time, each spinning on the tip of the one before at 1, 3, 5 and 7 times the base rate. A faint line carries the tip's height to a plot on the right, which traces sin t, then sin t + sin 3t / 3, and so on, each sum closer to the square wave drawn faintly behind, while the formula above gains a colored term for every circle.",
    theme,
    still: turn.start + 4 * BEAT + turn.duration / 4,
  },
  () => [
    chrome([W, H], "fourier.ts"),
    group({ motion: exit(span(D - 0.5, 0.5)) }, [
      group({ motion: enter(span(0.3, 0.6)) }, [
        shape({ geometry: line([X0 - 6, CY], [X1 + 4, CY]), stroke: { paint: theme.raised } }),
        shape({
          geometry: line([X0, CY - A - 22], [X0, CY + A + 22]),
          stroke: { paint: theme.raised },
        }),
        shape({
          geometry: line(
            [X0, CY - A],
            [(X0 + X1) / 2, CY - A],
            [(X0 + X1) / 2, CY + A],
            [X1, CY + A],
          ),
          stroke: { paint: theme.border, width: 1.25, dash: [3, 4] },
          opacity: track(0.6).to(1, span(joins(4).start, 0.6)),
        }),
      ]),
      circles.map((_, i) => {
        const run = turn.shift(i * BEAT);
        const drawn = track(0).set(1, run);

        return group(
          {
            clip: track(0)
              .set(X0, run)
              .to(X1, run, steady)
              .set(W, span(run.end))
              .map((x) => rect(x, H)),
            opacity: i < 3 ? drawn.to(0.24, joins(i + 1)) : drawn,
          },
          shape({
            geometry: graph.plot(
              (t) =>
                circles
                  .slice(0, i + 1)
                  .reduce((sum, { n, radius }) => sum + radius * Math.sin(n * t), 0),
              { samples: 12 * (i + 1) },
            ),
            at: [X0, CY - 60],
            stroke: { paint: theme.yellow, width: 2, join: "round", cap: "round" },
          }),
        );
      }),
      group(
        { clip: pen.map((x) => rect(x, H)), motion: shown },
        group(
          { at: [CX, CY] },
          chain(
            shape({
              geometry: line([0, 0], [X1, 0]),
              stroke: { paint: theme.border },
              opacity: 0.7,
            }),
          ),
        ),
      ),
      group(
        { at: [CX, CY] },
        chain(
          shape({ geometry: circle(3), fill: theme.text, motion: shown }),
          ({ color, radius, size }) =>
            group({ origin: "own", scale: size }, [
              shape({
                geometry: circle(radius),
                stroke: { paint: color, width: 1.25 },
                opacity: 0.45,
              }),
              shape({ geometry: line([0, 0], [radius, 0]), stroke: { paint: color, width: 2 } }),
              shape({ geometry: circle(2), fill: color }),
            ]),
        ),
      ),
      // The mirror cancels the chain's sideways reach; its vertical reach turns with the last tip.
      group(
        { origin: "own", at: pen.map((x): Vec => [x, CY]), scale: 0.5, motion: shown },
        chain(
          group(
            { origin: "own", scale: [-1, 1] },
            chain(shape({ geometry: circle(8), fill: theme.yellow })),
          ),
        ),
      ),
      text(
        { size: 12, at: [X0, H - 22], fill: theme.border, motion: enter(span(1.8, 0.6)) },
        "sampled(span(0, 12), (t) => tip(t))",
      ),
      // A static copy takes the place of stroked glyphs after writing so the formula stays sharp in its held state.
      group(
        { opacity: track(1).set(0, written) },
        tex({
          ...formula,
          source: opening + closing,
          draw: track(0).to(1, span(0.25, 1.2), steady),
        }),
      ),
      group({ opacity: track(0).set(1, written) }, [
        tex({ ...formula, source: opening }),
        terms.map((term, i) =>
          tex({
            ...formula,
            source: after(i, term),
            motion: enter(span(joins(i + 1).start + 0.25, 0.25)),
          }),
        ),
        morph.between(
          [opening, ...terms].map((_, count) => tex({ ...formula, source: after(count, closing) })),
          terms.map((_, i) => span(joins(i + 1).start, 0.5)),
          { curve: ease.inOut },
        ),
      ]),
    ]),
  ],
);
