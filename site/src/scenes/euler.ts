import { tex } from "@svjeez/math";
import {
  alpha,
  circle,
  ease,
  enter,
  exit,
  group,
  line,
  merge,
  morph,
  polar,
  rect,
  scene,
  shape,
  span,
  text,
  tokens,
  track,
} from "svjeez";
import { theme } from "../../../examples/theme";
import { chrome } from "./kit";

const W = 504;
const H = 340;
const BAR = 40;
const D = 11;

const R = 78;
const CX = 128;
const CY = (BAR + H) / 2;

/** The point outshines the text: pure black by day, pure white by night. */
const { point } = tokens({ light: { point: "#000000" }, dark: { point: "#FFFFFF" } });

const smoothstep = ease.bezier(1 / 3, 0, 2 / 3, 1);

/** The point's angle, in degrees clockwise from 1: once round, then on to −1. */
const angle = track(0)
  .to(-360, span(1.6, 4), { curve: smoothstep })
  .to(-540, span(6.2, 1.4), { curve: smoothstep });

/** Where that is on a circle of radius 1, y down. */
const unit = angle.map((deg) => polar(1, deg));

const [flash, spread] = span(8.1, 0.1).chain(1);

const FORMULA = {
  size: 25,
  at: [238, CY - 22],
  fill: theme.text,
  colors: { cos: theme.blue, sin: theme.green, pi: theme.orange, clear: alpha(theme.text, 0) },
} as const;

const PI = String.raw`\textcolor{pi}{\pi}`;

/** Euler's formula at `theta`, with `ghost` unseen in the same places, so one turns into the other as both glide. */
const euler = (theta: string, ghost: string) => {
  const both = String.raw`\rlap{\smash{\textcolor{clear}{${ghost}}}}${theta}`;

  return String.raw`e^{i${both}} = \color{cos}\cos${both} + \color{sin}i\sin${both}`;
};

const toPi = span(5.9, 0.8);
const [collapse, minusOne] = span(7.9, 0.4).chain(0.4);
const solve = span(9, 0.8);

export default scene(
  {
    size: [W, H],
    duration: D,
    title: "Euler's formula",
    desc: "A point turns once round the unit circle while its cosine and sine trace the axes, then e^(iθ) = cos θ + i sin θ becomes e^(iπ) = −1 as the point stops at −1, and finally e^(iπ) + 1 = 0.",
    theme: { ...theme, point },
    still: D - 1,
  },
  () => [
    chrome([W, H], "euler.ts"),
    group({ motion: exit(span(D - 0.5, 0.5)) }, [
      group({ motion: enter(span(0.3, 0.6)) }, [
        shape({
          geometry: merge(line([-R - 22, 0], [R + 22, 0]), line([0, -R - 22], [0, R + 22])),
          at: [CX, CY],
          stroke: { paint: theme.raised, width: 1 },
        }),
        tex({ size: 15, at: [CX + R + 6, CY + 4], fill: theme.border, source: "1" }),
      ]),
      shape({
        geometry: circle(R),
        at: [CX, CY],
        stroke: { paint: theme.border, width: 1.5 },
        draw: track(0).to(1, span(0.4, 1.1)),
      }),
      group({ at: [CX, CY], motion: enter(span(1.3, 0.4)) }, [
        // The bars are scaled, not redrawn, so CSS moves them in step with the point. An animated outline trails it.
        shape({
          geometry: rect(R, 2.5, { radius: 1.25 }),
          at: [0, -1.25],
          origin: [0, 0],
          scale: unit.map(([cos]) => [cos, 1]),
          fill: theme.blue,
        }),
        shape({
          geometry: rect(2, R),
          at: unit.map(([cos]) => [R * cos - 1, 0]),
          origin: [0, 0],
          scale: unit.map(([, sin]) => [1, sin]),
          fill: theme.green,
        }),
        group({ rotate: angle, origin: "own" }, [
          shape({ geometry: line([0, 0], [R, 0]), stroke: { paint: theme.text, width: 1.5 } }),
          shape({
            geometry: circle(6),
            at: [R, 0],
            stroke: { paint: theme.orange, width: 2 },
            opacity: track(0).to(0.9, flash).to(0, spread),
            scale: track(1).to(3.4, spread),
          }),
          shape({ geometry: circle(5.5), at: [R, 0], fill: point }),
        ]),
      ]),
      tex({
        size: 15,
        at: [CX - R - 28, CY + 6],
        fill: theme.orange,
        source: "-1",
        motion: enter(span(flash.start, 0.5), { from: { offset: [6, 0] } }),
      }),
      group({ motion: enter(span(1, 0.7), { from: { offset: [0, 8] } }) }, [
        morph.between(
          [
            euler(String.raw`\theta`, String.raw`\pi`),
            euler(PI, String.raw`\theta`),
            String.raw`e^{i${PI}} =`,
            String.raw`e^{i${PI}} = \phantom{-}1`,
            String.raw`e^{i${PI}} \mathbin{\phantom{+}} 1 =`,
          ].map((source) => tex({ ...FORMULA, source })),
          [toPi, collapse, minusOne, solve],
          { curve: [ease.inOut, ease.out, ease.out, ease.inOut] },
        ),
        // These fade apart from the morph: − is gone before = glides over it, and + and 0 come in as the glide ends.
        tex({
          ...FORMULA,
          source: String.raw`\phantom{e^{i\pi}} \mathrel{\phantom{=}} -`,
          motion: [enter(minusOne), exit(solve.at(0, 0.4))],
        }),
        tex({
          ...FORMULA,
          source: String.raw`\phantom{e^{i\pi}} + \phantom{1} \mathrel{\phantom{=}} 0`,
          motion: enter(solve.at(0.4)),
        }),
      ]),
      text(
        {
          size: 12,
          at: [W / 2, H - 30],
          anchor: "baseline",
          fill: theme.border,
          motion: enter(span(1.8, 0.6)),
        },
        "tex({ size, fill, source: String.raw`e^{i\\pi} + 1 = 0` })",
      ),
    ]),
  ],
);
