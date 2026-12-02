import type { Html } from "@effect/ui/html";
import { classOf } from "@svjeez/tab";
import { resolveSpan } from "../../model/piece.ts";
import type { Piece } from "../../model/piece.ts";
import { TabPlayerMessage } from "../app/state.ts";
import type { TabPlayerModel } from "../app/state.ts";
import { chordText } from "../doc/score.ts";
import { drawnOf } from "../doc/spans.ts";
import { analysed, studyOf } from "../study/analysis.ts";
import { ChordSymbol } from "../study/ChordSymbol.ts";
import { spotsOf, spellingOf } from "../study/harmony.ts";
import type { Moment } from "../study/harmony.ts";
import { shapesOf } from "../study/shapes.ts";
import { StudyDiagrams } from "../study/StudyDiagrams.ts";
import { StudyFretboard } from "../study/StudyFretboard.ts";
import { Icon } from "../ui/icons.ts";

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
 * The sidebar's Harmony tab: the measure under the playhead, its chord, the chord's degrees as chips that light their
 * notes in the score while hovered and stay lit when clicked, the hand's shape on a mini neck, and the measure's shapes
 * as chord boxes that open it in the study view, folded away under their heading. The neck keeps its height, so playing
 * moves nothing.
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
  const { shown, marked, scale, guide, hop } = study;
  const { alternatives, shapes, played, tierOf } = study;
  const focus = shapes[study.spotlight];
  const next = study.shapeNow + 1 < shapes.length ? study.shapeNow + 1 : undefined;
  const playing = look.beat !== null;
  const frets = reach(focus?.position, model.side.width - 32);
  // The chord shapes close the tab, out of the way until asked for: they are the widest thing the tab can show.
  const shapesShown = model.side.shapes;

  return h.div.class("side-harmony").children(
    h.section.class("side-block").children(
      h.div
        .class("side-measure")
        .children(
          h.b.children(`Measure ${measure + 1}`),
          h.span.class("muted").children(playing ? "Playing" : "Stopped"),
        ),
      shown && h.div.class("side-chord").children(ChordSymbol(h, shown.name)),
      shown &&
        h.div.class("side-chips").children(
          spellingOf(shown).map(({ name, degree, role }) =>
            h.button
              .class("pill", role, degree === "R" && "root", marked.has(degree) && "on")
              .key(degree)
              .attrs({
                type: "button",
                "aria-pressed": String(marked.has(degree)),
                title: `${degree} · ${name}`,
              })
              .on("mouseenter", TabPlayerMessage.HoveredStudyDegree({ degree }))
              .on("mouseleave", TabPlayerMessage.HoveredStudyDegree({ degree: null }))
              .on("click", TabPlayerMessage.ClickedStudyDegree({ degree }))
              .children(h.b.children(degree), h.span.children(chordText(name))),
          ),
        ),
    ),
    StudyFretboard(h, {
      moments: study.mine,
      shapes,
      view: "neck",
      played,
      dots: "degrees",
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
        h.button
          .class("fold", "side-shapes-fold")
          .attrs({
            type: "button",
            "aria-expanded": String(shapesShown),
            "aria-controls": "side-shapes",
          })
          .on("click", TabPlayerMessage.ToggledSideShapes())
          .children("Shapes", Icon(h, "chevronDown")),
        h.div
          .class("side-strip")
          .attrs({ id: "side-shapes", hidden: shapesShown ? undefined : "" })
          .children(
            shapes.length > 0
              ? StudyDiagrams(h, {
                  played,
                  shapes,
                  current: study.spotlight,
                  tierOf,
                  playing: look.beat,
                  chord: shown?.name,
                  strings: tuning.length,
                  stacked: { measure },
                })
              : h.p.class("muted", "note").children("No fretted notes here."),
          ),
      ),
  );
};
