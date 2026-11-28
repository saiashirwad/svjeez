import { lettering, casual, handwrite } from "@svjeez/fonts/handwriting";
import { arrow, group, ease, span, track } from "svjeez";
import type { SceneElement, Vec } from "svjeez";
import { theme } from "./kit";

/** The marker the landing page writes in. */
const hand = await casual();

interface NoteProps {
  readonly text: string;
  /** The middle of the note's baseline. */
  readonly at: Vec;
  /** When the pen starts, in the shot's seconds. */
  readonly from: number;
  readonly size?: number;
  /** A slight tilt, in degrees, as if jotted down. */
  readonly tilt?: number;
  /** A hand-drawn arrow out of the side of the writing it points toward, ending this far from that side. */
  readonly to?: Vec;
}

const WIDTH = 900;

/** Faster than the landing page's pen: a note has to be done well before its shot ends. */
const SPEED = 1100;

/** A handwritten aside on the stage, written stroke by stroke, with an arrow at what it is about. */
export const note = ({ text, at, from, size = 38, tilt = -4, to }: NoteProps): SceneElement => {
  const { end } = handwrite(hand, text, { width: WIDTH, y: 0, from, size, speed: SPEED });
  const half = (text.length * size * 0.5) / 2 + 10;
  const start: Vec = to ? [Math.sign(to[0]) * half, -size * 0.3] : [0, 0];
  const tip: Vec = to ? [start[0] + to[0], start[1] + to[1]] : start;
  const drawn = span(end + 0.05, 0.3);

  return group({ offset: at, motion: { rotate: tilt } }, [
    group(
      { offset: [-WIDTH / 2, 0] },
      lettering({
        font: hand,
        text,
        width: WIDTH,
        y: 0,
        from,
        size,
        speed: SPEED,
        ink: theme.text,
      }),
    ),
    to &&
      arrow({
        from: start,
        to: tip,
        head: 11,
        bend: 0.25,
        stroke: { paint: theme.text, width: 3, cap: "round", join: "round" },
        draw: track(0).to(1, drawn, { curve: ease.out }),
      }),
  ]);
};
