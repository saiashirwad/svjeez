import type { Paint } from "svjeez";
import type { Degree, ScaleDegree } from "./theory.ts";
import type { BeatRange } from "./timeline.ts";
import type { MarkStyle, NoteInfo, NoteLook } from "./types.ts";

/** A `notes` callback: how to draw one note, or nothing to leave it alone. */
export type Highlight = (info: NoteInfo) => NoteLook | undefined;

/** A mark's full style, as opposed to a paint: every svjeez paint object names its `kind`, and a mark style never does. */
export const isMarkStyle = (mark: Paint | MarkStyle | undefined): mark is MarkStyle =>
  typeof mark === "object" && !("kind" in mark);

/** Two looks as one: `over` wins field by field, and two mark styles merge the same way. */
const merge = (under: NoteLook, over: NoteLook): NoteLook => {
  const mark =
    isMarkStyle(under.mark) && isMarkStyle(over.mark)
      ? { ...under.mark, ...over.mark }
      : (over.mark ?? under.mark);

  return { ...under, ...over, ...(mark !== undefined && { mark }) };
};

/** Highlights stacked: each note gets every look that applies to it, later highlights winning field by field. */
export const layer =
  (...highlights: ReadonlyArray<Highlight | undefined>): Highlight =>
  (info) =>
    highlights.reduce<NoteLook | undefined>((look, highlight) => {
      const next = highlight?.(info);

      return next === undefined ? look : look === undefined ? next : merge(look, next);
    }, undefined);

/** A highlight that applies only to the beats of a range. */
export const within =
  (range: BeatRange, highlight: Highlight): Highlight =>
  (info) =>
    info.index >= range.from && info.index <= range.to ? highlight(info) : undefined;

/** A look for the notes that pass a test; the look can depend on the note. */
export const when =
  (test: (info: NoteInfo) => boolean, look: NoteLook | Highlight): Highlight =>
  (info) =>
    test(info) ? (typeof look === "function" ? look(info) : look) : undefined;

/** Looks by degree over the chord in effect: `byDegree({ R: { mark: accent }, "3": { color: blue } })`. */
export const byDegree =
  (looks: Partial<Record<Degree, NoteLook>>): Highlight =>
  ({ degree }) =>
    degree === undefined ? undefined : looks[degree];

/** Looks by degree in the key in effect: `byScaleDegree({ "1": { mark: accent } })`. */
export const byScaleDegree =
  (looks: Partial<Record<ScaleDegree, NoteLook>>): Highlight =>
  ({ scaleDegree }) =>
    scaleDegree === undefined ? undefined : looks[scaleDegree];

/**
 * Shows something in place of each fret: its degree over the chord in effect, its degree in the key, its note name,
 * or whatever a function says.
 */
export const labels =
  (show: "degree" | "scaleDegree" | "name" | ((info: NoteInfo) => string | undefined)): Highlight =>
  (info) => {
    const label = typeof show === "function" ? show(info) : info[show];

    return label === undefined ? undefined : { label };
  };
