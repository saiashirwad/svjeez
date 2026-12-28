import type { Html } from "@effect/ui/html";
import { resolveSpan } from "../../model/piece.ts";
import type { Piece } from "../../model/piece.ts";
import { TabPlayerMessage } from "../app/state.ts";
import type { TabPlayerModel } from "../app/state.ts";
import { chordText } from "../doc/score.ts";
import { drawnOf } from "../doc/spans.ts";
import type { Drawing } from "../queries/DrawTab.ts";
import { IconButton } from "../ui/IconButton.ts";
import { analysed, studyOf } from "./analysis.ts";
import { readingOf } from "./harmony.ts";
import { chordPhrase, guidePhrase, scalePhrase } from "./listen.ts";
import { classOf } from "@svjeez/tab";
import { spotsOf } from "./harmony.ts";
import { StudyBar } from "./StudyBar.ts";
import { StudyDegrees } from "./StudyDegrees.ts";
import { StudyNote } from "./StudyNote.ts";
import { StudyFretboard } from "./StudyFretboard.ts";
import { StudyShapes } from "./StudyShapes.ts";
import { StudyStaff } from "./StudyStaff.ts";

type H = Html.H<TabPlayerMessage>;

/** The measures are drawn this wide and with fret numbers this big: the score's own renderer, only larger. */
export const STUDY_WIDTH = 1100;
export const STUDY_SIZE = 17;
/** On a short screen (800px or less) the fret numbers are drawn smaller, so the neck keeps room. */
export const STUDY_SIZE_SHORT = 12;

/**
 * The study view: the measures being looped, blown up over the score and explained against their chords. The footer
 * stays below it, so the player stays in reach. It is all derived from the page's model: which measures, which note.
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
  const read = analysed(score, tuning);

  if (!resolved || resolved === "orphaned" || !read) {
    return undefined;
  }
  const { from, to } = resolved.measures;
  const { moments } = read;
  const { studyLook: look } = model;
  const {
    mine,
    base,
    chords,
    chordAt,
    line,
    picked,
    groups,
    approaches,
    shapes,
    played,
    fingers,
    shapeNow,
    override,
    spotlight,
    tierOf,
    chosen,
    shown,
    next,
    marked,
    scales,
    scale,
    guides,
    guide,
    hop,
    lit,
    alternatives,
    subject,
    at,
    marks: onPiece,
    playing,
  } = studyOf({ moments, tuning, from, to, look, note: model.studyNote });
  const marks = onPiece.map((mark) => ({ ...mark, beat: mark.beat - base }));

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
