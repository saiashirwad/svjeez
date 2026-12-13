import { classOf } from "@svjeez/tab";
import type { Chord } from "@svjeez/tab";
import type { Phrase } from "../audio/phrase.ts";
import { nearestVoicing } from "../audio/voicing.ts";
import type { GuideLine, Scale } from "./harmony.ts";

/** The lowest note of the 5th position's window on a guitar: the 5th fret of the low string. */
const WINDOW = 45;
/** Where the guide tones are played, around the middle of the neck. */
const MIDDLE = 62;

/** The chord's voicing, struck once. */
export const chordPhrase = (chord: Chord): Phrase => [
  { at: 0, pitches: nearestVoicing([...chord.tones, ...chord.tensions], undefined) },
];

/** The scale up from the lowest root inside the 5th position's window, one note a quarter, to the octave. */
export const scalePhrase = (chord: Chord, scale: Scale): Phrase => {
  const root = WINDOW + classOf(chord.root - WINDOW);

  return [...scale.steps, 12].map((step, at) => ({ at, pitches: [root + step] }));
};

/** The pitch of a class nearest `near`. */
const around = (pc: number, near: number) => {
  const up = classOf(pc - near);

  return up <= 6 ? near + up : near + up - 12;
};

/** The guide tones together, then each one's target. */
export const guidePhrase = (lines: ReadonlyArray<GuideLine>): Phrase => {
  const from = lines.map((line) => around(line.from, MIDDLE));

  return lines.length === 0
    ? []
    : [
        { at: 0, pitches: from },
        { at: 2, pitches: lines.map((line, at) => around(line.to, from[at] ?? MIDDLE)) },
      ];
};
