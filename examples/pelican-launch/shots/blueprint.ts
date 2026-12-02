import {
  alpha,
  arc,
  ease,
  enter,
  group,
  line,
  polar,
  rect,
  ride,
  shape,
  span,
  text,
  track,
} from "svjeez";
import { noise } from "svjeez/fx";
import type { SceneElement, Vec } from "svjeez";
import { caption, chapter, H, W, horizon } from "../kit";
import { pelican } from "../rig";
import type { Look } from "../rig";
import { blueprintPaper } from "../textures";

export const BLUEPRINT = 7;

const chalk = "#E6EEFA";
const faint = "#B9CBE8";
const look: Look = { line: chalk, width: 1.5, frame: chalk, tyre: chalk, detail: true, far: 0.5 };

const ground = horizon(430, 1500);
const [cx, cy] = ground.center;

/**
 * Chalk grain: a still noise mask, so lines read as dragged over rough paper without any filter on moving content.
 * Luminance masks: white keeps the stroke, grey thins it.
 */
const chalky = (
  { seed, floor = 0.3 }: { readonly seed: number; readonly floor?: number },
  children: SceneElement | ReadonlyArray<SceneElement>,
): SceneElement =>
  group(
    {
      mask: shape({
        geometry: rect(W, H),
        fill: noise({
          frequency: [0.55, 0.7],
          octaves: 3,
          seed,
          stops: [
            [0.3, alpha("#FFFFFF", floor)],
            [0.52, "#FFFFFF"],
          ],
        }),
      }),
    },
    children,
  );

const cross = ({ at, size }: { readonly at: Vec; readonly size: number }): SceneElement =>
  group({ at }, [
    shape({ geometry: line([-size, 0], [size, 0]), stroke: { paint: faint, width: 0.8 } }),
    shape({ geometry: line([0, -size], [0, size]), stroke: { paint: faint, width: 0.8 } }),
    shape({
      geometry: line([-size * 0.6, -size * 0.6], [size * 0.6, size * 0.6]),
      stroke: { paint: faint, width: 0.6 },
    }),
    shape({
      geometry: line([-size * 0.6, size * 0.6], [size * 0.6, -size * 0.6]),
      stroke: { paint: faint, width: 0.6 },
    }),
  ]);

/** Construction geometry: the plumb line, the datum, two dashed arcs above the deck, compass stars. */
const construction = (): SceneElement =>
  chalky({ seed: 4 }, [
    group({ opacity: 0.8 }, [
      shape({
        geometry: line([W / 2, 0], [W / 2, H]),
        stroke: { paint: faint, width: 1 },
        draw: track(0).to(1, span(0.2, 1.4), { curve: ease.inOut }),
      }),
      shape({
        geometry: line([0, 300], [W, 300]),
        stroke: { paint: faint, width: 1, dash: [14, 5, 2, 5] },
        draw: track(0).to(1, span(0.4, 1.4), { curve: ease.inOut }),
      }),
      ...[70, 140, 215].map((gap, i) =>
        shape({
          key: gap,
          geometry: arc({ radius: ground.radius + gap, start: -90 - 24, sweep: 48 }),
          at: ground.center,
          stroke: { paint: faint, width: 1.1, dash: [9, 7] },
          draw: track(0).to(1, span(0.8 + i * 0.3, 1.8), { curve: ease.inOut }),
        }),
      ),
      ...(
        [
          [184, 300],
          [1096, 300],
          [352, 150],
          [930, 150],
        ] as const
      ).map((at, i) =>
        group(
          {
            key: i,
            motion: enter(span(1.2 + i * 0.15, 0.5), { from: { opacity: 0, scale: 0.4 } }),
          },
          [cross({ at, size: 14 })],
        ),
      ),
      ...[180, 1100].map((x) =>
        shape({
          key: x,
          geometry: line([x, 110], [x, 560]),
          stroke: { paint: faint, width: 0.7 },
          draw: track(0).to(1, span(0.6, 1.6), { curve: ease.inOut }),
        }),
      ),
    ]),
  ]);

/** The deck: a doubled arc with radial struts and their brackets, turning slowly under the rider. Each stroke is a wide faint pass under a thin bright one, like chalk pressed hard. */
const deck = (): SceneElement =>
  chalky({ seed: 9, floor: 0.2 }, [
    group({ at: ground.center }, [
      group(
        { rotate: track(0).to(-5, span(0, BLUEPRINT), { curve: ease.linear }), origin: "own" },
        [
          shape({
            geometry: ground.visible(70),
            stroke: { paint: alpha(chalk, 0.3), width: 6 },
            draw: track(0).to(1, span(0.3, 1.6), { curve: ease.inOut }),
          }),
          shape({
            geometry: ground.visible(70),
            stroke: { paint: chalk, width: 2.6 },
            draw: track(0).to(1, span(0.3, 1.6), { curve: ease.inOut }),
          }),
          shape({
            geometry: ground.visible(70),
            scale: (ground.radius - 16) / ground.radius,
            origin: "own",
            stroke: { paint: chalk, width: 1.4 },
            draw: track(0).to(1, span(0.5, 1.6), { curve: ease.inOut }),
          }),
          shape({
            geometry: ground.visible(70),
            scale: (ground.radius - 260) / ground.radius,
            origin: "own",
            stroke: { paint: faint, width: 1, dash: [3, 6] },
            draw: track(0).to(1, span(0.8, 1.6), { curve: ease.inOut }),
          }),
          ...Array.from({ length: 21 }, (_, i) => {
            const deg = -90 + (i - 10) * 3.2;
            const at = (r: number): Vec => polar(r, deg);

            return group({ key: i, motion: enter(span(1.1 + Math.abs(i - 10) * 0.06, 0.6)) }, [
              shape({
                geometry: line(at(ground.radius - 18), at(ground.radius - 480)),
                stroke: { paint: chalk, width: 1.4 },
              }),
              shape({
                geometry: rect(10, 14, { radius: 1, anchor: "center" }),
                at: at(ground.radius - 26),
                rotate: deg + 90,
                stroke: { paint: chalk, width: 1.2 },
              }),
            ]);
          }),
        ],
      ),
    ]),
  ]);

/** Small engineering notes: a wheel diameter, a beak length, and the title block. */
const notes = (): SceneElement =>
  group({ motion: enter(span(3, 0.8)) }, [
    text(
      {
        font: "mono",
        size: 11,
        fill: faint,
        at: [48, 168],
        anchor: "top-left",
        letterSpacing: 1.5,
      },
      "ELEVATION A — PELICAN, SEATED, PEDALLING",
    ),
    text(
      {
        font: "mono",
        size: 10,
        fill: faint,
        at: [48, 186],
        anchor: "top-left",
        letterSpacing: 1.5,
      },
      "DATUM +0.00 · PLUMB AT MIDSPAN",
    ),
    text(
      {
        font: "mono",
        size: 10,
        fill: faint,
        at: [48, 204],
        anchor: "top-left",
        letterSpacing: 1.5,
      },
      "R = 1500 · ARC 70°",
    ),
    group({ at: [W - 300, 630] }, [
      shape({ geometry: rect(260, 60), fill: "#10346C", stroke: { paint: faint, width: 1 } }),
      shape({ geometry: line([0, 30], [260, 30]), stroke: { paint: faint, width: 0.7 } }),
      text(
        { font: "mono", size: 11, fill: chalk, at: [12, 9], anchor: "top-left", letterSpacing: 1 },
        "CLAUDE PELICAN 1",
      ),
      text(
        { font: "mono", size: 10, fill: faint, at: [12, 39], anchor: "top-left", letterSpacing: 1 },
        "SHEET 1 OF 1 · SCALE 1:1",
      ),
    ]),
  ]);

const travel = track(0.43).to(0.53, span(0, BLUEPRINT), { curve: ease.linear });

export const blueprint = (): SceneElement =>
  group([
    blueprintPaper(),
    construction(),
    deck(),
    // The shared horizon: the same chalk line as the deck's top arc, outside the turning group and undrawn, so it can morph.
    shape({
      key: "horizon",
      geometry: ground.visible(ground.reach),
      at: ground.center,
      stroke: { paint: chalk, width: 2.6 },
    }),
    chalky({ seed: 21, floor: 0.35 }, [
      group({ at: [cx, cy] }, [
        group({ motion: ride(ground.visible(70), travel, { turn: true }) }, [
          group(
            {
              at: [0, -3],
              scale: 1.5,
              origin: "own",
              motion: enter(span(1.4, 1), { from: { opacity: 0 } }),
            },
            [pelican({ look })],
          ),
        ]),
      ]),
    ]),
    notes(),
    caption({ when: [1.4, 4.2], fill: chalk }, "Some days, the world is still being drawn."),
    chapter({ numeral: "II", medium: "Cyanotype", fill: chalk, length: BLUEPRINT }),
  ]);
