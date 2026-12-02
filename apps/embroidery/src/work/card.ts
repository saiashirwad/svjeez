// oxlint-disable typescript/no-non-null-assertion -- built and painted are filled for every key they are read with
/**
 * The studio's card as svjeez scenes: Dori's border of running-stitch rails and bagh lozenges, and a pattern inside
 * it, worked on a transparent canvas over a cloth (`swatch` at `CARD_SIZE`) that is drawn apart, so the needle's
 * repaints never reach the cloth. Every silk is painted with tokens named `<slot>-<tone>-a<bin>` (the bin of its
 * floats' direction, which the lamp lights) and the cloth with `ground`, so the page recolours a drawing by
 * setting those CSS variables, without drawing it again.
 */
import {
  alpha,
  ease,
  group,
  linear,
  path,
  polygon,
  random,
  rect,
  scene,
  shape,
  span,
  spline,
  track,
} from "svjeez";
import { noise } from "svjeez/fx";
import type { Color, Span, Token } from "svjeez";
import { cloth, worked } from "./cloth.ts";
import { lozengeBand, sideBand, silk } from "./embroidery.ts";
import { wearOf } from "./heirloom.ts";
import { GROUNDS, PACES, SLOTS } from "./materials.ts";
import type { Finish, Pace, Slot, TONES, WeaveId } from "./materials.ts";
import { imported } from "./imported.ts";
import { patterns } from "./patterns.ts";
import type { Pattern } from "./patterns.ts";
import { BINS, route, shiftPatch } from "./phulkari.ts";
import type { Patch, Pt, Silk, Weave } from "./phulkari.ts";

type PatternId = keyof typeof patterns | "image";

/** What the card's drawing depends on: its colours and dye are CSS variables, so they are left out. */
export interface CardLook {
  readonly pattern: PatternId;
  readonly pitch: number;
  readonly float: number;
  readonly seed?: number;
  readonly finish: Finish;
  readonly weave: WeaveId;
}

/** Patterns are built once. */
const built = new Map<keyof typeof patterns, Pattern>();
export const patternOf = (id: PatternId): Pattern => {
  if (id === "image") {
    return imported.pattern ?? patternOf("peafowl");
  }
  if (!built.has(id)) {
    built.set(id, patterns[id]());
  }
  return built.get(id)!;
};

/** The dye of the cloth, as the CSS variable `--ground`. */
export const ground: Token = {
  kind: "token",
  name: "ground",
  light: GROUNDS.madder.c,
  dark: GROUNDS.madder.c,
};

/** A slot's silk, each tone in each bin the CSS variable `--<slot>-<tone>-a<bin>`; Dori's own silk is what it shows unstyled. */
const tokened = (slot: Slot): Silk => {
  const tone = (name: (typeof TONES)[number], bin = ""): Token => ({
    kind: "token",
    name: `${slot}-${name}${bin}`,
    light: silk[slot][name],
    dark: silk[slot][name],
  });
  const bin = (at: number): Silk => ({
    deep: tone("deep", `-a${at}`),
    base: tone("base", `-a${at}`),
    light: tone("light", `-a${at}`),
    glint: tone("glint", `-a${at}`),
  });
  return {
    deep: tone("deep"),
    base: tone("base"),
    light: tone("light"),
    glint: tone("glint"),
    binned: Array.from({ length: BINS }, (_, at) => bin(at)),
  };
};
const painted = new Map<Silk, Silk>(SLOTS.map((slot) => [silk[slot], tokened(slot)]));
const tint = (ps: ReadonlyArray<Patch>): Array<Patch> =>
  ps.map((p) => ({ ...p, silk: painted.get(p.silk) ?? p.silk }));

/** The weave of the large pieces, and the finer one of the border and the small ones. */
const weavesOf = (look: CardLook) => {
  const hero = { pitch: look.pitch, float: look.float, seed: look.seed ?? 3 };
  return { hero, fine: { ...hero, pitch: look.pitch * 0.83, float: look.float * 0.8 } };
};

/** The border's rails: running stitch, one gold float per dash, worked one row thick. */
const RAILS = [
  [16, 36, 704, 36],
  [16, 104, 704, 104],
  ...[16, 52, 704, 668].map((x) => [x, 104, x, 640]),
] as const;
const rails = (pitch: number): Array<Patch> =>
  RAILS.flatMap(([x1, y1, x2, y2]) => {
    const across = y1 === y2;
    const [length, h] = [across ? x2 - x1 : y2 - y1, pitch / 2];
    const out: Array<Patch> = [];
    for (let a = 0; a + 12 <= length + 0.01; a += 16) {
      const b = a + 12;
      out.push(
        across
          ? {
              rings: [
                [
                  [x1 + a, y1 - h],
                  [x1 + b, y1 - h],
                  [x1 + b, y1 + h],
                  [x1 + a, y1 + h],
                ],
              ],
              angle: 0,
              silk: silk.gold,
            }
          : {
              rings: [
                [
                  [x1 - h, y1 + a],
                  [x1 + h, y1 + a],
                  [x1 + h, y1 + b],
                  [x1 - h, y1 + b],
                ],
              ],
              angle: 90,
              silk: silk.gold,
            },
      );
    }
    return out;
  });

/** One piece of the card's work: patches in a weave, where it sits. */
interface Piece {
  readonly patches: ReadonlyArray<Patch>;
  readonly weave: Weave;
  readonly at: Pt;
}

/** The card's work in a hand's order: the rails, then the border, then the pattern. */
const stagesOf = (
  look: CardLook,
): readonly [readonly [Piece], ReadonlyArray<Piece>, ReadonlyArray<Piece>] => {
  const { hero, fine } = weavesOf(look);
  const p = patternOf(look.pattern);
  return [
    [{ patches: rails(look.pitch), weave: { ...hero, float: 40 }, at: [0, 0] }],
    [
      { patches: lozengeBand(652, 50), weave: fine, at: [360, 70] },
      { patches: sideBand(24, 32, 0, 512), weave: fine, at: [22, 128] },
      { patches: sideBand(24, 32, 0, 512, true), weave: fine, at: [698, 128] },
    ],
    [
      { patches: p.fine, weave: fine, at: [0, 0] },
      { patches: p.hero, weave: hero, at: [0, 0] },
    ],
  ];
};

/** Stem-stitch lines (the peafowl's legs and crests), in the gold's deepest tone. */
const lines = (of: Pattern, width: number, cap: boolean, drawn?: Span) =>
  (of.lines ?? []).map((l) =>
    group(
      { at: l.at, scale: l.scale, origin: "own" },
      shape({
        geometry: path.parse(l.d),
        stroke: {
          paint: painted.get(l.silk ?? silk.gold)!.deep,
          width: l.width ?? width,
          ...(cap && { cap: "round" }),
        },
        ...(drawn && { draw: track(0).to(1, drawn, { curve: ease.linear }) }),
      }),
    ),
  );

/** The card's size, which its cloth and its work share. */
export const CARD_SIZE: [number, number] = [720, 640];

/** The finished card's work, on a transparent canvas. */
export const card = (look: CardLook) => {
  const [[rails], border, inside] = stagesOf(look);
  const p = patternOf(look.pattern);
  return scene(
    { size: CARD_SIZE, title: "Dori", desc: `${p.name}, worked on ${look.weave}.`, duration: 1 },
    () =>
      group([
        [...border, rails, ...inside].map((x) =>
          group({ at: x.at }, worked(look.finish, tint(x.patches), x.weave)),
        ),
        lines(p, 2.4, true),
      ]),
  );
};

/**
 * The needle's plan at a pace: each stage worked one silk at a time, each part along one line through its patches, with a pause at
 * each change of silk and the lines at the end. The needle keeps one speed, so the whole card takes about the pace.
 */
const planOf = (look: CardLook, pace: Pace) => {
  const work: Array<Piece & { needle: { d: string; length: number }; change: boolean }> = [];
  for (const stage of stagesOf(look)) {
    const silks: Array<Silk> = [];
    for (const piece of stage) {
      for (const q of piece.patches) {
        if (!silks.includes(q.silk)) {
          silks.push(q.silk);
        }
      }
    }
    silks.forEach((thread, si) => {
      for (const piece of stage) {
        const patches = piece.patches.filter((q) => q.silk === thread);
        if (patches.length > 0) {
          const routes = patches
            .map((q) => route(q, piece.weave.pitch))
            .filter((r) => r.length > 0);
          // One line through the part, so one mask path and one animation. A subpath would restart the dashes that
          // draw it, so each patch's route is joined to the last by a line. That line only crosses the cloth to the
          // next patch, and its length is not timed, so the part takes the time its rows take.
          work.push({
            ...piece,
            patches,
            needle: {
              d: routes.map((r, i) => (i > 0 ? `L${r.d.slice(1)}` : r.d)).join(""),
              length: routes.reduce((n, r) => n + r.length, 0),
            },
            change: si > 0 || work.length === 0,
          });
        }
      }
    });
  }
  const pauses = work.filter((w) => w.change).length * 0.3;
  const total = work.reduce((n, w) => n + w.needle.length, 0);
  const speed = total / Math.max(1, PACES[pace] - pauses - 1.4);
  let t = 0.6;
  const timed = work.map((w) => {
    if (w.change) {
      t += 0.3;
    }
    const at = span(t, w.needle.length / speed);
    t = at.end;
    return { ...w, needle: { d: w.needle.d, at } };
  });
  return { work: timed, lines: span(t, 0.8), seconds: t + 0.9 };
};

/** How long the card takes to stitch at a pace. */
export const stitchSeconds = (look: CardLook, pace: Pace) => planOf(look, pace).seconds;

/**
 * The card worked in at a pace, each part uncovered by a mask that follows the needle's route. Unmasked, it is
 * the same work at rest, as the card stays once the needle is done.
 */
export const stitched = (look: CardLook, pace: Pace, masked: boolean) => {
  const p = patternOf(look.pattern);
  const plan = planOf(look, pace);
  return scene(
    {
      size: CARD_SIZE,
      title: "Dori",
      desc: `${p.name}, stitched.`,
      duration: masked ? plan.seconds : 1,
      loop: false,
      ...(masked && { still: plan.seconds }),
    },
    () =>
      group([
        plan.work.map((w) => {
          const silk = worked(look.finish, tint(w.patches), w.weave);
          const needle = shape({
            geometry: path.parse(w.needle.d),
            stroke: { paint: "#FFFFFF", width: Math.round(w.weave.pitch * 12) / 10, join: "round" },
            draw: track(0).to(1, w.needle.at, { curve: ease.linear }),
          });
          return group({ at: w.at }, masked ? group({ mask: needle }, silk) : silk);
        }),
        lines(p, 2.4, true, masked ? plan.lines : undefined),
      ]),
  );
};

/** A pattern's thumbnail: the field inside the border, stitched coarse so a row of them stays light. */
export const thumbnail = (pattern: PatternId, finish: Finish, weave: WeaveId) => {
  const p = patternOf(pattern);
  return scene(
    { size: [600, 530], title: p.name, desc: `${p.name}, in miniature.`, duration: 1 },
    () =>
      group({ at: [-60, -110] }, [
        cloth(weave, ground, ...CARD_SIZE),
        worked(finish, tint([...p.fine, ...p.hero]), { pitch: 5, float: 9, seed: 3 }),
        lines(p, 4, false),
      ]),
  );
};

/** The layers age lays over the card: the sun's fade, and the wear that is born one event at a time. */
export const HEIRLOOM = ["fade", "wear"] as const;

/** Dull colours of old things: tea and its tide-mark, scorch of the dark, and thread worn pale. */
const TEA = "#8F6A35";
const TIDE = "#6E4A1E";
const SHADE = "#20150D";
const WORN = "#D9BE86";

/** Points joined by lines, as path data. */
const line = (pts: ReadonlyArray<Pt>) =>
  `M${pts.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join("L")}`;

/** One layer of age on a transparent canvas, drawn once for a pattern and a hand: CSS shows it by how old the cloth is. */
export const heirloom = (layer: (typeof HEIRLOOM)[number], pattern: PatternId, seed: number) =>
  scene(
    { size: CARD_SIZE, title: "Age", desc: `The ${layer} of an old cloth.`, duration: 1 },
    () => {
      const [width, height] = CARD_SIZE;
      if (layer === "fade") {
        // Sun finds some of the cloth more than the rest: the window the cloth hung by is on a side the hand picks.
        const sun = random(`heirloom-${seed}-sun`);
        return shape({
          geometry: rect(width, height),
          fill: noise({
            frequency: [0.0045, 0.006],
            seed: 14 + seed,
            octaves: 3,
            stops: [
              [0, "#F4E8CF00"],
              [0.5, "#F4E8CF00"],
              [0.8, "#F4E8CF55"],
              [1, "#F8EFDAB0"],
            ],
          }),
          mask: shape({
            geometry: rect(width, height),
            fill: linear({
              angle: sun() * 360,
              stops: [
                [0, "#FFFFFFFF"],
                [1, "#FFFFFF38"],
              ],
            }),
          }),
        });
      }
      // Only the outlines of the work matter here, so the thread is any.
      const placed = stagesOf({
        pattern,
        pitch: 2.3,
        float: 15,
        finish: "none",
        weave: "khaddar",
      })
        .flat()
        .flatMap((piece) => piece.patches.map((patch) => shiftPatch(patch, piece.at)));
      return group(
        wearOf({ patches: placed, size: CARD_SIZE, seed }).map((wear, i) => {
          // The id carries when it is born and how it shows, which the page turns into CSS variables on it.
          const id = `e${i}~${wear.born.toFixed(3)}~${wear.rate.toFixed(1)}~${wear.grow.toFixed(2)}`;
          switch (wear.kind) {
            case "stain": {
              const geometry = spline(wear.outline, { closed: true });
              return group({ id }, [
                shape({ geometry, fill: alpha(TEA, 0.12 * wear.strength) }),
                // The tide-mark feathers out: a wide faint edge under a thin one, no hard line.
                shape({
                  geometry,
                  stroke: {
                    paint: alpha(TIDE, 0.08 * wear.strength),
                    width: wear.rim * 2.4,
                    join: "round",
                  },
                }),
                shape({
                  geometry,
                  stroke: {
                    paint: alpha(TIDE, 0.16 * wear.strength),
                    width: wear.rim * 0.6,
                    join: "round",
                  },
                }),
              ]);
            }
            case "fold": {
              const crease = path.parse(wear.segments.map(line).join(""));
              return group({ id }, [
                shape({
                  geometry: crease,
                  at: [1.6, 0.8],
                  stroke: { paint: alpha(SHADE, 0.26 * wear.strength), width: 1.4 },
                }),
                shape({
                  geometry: crease,
                  stroke: { paint: alpha("#FFF2D2", 0.22 * wear.strength), width: 1.6 },
                }),
              ]);
            }
            case "worn":
              return group({ id }, [
                shape({ geometry: polygon(wear.haze), fill: alpha(WORN, 0.4) }),
                shape({
                  geometry: path.parse(line(wear.gap)),
                  stroke: { paint: alpha(SHADE, 0.55), width: 1.1, cap: "round" },
                }),
                shape({
                  geometry: path.parse(wear.ends.map(line).join("")),
                  stroke: { paint: alpha("#E6D3A0", 0.85), width: 0.9, cap: "round" },
                }),
              ]);
            case "hole":
              return group({ id }, [
                shape({
                  geometry: polygon(wear.halo),
                  stroke: { paint: alpha("#E9D9B0", 0.4), width: 1.6, join: "round" },
                  fill: alpha(SHADE, 0.12),
                }),
                shape({ geometry: polygon(wear.outline), fill: alpha("#1A0F08", 0.88) }),
                shape({
                  geometry: path.parse(wear.fray.map(line).join("")),
                  stroke: { paint: alpha(WORN, 0.7), width: 0.7, cap: "round" },
                }),
              ]);
            case "darn": {
              const thread =
                wear.thread === "cotton" ? "#BFAE8A" : painted.get(silk[wear.thread])!.base;
              return group({ id }, [
                shape({ geometry: polygon(wear.box), fill: alpha(SHADE, 0.3) }),
                shape({
                  geometry: path.parse(wear.warp.map(line).join("")),
                  stroke: { paint: thread, width: 1.2 },
                  opacity: 0.8,
                }),
                shape({
                  geometry: path.parse(wear.weft.map(line).join("")),
                  stroke: { paint: thread, width: 1.4, cap: "round" },
                }),
              ]);
            }
            default: {
              const [from, ...rest] = wear.curve;
              return shape({
                id,
                geometry: path.parse(
                  `M${from[0].toFixed(1)} ${from[1].toFixed(1)}C${rest.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join(" ")}`,
                ),
                stroke: { paint: alpha(WORN, 0.9), width: 1.1, cap: "round" },
              });
            }
          }
        }),
      );
    },
  );

/** A patch of cloth for the picker, in a dye or, left out, the chosen ground. */
export const swatch = (weave: WeaveId, size: readonly [number, number], dye: Color = ground) =>
  scene({ size: [...size], title: weave, desc: `A patch of ${weave}.`, duration: 1 }, () =>
    cloth(weave, dye, size[0], size[1]),
  );
