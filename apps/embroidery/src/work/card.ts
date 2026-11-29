// oxlint-disable typescript/no-non-null-assertion -- built and painted are filled for every key they are read with
/**
 * The studio's card as svjeez scenes: Dori's border of running-stitch rails and bagh lozenges, and a pattern inside
 * it, worked on a transparent canvas over a cloth (`swatch` at `CARD_SIZE`) that is drawn apart, so the needle's
 * repaints never reach the cloth. Every silk is painted with tokens named `<slot>-<tone>` and the cloth with
 * `ground`, so the page recolours a drawing by setting those CSS variables, without drawing it again.
 */
import { ease, group, path, scene, shape, span, track } from "svjeez";
import type { Color, Span, Token } from "svjeez";
import { cloth, worked } from "./cloth.ts";
import { lozengeBand, sideBand, silk } from "./embroidery.ts";
import { GROUNDS, PACES, SLOTS } from "./materials.ts";
import type { Finish, Pace, Slot, WeaveId } from "./materials.ts";
import { imported } from "./imported.ts";
import { patterns } from "./patterns.ts";
import type { Pattern } from "./patterns.ts";
import { route } from "./phulkari.ts";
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

/** A slot's silk, each tone the CSS variable `--<slot>-<tone>`; Dori's own silk is what it shows unstyled. */
const tokened = (slot: Slot): Silk => {
  const tone = (name: keyof Silk): Token => ({
    kind: "token",
    name: `${slot}-${name}`,
    light: silk[slot][name],
    dark: silk[slot][name],
  });
  return { deep: tone("deep"), base: tone("base"), light: tone("light"), glint: tone("glint") };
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
      { offset: l.at, scale: l.scale, origin: "own" },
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
          group({ offset: x.at }, worked(look.finish, tint(x.patches), x.weave)),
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
          return group({ offset: w.at }, masked ? group({ mask: needle }, silk) : silk);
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
      group({ offset: [-60, -110] }, [
        cloth(weave, ground, ...CARD_SIZE),
        worked(finish, tint([...p.fine, ...p.hero]), { pitch: 5, float: 9, seed: 3 }),
        lines(p, 4, false),
      ]),
  );
};

/** A patch of cloth for the picker, in a dye or, left out, the chosen ground. */
export const swatch = (weave: WeaveId, size: readonly [number, number], dye: Color = ground) =>
  scene({ size: [...size], title: weave, desc: `A patch of ${weave}.`, duration: 1 }, () =>
    cloth(weave, dye, size[0], size[1]),
  );
