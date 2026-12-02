import type { Score } from "@svjeez/tab";
import { parse } from "@svjeez/tab";
import { Result } from "effect";
import type { StudyLook } from "../app/state.ts";
import { chordText } from "../doc/score.ts";
import {
  alternativesOf,
  approachOf,
  guideLines,
  lineOf,
  momentsOf,
  nearestSpots,
  scalesOf,
  triadGroups,
} from "./harmony.ts";
import type { Moment } from "./harmony.ts";
import { shapeAt, shapesOf } from "./shapes.ts";
import type { NoteMark } from "../stage/notes.ts";

/** The colour a note is marked with: its function against the chord, and a root in the root green. */
export const colorOf = (
  role: "tone" | "tension" | "outside" | undefined,
  degree: string | undefined,
) => (degree === "R" ? "var(--root)" : `var(--${role ?? "tone"})`);

let latest:
  | {
      readonly score: string;
      readonly tuning: string;
      readonly read: { readonly score: Score; readonly moments: ReadonlyArray<Moment> } | undefined;
    }
  | undefined;

/** A score read and its beats analysed against their chords, kept for the score and tuning last asked for: every redraw asks again. */
export const analysed = (score: string, tuning: ReadonlyArray<string>) => {
  const key = tuning.join(" ");

  if (latest?.score !== score || latest.tuning !== key) {
    const parsed = Result.try(() => parse(score));

    latest = {
      score,
      tuning: key,
      read: Result.isSuccess(parsed)
        ? { score: parsed.success, moments: momentsOf(parsed.success, tuning) }
        : undefined,
    };
  }

  return latest.read;
};

/**
 * What the study view and the sidebar's Harmony tab both read from the measures `from` to `to` (from 0): their chords,
 * the note picked, the hand's shapes, which notes the degrees marked light, the scales and guide tones. `look` is what is
 * hovered, marked and chosen, and `note` the note picked (by its beat across the piece and its string). Pure.
 */
export const studyOf = (options: {
  readonly moments: ReadonlyArray<Moment>;
  readonly tuning: ReadonlyArray<string>;
  readonly from: number;
  readonly to: number;
  readonly look: StudyLook;
  readonly note: { readonly beat: number; readonly string: number } | null;
}) => {
  const { moments, tuning, from, to, look, note } = options;
  const mine = moments.filter(({ measure }) => measure >= from && measure <= to);
  const base = mine[0]?.index ?? 0;
  // The chords the measures play, in order, and the next one after them.
  const chords = mine
    .flatMap(({ chord, index }) => (chord ? [{ chord, index }] : []))
    .filter(({ chord }, at, all) => chord.name !== all[at - 1]?.chord.name);
  const chordAt = (beat: number | null | undefined) =>
    beat === null || beat === undefined ? -1 : chords.findLastIndex(({ index }) => index <= beat);
  // The line the piece plays, whole: a note's neighbours can lie in the next measure.
  const line = lineOf(moments);
  const picked = moments
    .find(({ index }) => index === note?.beat)
    ?.notes.find(({ note }) => note.string === note?.string);
  // What the line spells in these measures: triads, and approach notes with the tone they lead to.
  const here = lineOf(mine);
  const groups = triadGroups(here, ({ name }) => chordText(name)).flatMap(
    ({ from, to, triad, degrees }) => {
      const [first, last] = [here[from], here[to]];

      return first && last
        ? [{ first: first.index, last: last.index, label: `${triad} triad → ${degrees.join(" ")}` }]
        : [];
    },
  );
  const approaches = new Map(
    here.flatMap((each) => {
      const approach = approachOf(
        each,
        line[line.findIndex(({ index }) => index === each.index) + 1],
      );

      return approach ? [[`${each.index}/${each.note.string}`, approach.target] as const] : [];
    }),
  );
  // The hand's shapes across the measures: the one now is where the playback is, else where the picked note is.
  const shapes = shapesOf(mine.flatMap(({ notes }) => notes));
  const beatNow = look.beat ?? picked?.index;
  // The finger on each note, by "beat/string", and whether it is a guide-finger shift into a shape.
  const played = mine.flatMap(({ notes }) => notes);
  const fingers = new Map(
    shapes.flatMap(({ notes, fingers: each, guide }) =>
      notes.flatMap((at, order) => {
        const note = played[at];

        return note
          ? [
              [
                `${note.index}/${note.note.string}`,
                { finger: each[order] ?? 0, guide: guide !== undefined && order === 0 },
              ] as const,
            ]
          : [];
      }),
    ),
  );
  const shapeNow = beatNow === undefined ? 0 : shapeAt(shapes, beatNow);
  // A bracket hovered or pinned lights its shape, over the one now.
  const override = look.shape ?? look.pinned;
  const spotlight = override ?? shapeNow;
  const focus = shapes[spotlight];
  // The note now: those playing, else the one picked, else the first.
  const first = lineOf(mine)[0];
  const now =
    look.beat !== null
      ? { beat: look.beat, string: undefined }
      : picked
        ? { beat: picked.index, string: picked.note.string }
        : first && { beat: first.index, string: first.note.string };
  const tierOf = (beat: number, string: number) =>
    now?.beat === beat && (now.string === undefined || now.string === string)
      ? ("now" as const)
      : focus && beat >= focus.beats.first && beat <= focus.beats.last
        ? ("shape" as const)
        : ("rest" as const);
  // The chord shown: the one picked, else the one the picked note or the playing beat is in, else the first.
  const chosen =
    look.chord !== null && look.chord >= 0 && look.chord < chords.length
      ? look.chord
      : ([picked?.index, look.beat].map(chordAt).find((index) => index >= 0) ?? 0);
  const shown = chords[chosen]?.chord;
  const last = chords.at(-1)?.chord.name;
  const next = moments
    .slice((mine.at(-1)?.index ?? 0) + 1)
    .find(({ chord }) => chord && chord.name !== last)?.chord;
  const after = chords[chosen + 1]?.chord ?? next;
  const marked = new Set([...look.degrees, ...(look.hover === null ? [] : [look.hover])]);
  const lit = new Set(
    mine.flatMap(({ notes }) =>
      notes.flatMap(({ index, note, degree, chord }) =>
        degree !== undefined && chord?.name === shown?.name && marked.has(degree)
          ? [`${index}/${note.string}`]
          : [],
      ),
    ),
  );
  const marks: ReadonlyArray<NoteMark> = [
    ...mine.flatMap(({ notes }) =>
      notes.flatMap(({ index, note, degree, role }) =>
        lit.has(`${index}/${note.string}`)
          ? [
              {
                beat: index,
                string: note.string,
                kind: "lit" as const,
                color: colorOf(role, degree),
              },
            ]
          : [],
      ),
    ),
    ...(override === null
      ? []
      : (focus?.notes ?? []).flatMap((at) => {
          const note = played[at];

          return note
            ? [
                {
                  beat: note.index,
                  string: note.note.string,
                  kind: "shape" as const,
                  color: "var(--text)",
                },
              ]
            : [];
        })),
    ...(picked
      ? [
          {
            beat: picked.index,
            string: picked.note.string,
            kind: "picked" as const,
            color: "var(--accent)",
          },
        ]
      : []),
  ];
  // The note the panel is on: the one picked, else the one playing, else the first of the measures.
  const playing = look.beat === null ? undefined : here.find(({ index }) => index === look.beat);
  const subject = picked ?? playing ?? here[0];
  const at = line.findIndex(({ index }) => index === subject?.index);
  const alternatives = picked ? alternativesOf(picked, tuning, 4) : [];
  const scales = shown
    ? scalesOf(
        shown,
        mine.flatMap(({ chord, length, notes }) =>
          chord?.name === shown.name ? notes.map(({ pitch }) => ({ pitch, weight: length })) : [],
        ),
      )
    : [];
  const scale = scales.find(({ name }) => name === look.scale) ?? scales[0];
  const guides = shown && after ? guideLines(shown, after) : [];
  const guide = guides.find(({ tone }) => tone === look.guide);
  const hop = guide && nearestSpots(guide.from, guide.to, tuning);

  return {
    mine,
    base,
    chords,
    chordAt,
    line,
    picked,
    here,
    groups,
    approaches,
    shapes,
    played,
    fingers,
    shapeNow,
    override,
    spotlight,
    focus,
    now,
    tierOf,
    chosen,
    shown,
    next,
    after,
    marked,
    lit,
    marks,
    playing,
    subject,
    at,
    alternatives,
    scales,
    scale,
    guides,
    guide,
    hop,
  };
};
