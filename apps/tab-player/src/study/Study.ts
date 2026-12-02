import type { Html } from "@effect/ui/html";
import { parse } from "@svjeez/tab";
import { Result } from "effect";
import { resolveSpan } from "../../model/piece.ts";
import type { Piece } from "../../model/piece.ts";
import { TabPlayerMessage } from "../app/state.ts";
import type { TabPlayerModel } from "../app/state.ts";
import { chordText } from "../doc/score.ts";
import { drawnOf } from "../doc/spans.ts";
import type { Drawing } from "../queries/DrawTab.ts";
import { IconButton } from "../ui/IconButton.ts";
import {
  alternativesOf,
  approachOf,
  readingOf,
  guideLines,
  lineOf,
  momentsOf,
  nearestSpots,
  scalesOf,
  spotsOf,
  triadGroups,
} from "./harmony.ts";
import { chordPhrase, guidePhrase, scalePhrase } from "./listen.ts";
import { classOf } from "@svjeez/tab";
import { StudyBar } from "./StudyBar.ts";
import { StudyDegrees } from "./StudyDegrees.ts";
import { StudyNote } from "./StudyNote.ts";
import { StudyFretboard } from "./StudyFretboard.ts";
import { shapeAt, shapesOf } from "./shapes.ts";
import { StudyShapes } from "./StudyShapes.ts";
import { StudyStaff } from "./StudyStaff.ts";
import type { StaffMark } from "./StudyStaff.ts";

type H = Html.H<TabPlayerMessage>;

/** The measures are drawn this wide and with fret numbers this big: the score's own renderer, only larger. */
export const STUDY_WIDTH = 1100;
export const STUDY_SIZE = 17;
/** On a short screen (800px or less) the fret numbers are drawn smaller, so the neck keeps room. */
export const STUDY_SIZE_SHORT = 12;

/** The colour a note is marked with: its function against the chord, and a root in the root green. */
const colorOf = (role: "tone" | "tension" | "outside" | undefined, degree: string | undefined) =>
  degree === "R" ? "var(--root)" : `var(--${role ?? "tone"})`;

/**
 * The study view: the measures being looped, blown up over the score and explained against their chords. The top bar
 * stays above it, so the player stays in reach. It is all derived from the page's model: which measures, which note.
 */
export const Study = (
  h: H,
  options: {
    readonly model: TabPlayerModel;
    readonly piece: Piece;
    /** The piece as the drawing takes it, and the tuning's names. */
    readonly score: string;
    readonly tuning: ReadonlyArray<string>;
    /** The page's own drawing, which says when each beat plays, and the measures drawn larger. */
    readonly main: Drawing | undefined;
    readonly staff: Drawing | undefined;
  },
) => {
  const { model, piece, score, tuning, main, staff } = options;
  const resolved = model.study && resolveSpan(drawnOf(piece).line, model.study);
  const parsed = Result.try(() => parse(score));

  if (!resolved || resolved === "orphaned" || Result.isFailure(parsed)) {
    return undefined;
  }
  const { from, to } = resolved.measures;
  const moments = momentsOf(parsed.success, tuning);
  const mine = moments.filter(({ measure }) => measure >= from && measure <= to);
  const base = mine[0]?.index ?? 0;
  const { studyLook: look } = model;
  // The chords the measures play, in order, and the next one after them.
  const chords = mine
    .flatMap(({ chord, index }) => (chord ? [{ chord, index }] : []))
    .filter(({ chord }, at, all) => chord.name !== all[at - 1]?.chord.name);
  const chordAt = (beat: number | null | undefined) =>
    beat === null || beat === undefined ? -1 : chords.findLastIndex(({ index }) => index <= beat);
  // The line the piece plays, whole: a note's neighbours can lie in the next measure.
  const line = lineOf(moments);
  const picked = moments
    .find(({ index }) => index === model.studyNote?.beat)
    ?.notes.find(({ note }) => note.string === model.studyNote?.string);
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
    look.chord ?? [picked?.index, look.beat].map(chordAt).find((index) => index >= 0) ?? 0;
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
  const marks: ReadonlyArray<StaffMark> = [
    ...mine.flatMap(({ notes }) =>
      notes.flatMap(({ index, note, degree, role }) =>
        lit.has(`${index}/${note.string}`)
          ? [
              {
                beat: index - base,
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
                  beat: note.index - base,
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
            beat: picked.index - base,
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

  return h.div
    .class("study")
    .attrs({ role: "dialog", "aria-label": "Study" })
    .children(
      h.header.class("study-head").children(
        IconButton(h, {
          label: "Previous measure (←)",
          icon: "prev",
          onClick: TabPlayerMessage.SteppedStudy({ by: -1 }),
          disabled: from === 0,
        }),
        h.h2.children(
          from === to ? `Measure ${from + 1}` : `Measures ${from + 1}–${to + 1}`,
          chords.length > 0 &&
            h.span
              .class("muted")
              .children(
                ` · ${[...chords.map(({ chord }) => chord.name), ...(next ? [next.name] : [])].map(chordText).join(" → ")}`,
              ),
        ),
        IconButton(h, {
          label: "Next measure (→)",
          icon: "next",
          onClick: TabPlayerMessage.SteppedStudy({ by: 1 }),
          disabled: to >= piece.measures.length - 1,
        }),
        h.span.class("grow"),
        IconButton(h, { label: "Close (Esc)", icon: "x", onClick: TabPlayerMessage.ClosedStudy() }),
      ),
      StudyBar(h, {
        chords: chords.map(({ chord }, index) => ({
          chord,
          picked: index === chosen,
          playing: index === chordAt(look.beat),
        })),
        chord: shown,
        marked,
        scales,
        scale,
        guides,
        guide: look.guide,
        phrases: {
          chord: shown ? chordPhrase(shown) : [],
          scale: shown && scale ? scalePhrase(shown, scale) : [],
          guide: guidePhrase(guides),
        },
      }),
      StudyNote(h, {
        reading:
          subject && readingOf(subject, line[at - 1], line[at + 1], ({ name }) => chordText(name)),
        why: picked ? "picked" : playing ? "playing" : "first",
        alternatives,
        tuning,
        spot: look.spot,
      }),
      StudyFretboard(h, {
        moments: mine,
        shapes,
        view: look.view,
        played,
        fingers,
        dots: look.dots,
        current: spotlight,
        tierOf,
        next:
          look.beat !== null && override === null && shapeNow + 1 < shapes.length
            ? shapeNow + 1
            : undefined,
        tuning,
        picked: model.studyNote,
        lit,
        marked: marked.size > 0,
        chord: shown?.name,
        scale:
          shown && scale
            ? spotsOf(
                scale.steps.map((step) => classOf(shown.root + step)),
                tuning,
              )
            : [],
        scaleRoot: shown?.root,
        playing: look.beat,
        alternatives,
        spot: look.spot,
        guide: guide && hop && { ...hop, fromName: guide.fromName, toName: guide.toName },
      }),
      h.section.class("study-score").children(
        h.div.class("study-tab").children(
          StudyStaff(h, {
            drawing: staff,
            offset: main?.timeline.beats[base]?.start ?? 0,
            strings: tuning.length,
            marks,
            onClick: ({ beat, string }) =>
              TabPlayerMessage.ClickedStudyNote({ beat: base + beat, string }),
          }),
          staff &&
            StudyDegrees(h, {
              drawing: staff,
              moments: mine,
              picked: model.studyNote,
              lit,
              groups,
              approaches,
              fingers,
              dots: look.dots,
              tierOf,
            }),
          staff &&
            StudyShapes(h, {
              drawing: staff,
              moments: mine,
              shapes,
              current: spotlight,
              pinned: look.pinned === spotlight && look.shape === null,
            }),
        ),
      ),
    );
};
