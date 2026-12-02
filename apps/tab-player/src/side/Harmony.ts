import type { Html } from "@effect/ui/html";
import { classOf } from "@svjeez/tab";
import { resolveSpan } from "../../model/piece.ts";
import type { Piece } from "../../model/piece.ts";
import { TabPlayerMessage } from "../app/state.ts";
import type { TabPlayerModel } from "../app/state.ts";
import { drawnOf } from "../doc/spans.ts";
import { analysed, studyOf } from "../study/analysis.ts";
import { readingOf, spotsOf } from "../study/harmony.ts";
import type { Moment } from "../study/harmony.ts";
import { chordPhrase, guidePhrase, scalePhrase } from "../study/listen.ts";
import { shapesOf } from "../study/shapes.ts";
import { StudyBar } from "../study/StudyBar.ts";
import { StudyDiagrams } from "../study/StudyDiagrams.ts";
import { StudyFretboard } from "../study/StudyFretboard.ts";
import { StudyNote } from "../study/StudyNote.ts";
import { chordText } from "../doc/score.ts";
import { Icon } from "../ui/icons.ts";
import { bindings } from "../stage/bindings.ts";

type H = Html.H<TabPlayerMessage>;

/**
 * The measure the Harmony tab explains (from 0): the one playing, else the one with the note the pointer is over or the
 * one clicked, else the one the selection starts in, else the one the cursor is in, else the first.
 */
export const harmonyMeasure = (
  model: TabPlayerModel,
  piece: Piece,
  moments: ReadonlyArray<Moment>,
) => {
  const resolved = model.selected && resolveSpan(drawnOf(piece).line, model.selected);
  const measureAt = (beat: number | null) => (beat === null ? undefined : moments[beat]?.measure);

  return (
    measureAt(model.studyLook.beat) ??
    measureAt(model.scoreHover?.beat ?? null) ??
    measureAt(model.studyNote?.beat ?? null) ??
    (resolved && resolved !== "orphaned" ? resolved.measures.from : undefined) ??
    measureAt(model.cursor) ??
    0
  );
};

/** The frets the mini neck shows around the hand: one under its index finger to four over it. */
const reach = (position: number | undefined, width: number) => {
  const first = Math.max(1, (position ?? 2) - 1);

  return { first, last: first + 5, width };
};

/**
 * What the Harmony tab explains and what the score lights for it: the measure it is on, the study view's reading of it
 * (the note being the one playing's, else the pointer's or the one clicked), and the hand's next shape. Undefined while
 * the score doesn't read.
 */
export const harmonyOf = (
  model: TabPlayerModel,
  piece: Piece,
  score: string,
  tuning: ReadonlyArray<string>,
) => {
  const read = analysed(score, tuning);

  if (!read) {
    return undefined;
  }
  const { moments } = read;
  const measure = harmonyMeasure(model, piece, moments);
  const { studyLook: look } = model;
  const study = studyOf({
    moments,
    tuning,
    from: measure,
    to: measure,
    look,
    // While playing, the playhead is the note; else the pointer's, else the one clicked.
    note: look.beat === null ? (model.scoreHover ?? model.studyNote) : null,
  });
  const upcoming = shapesOf(
    moments.filter((moment) => moment.measure === measure + 1).flatMap(({ notes }) => notes),
  )[0];

  return { measure, study, upcoming };
};

/**
 * The sidebar's Harmony tab: the measure under the playhead explained with the study view's own parts, in their compact
 * forms: the chord and the one after, its degrees, scale and guide tones; the note now; the hand's shape on a mini
 * neck, with the next one dashed; the measure's shapes as small diagrams; and a way into the whole study view. Every
 * section keeps its height, so playing moves nothing.
 */
export const Harmony = (
  h: H,
  options: {
    readonly model: TabPlayerModel;
    readonly tuning: ReadonlyArray<string>;
    readonly harmony: ReturnType<typeof harmonyOf>;
  },
) => {
  const { model, tuning, harmony } = options;

  if (!harmony) {
    return h.div
      .class("side-section")
      .children(h.p.class("muted", "note").children("Nothing to read yet."));
  }
  const { measure, study, upcoming } = harmony;
  const { studyLook: look } = model;
  const { chords, chosen, shown, after, marked, scales, scale, guides, guide, hop } = study;
  const { line, at, subject, alternatives, shapes, played, fingers, tierOf } = study;
  const focus = shapes[study.spotlight];
  const next = study.shapeNow + 1 < shapes.length ? study.shapeNow + 1 : undefined;
  const playing = look.beat !== null;
  const frets = reach(focus?.position, model.side.width - 32);

  return h.div.class("side-harmony").children(
    h.section.class("side-block").children(
      h.div
        .class("side-measure")
        .children(
          h.b.children(`Measure ${measure + 1}`),
          h.span.class("muted").children(playing ? "Playing" : "Stopped"),
        ),
      StudyBar(h, {
        chords: chords.map(({ chord }, index) => ({
          chord,
          picked: index === chosen,
          playing: index === (look.beat === null ? -1 : study.chordAt(look.beat)),
        })),
        chord: shown,
        marked,
        scales,
        scale,
        guides,
        guide: look.guide,
        after,
        compact: true,
        phrases: {
          chord: shown ? chordPhrase(shown) : [],
          scale: shown && scale ? scalePhrase(shown, scale) : [],
          guide: guidePhrase(guides),
        },
      }),
    ),
    StudyNote(h, {
      reading:
        subject && readingOf(subject, line[at - 1], line[at + 1], ({ name }) => chordText(name)),
      why: study.picked ? "picked" : look.beat !== null ? "playing" : "first",
      alternatives,
      tuning,
      spot: look.spot,
      compact: true,
    }),
    StudyFretboard(h, {
      moments: study.mine,
      shapes,
      view: "neck",
      played,
      fingers,
      dots: look.dots,
      current: study.spotlight,
      tierOf,
      next,
      upcoming,
      window: frets,
      tuning,
      picked: model.studyNote,
      lit: study.lit,
      marked: marked.size > 0,
      chord: shown?.name,
      scale:
        shown && scale
          ? spotsOf(
              scale.steps.map((step) => classOf(shown.root + step)),
              tuning,
              frets.first,
              frets.last,
            )
          : [],
      scaleRoot: shown?.root,
      playing: look.beat,
      alternatives,
      spot: look.spot,
      guide: guide && hop && { ...hop, fromName: guide.fromName, toName: guide.toName },
    }),
    h.section
      .class("side-block", "side-shapes")
      .attrs({ "aria-label": "Shapes" })
      .children(
        h.div.class("side-strip").children(
          shapes.length > 0
            ? StudyDiagrams(h, {
                played,
                shapes,
                current: study.spotlight,
                tierOf,
                playing: look.beat,
                chord: shown?.name,
                strings: tuning.length,
                compact: true,
              })
            : h.p.class("muted", "note").children("No fretted notes here."),
        ),
      ),
    h.section
      .class("side-block")
      .children(
        h.button
          .class("btn", "side-study")
          .attrs({ type: "button" })
          .on("click", TabPlayerMessage.ClickedStudyMeasure({ measure }))
          .children(Icon(h, "expand"), "Open study view", h.kbd.children(bindings.hints.study)),
      ),
  );
};
