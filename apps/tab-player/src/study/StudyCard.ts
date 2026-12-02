import type { Html } from "@effect/ui/html";
import { nameOf } from "@svjeez/tab";
import type { Fretted } from "@svjeez/tab";
import type { TabPlayerMessage } from "../app/state.ts";
import { chordText } from "../doc/score.ts";
import { approachOf, intervalName } from "./harmony.ts";
import type { Played } from "./harmony.ts";

type H = Html.H<TabPlayerMessage>;

/** Each way a note is read against its chord, as the card says it. */
const ROLES = { tone: "chord tone", tension: "tension", outside: "outside" } as const;

/**
 * What a picked note does: its pitch and where it is played, its degree and function against the chord, where it goes
 * next (and whether it is a chromatic approach), the step from the note before, and other places to play it.
 */
export const StudyCard = (
  h: H,
  options: {
    readonly note: Played | undefined;
    /** The notes either side of it in the line. */
    readonly before: Played | undefined;
    readonly after: Played | undefined;
    readonly alternatives: ReadonlyArray<Fretted>;
  },
) => {
  const { note, before, after, alternatives } = options;

  if (!note) {
    return h.section
      .class("study-card")
      .children(h.p.class("muted").children("Click a note to see what it does against its chord."));
  }
  const approach = approachOf(note, after, ({ name }) => chordText(name))?.text;
  const [string, fret] = [note.note.string, note.note.fret];

  return h.section
    .class("study-card")
    .children(
      h.h3.children(
        nameOf(note.pitch),
        h.span.class("muted").children(` · string ${string}, fret ${fret}`),
      ),
      note.chord &&
        note.role &&
        h.p.children(
          `${note.degree} of ${chordText(note.chord.name)} · `,
          h.span.class("role", note.role).children(ROLES[note.role]),
        ),
      h.dl.children(
        h.dt.children("Goes to"),
        h.dd.children(
          after
            ? [
                `${nameOf(after.pitch)}, ${intervalName(note.pitch, after.pitch)}`,
                after.degree !== undefined &&
                  after.chord &&
                  h.span
                    .class("muted")
                    .children(` (${after.degree} of ${chordText(after.chord.name)})`),
              ]
            : "the end of the line",
        ),
        approach !== undefined && h.dt.children("Approach"),
        approach !== undefined && h.dd.children(approach),
        h.dt.children("From"),
        h.dd.children(
          before
            ? `${nameOf(before.pitch)}, ${intervalName(before.pitch, note.pitch)}`
            : "the start of the line",
        ),
        h.dt.children("Also at"),
        h.dd
          .class("alternatives")
          .children(
            alternatives.length === 0
              ? h.span.class("muted").children("nowhere else in frets 2 to 12")
              : alternatives.map((spot) =>
                  h.span
                    .class("chip-static")
                    .key(`${spot.string}/${spot.fret}`)
                    .children(`string ${spot.string}, fret ${spot.fret}`),
                ),
          ),
      ),
    );
};
