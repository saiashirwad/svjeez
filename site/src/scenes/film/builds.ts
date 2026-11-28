import { group, span } from "svjeez";
import type { SceneElement, Span } from "svjeez";
import { morphingListing } from "./listing";
import { CODE_COLUMN, shown, spring } from "./kit";

export interface BuildsProps {
  readonly name: string;
  /** The file with its first n pieces in place. */
  readonly file: (n: number) => string;
  /** When each piece lands in the file, in the slide's seconds. */
  readonly lands: ReadonlyArray<number>;
  /** How long the slide lasts. */
  readonly duration: number;
  /** What the pieces draw, given when each one starts playing. */
  readonly result: (plays: ReadonlyArray<number>) => SceneElement;
}

/** A beat after a piece lands, it plays. */
export const playsOf = (lands: ReadonlyArray<number>): Array<number> => lands.map((t) => t + 0.6);

export const builds = ({ name, file, lands, duration, result }: BuildsProps): SceneElement => {
  const steps: Array<Span> = lands.map((t) => span(t, spring.settle));

  return group({ motion: shown(duration, 0.1) }, [
    morphingListing({
      name,
      size: 20,
      states: [0, ...lands.map((_, i) => i + 1)].map(file),
      steps,
      edits: 0,
      full: { box: CODE_COLUMN },
    }),
    result(playsOf(lands)),
  ]);
};
