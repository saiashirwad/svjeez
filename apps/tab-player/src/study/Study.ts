import type { Html } from "@effect/ui/html";
import { parse } from "@svjeez/tab";
import { Result } from "effect";
import { resolveSpan } from "../../model/piece.ts";
import type { Piece } from "../../model/piece.ts";
import { TabPlayerMessage } from "../app/state.ts";
import type { TabPlayerModel } from "../app/state.ts";
import { chordText } from "../doc/score.ts";
import { drawnOf } from "../doc/spans.ts";
import { IconButton } from "../ui/IconButton.ts";
import { Icon } from "../ui/icons.ts";
import { alternativesOf, approachOf, lineOf, momentsOf, triadGroups } from "./harmony.ts";
import { StudyCard } from "./StudyCard.ts";
import { StudyChord } from "./StudyChord.ts";
import { StudyFretboard } from "./StudyFretboard.ts";
import { StudyTab } from "./StudyTab.ts";

type H = Html.H<TabPlayerMessage>;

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
  },
) => {
  const { model, piece, score, tuning } = options;
  const resolved = model.study && resolveSpan(drawnOf(piece).line, model.study);
  const parsed = Result.try(() => parse(score));

  if (!resolved || resolved === "orphaned" || Result.isFailure(parsed)) {
    return undefined;
  }
  const { from, to } = resolved.measures;
  const moments = momentsOf(parsed.success, tuning);
  const mine = moments.filter(({ measure }) => measure >= from && measure <= to);
  // The chords the measures play, in order, and the next one after them.
  const chords = mine
    .flatMap(({ chord }) => (chord ? [chord.name] : []))
    .filter((name, at, names) => name !== names[at - 1]);
  // The line the piece plays, whole: a note's neighbours can lie in the next measure.
  const line = lineOf(moments);
  const picked = moments
    .find(({ index }) => index === model.studyNote?.beat)
    ?.notes.find(({ note }) => note.string === model.studyNote?.string);
  // What the line spells in these measures: triads, and approach notes with the tone they lead to.
  const here = lineOf(mine);
  const groups = triadGroups(here, ({ name }) => chordText(name)).flatMap(({ from, to, label }) => {
    const [first, last] = [here[from], here[to]];

    return first && last ? [{ first: first.index, last: last.index, label }] : [];
  });
  const approaches = new Map(
    here.flatMap((each) => {
      const approach = approachOf(
        each,
        line[line.findIndex(({ index }) => index === each.index) + 1],
      );

      return approach ? [[`${each.index}/${each.note.string}`, approach.target] as const] : [];
    }),
  );
  const at = line.findIndex(({ index }) => index === picked?.index);
  // The chord panel follows the picked note, or else the measure's first chord, and looks on to the chord after it.
  const shownChord = picked?.chord ?? mine.find(({ chord }) => chord)?.chord;
  const afterShown = moments
    .slice((picked?.index ?? mine[0]?.index ?? 0) + 1)
    .find(({ chord }) => chord && chord.name !== shownChord?.name)?.chord;
  const last = chords.at(-1);
  const next = moments
    .slice((mine.at(-1)?.index ?? 0) + 1)
    .find(({ chord }) => chord && chord.name !== last)?.chord;

  return h.div
    .class("study")
    .attrs({ role: "dialog", "aria-label": "Study" })
    .children(
      h.header.class("study-head").children(
        h.button
          .class("btn")
          .attrs({
            type: "button",
            title: "Previous measure (←)",
            disabled: from === 0 ? "" : undefined,
          })
          .on("click", TabPlayerMessage.SteppedStudy({ by: -1 }))
          .children(Icon(h, "prev"), "prev"),
        h.h2.children(
          from === to ? `Measure ${from + 1}` : `Measures ${from + 1}–${to + 1}`,
          chords.length > 0 &&
            h.span.class("muted").children(` · ${chords.map(chordText).join(" ")}`),
        ),
        next && h.span.class("study-next").children(`→ ${chordText(next.name)}`),
        h.span.class("grow"),
        h.button
          .class("btn")
          .attrs({
            type: "button",
            title: "Next measure (→)",
            disabled: to >= piece.measures.length - 1 ? "" : undefined,
          })
          .on("click", TabPlayerMessage.SteppedStudy({ by: 1 }))
          .children("next", Icon(h, "next")),
        IconButton(h, { label: "Close (Esc)", icon: "x", onClick: TabPlayerMessage.ClosedStudy() }),
      ),
      h.div.class("study-body").children(
        StudyTab(h, { moments: mine, tuning, picked: model.studyNote, groups, approaches }),
        h.div.class("study-grid").children(
          StudyCard(h, {
            note: picked,
            before: line[at - 1],
            after: line[at + 1],
            alternatives: picked ? alternativesOf(picked, tuning) : [],
          }),
          StudyChord(h, { chord: shownChord, next: afterShown }),
        ),
        StudyFretboard(h, { moments: mine, tuning, picked: model.studyNote }),
      ),
    );
};
