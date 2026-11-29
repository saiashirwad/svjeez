import type { TabTool } from "./edit.ts";
import { harmonyAt } from "./format.ts";
import { distanceOf, fingeringNear, fingerings, voicings } from "./fretting.ts";
import type { Fretted } from "./fretting.ts";
import { chordOf, classOf, soundOf } from "./theory.ts";
import type { Pitch } from "./theory.ts";
import type { Beat, Note } from "./types.ts";

/** A beat's notes that sound, with their pitches, lowest first. */
const soundingOf = (beat: Beat, open: ReadonlyArray<Pitch>) =>
  beat.notes
    .flatMap((note) => {
      const pitch = soundOf(open, note.string, note.fret);

      return pitch === undefined ? [] : [{ note, pitch }];
    })
    .sort((a, b) => a.pitch - b.pitch);

const frettedOf = (notes: ReadonlyArray<Note>): ReadonlyArray<Fretted> =>
  notes.flatMap((n) => (n.fret === "x" ? [] : [{ string: n.string, fret: n.fret }]));

/**
 * A fingering for these pitches near `near`, trying harder each time: the exact notes in the usual four-fret stretch,
 * then in five, then any voicing of the same chord over the same bass, the fullest and nearest first. A guitar can't
 * play every voicing of every chord; this keeps the chord's notes and its bass when it can't.
 */
export const playable = (
  pitches: ReadonlyArray<Pitch>,
  open: ReadonlyArray<Pitch>,
  near: ReadonlyArray<Fretted>,
): ReadonlyArray<Fretted> | undefined => {
  const exact =
    fingeringNear(pitches, open, near) ?? fingeringNear(pitches, open, near, { span: 5 });

  if (exact || pitches.length === 0) {
    return exact;
  }
  const bass = Math.min(...pitches);
  const options = voicings(bass, pitches.map(classOf), open);
  // As many notes as the original where possible, then the shortest move for the hand.
  const target = Math.min(pitches.length, Math.max(0, ...options.map((o) => o.length)));

  return options
    .filter((o) => o.length === target)
    .reduce<ReadonlyArray<Fretted> | undefined>(
      (best, o) => (best === undefined || distanceOf(near, o) < distanceOf(near, best) ? o : best),
      undefined,
    );
};

/** Pitches folded by octaves into what the strings can reach, so a transposition never falls off the neck. */
const reachable = (pitches: ReadonlyArray<Pitch>, open: ReadonlyArray<Pitch>, frets = 24) => {
  const low = Math.min(...open);
  const high = Math.max(...open) + frets;

  return pitches.map((p) => {
    let pitch = p;

    while (pitch < low) {
      pitch += 12;
    }
    while (pitch > high) {
      pitch -= 12;
    }

    return pitch;
  });
};

/**
 * The beat with its sounding notes moved to new pitches on a new fingering. Each new pitch takes the techniques of the
 * old note at the same rank, lowest to lowest; dead notes stay where they were. Nothing changes when nothing fits even
 * after `playable` thins the chord.
 */
const revoice = (
  beat: Beat,
  open: ReadonlyArray<Pitch>,
  pitches: ReadonlyArray<Pitch>,
  near: ReadonlyArray<Fretted>,
  pick: (pitches: ReadonlyArray<Pitch>) => ReadonlyArray<Fretted> | undefined = (p) =>
    playable(p, open, near),
): Beat => {
  const sounding = soundingOf(beat, open);
  const placed = pick(pitches);
  const dead = beat.notes.filter((n) => n.fret === "x");

  if (!placed || dead.some((d) => placed.some((p) => p.string === d.string))) {
    return beat;
  }
  const byPitch = [...placed].sort(
    (a, b) => (open[a.string - 1] ?? 0) + a.fret - ((open[b.string - 1] ?? 0) + b.fret),
  );
  const notes = byPitch.map(({ string, fret }, rank): Note => {
    const { string: _, fret: __, ...techniques } = sounding[rank]?.note ?? { string, fret };

    return { ...techniques, string, fret };
  });

  return { ...beat, notes: [...notes, ...dead].sort((a, b) => a.string - b.string) };
};

/** Moves every note by `semitones`, on its own string where the fret allows, otherwise to a fingering nearby. */
export const transpose = (semitones: number): TabTool => ({
  id: `transpose${semitones >= 0 ? "+" : ""}${semitones}`,
  title: `Transpose ${semitones >= 0 ? "+" : ""}${semitones}`,
  run: ({ beats, open }) =>
    beats.map((beat) => {
      const shifted = beat.notes.map((n) =>
        n.fret === "x" ? n : { ...n, fret: n.fret + semitones },
      );

      if (shifted.every((n) => n.fret === "x" || (n.fret >= 0 && n.fret <= 24))) {
        return { ...beat, notes: shifted };
      }

      return revoice(
        beat,
        open,
        reachable(
          soundingOf(beat, open).map(({ pitch }) => pitch + semitones),
          open,
        ),
        frettedOf(beat.notes),
      );
    }),
});

/** Moves everything an octave up (1) or down (-1). */
export const octave = (direction: 1 | -1): TabTool => ({
  ...transpose(12 * direction),
  id: direction > 0 ? "octave-up" : "octave-down",
  title: direction > 0 ? "Octave up" : "Octave down",
});

/** A chord's pitch classes in chord-tone order, root first: root, third, fifth, seventh. */
const toneOrder = (pitches: ReadonlyArray<Pitch>): ReadonlyArray<number> => {
  const root = chordOf(pitches)?.root ?? classOf(Math.min(...pitches));

  return [...new Set(pitches.map(classOf))].sort((a, b) => classOf(a - root) - classOf(b - root));
};

/**
 * The next inversion of every chord: up (1) puts the next chord tone in the bass (root, then third, then fifth), down
 * (-1) the one before. The other notes stay where they are unless they'd sit under the new bass, in which case they
 * go up an octave; the voicing is then fingered as close to the old one as it can be.
 */
export const invert = (direction: 1 | -1): TabTool => ({
  id: direction > 0 ? "invert-up" : "invert-down",
  title: direction > 0 ? "Invert up" : "Invert down",
  run: ({ beats, open }) =>
    beats.map((beat) => {
      const pitches = soundingOf(beat, open).map(({ pitch }) => pitch);
      const order = toneOrder(pitches);
      const low = pitches[0];

      if (low === undefined || order.length < 2) {
        return beat;
      }
      const target =
        order[(order.indexOf(classOf(low)) + direction + order.length) % order.length] ?? 0;
      // The new bass: that tone just above the old bass going up, just below it going down.
      const bass =
        direction > 0 ? low + classOf(target - low) : low - (classOf(low - target) || 12);
      // The note of that tone nearest the new bass becomes the bass; every other note rises above it.
      const taken = pitches.reduce(
        (best, p, i) =>
          classOf(p) === target &&
          (best < 0 || Math.abs(p - bass) < Math.abs((pitches[best] ?? 0) - bass))
            ? i
            : best,
        -1,
      );
      const others = pitches
        .filter((_, i) => i !== taken)
        .map((p) => {
          let pitch = p;

          while (pitch <= bass) {
            pitch += 12;
          }

          return pitch;
        });
      // Raising notes can land two on one pitch; a unison would waste a string.
      const moved = [...new Set([bass, ...others])];

      return revoice(beat, open, reachable(moved, open), frettedOf(beat.notes));
    }),
});

const sameFingering = (a: ReadonlyArray<Fretted>, b: ReadonlyArray<Fretted>) =>
  a.length === b.length &&
  a.every((n) => b.some((m) => m.string === n.string && m.fret === n.fret));

/** Plays the same pitches with the next fingering (1) or the one before (-1), easiest first. */
export const refinger = (step: 1 | -1 = 1): TabTool => ({
  id: step > 0 ? "refinger-next" : "refinger-previous",
  title: step > 0 ? "Next fingering" : "Previous fingering",
  run: ({ beats, open }) =>
    beats.map((beat) => {
      const pitches = soundingOf(beat, open).map(({ pitch }) => pitch);
      const current = frettedOf(beat.notes);

      return revoice(beat, open, pitches, current, (p) => {
        const options = fingerings(p, open);
        const at = options.findIndex((o) => sameFingering(o, current));

        return options[
          (((at < 0 ? 0 : at + step) % options.length) + options.length) % options.length
        ];
      });
    }),
});

/** Plays everything as near a fret position as it can: `toPosition(5)` keeps the hand around the 5th fret. */
export const toPosition = (fret: number): TabTool => ({
  id: `position-${fret}`,
  title: `Move to fret ${fret}`,
  run: ({ beats, open }) =>
    beats.map((beat) =>
      revoice(
        beat,
        open,
        soundingOf(beat, open).map(({ pitch }) => pitch),
        [{ string: 0, fret: Math.max(1, fret) }],
      ),
    ),
});

/** Plays the range backwards, beat by beat. */
export const reverse = (): TabTool => ({
  id: "reverse",
  title: "Play backwards",
  run: ({ beats }) => [...beats].reverse(),
});

/**
 * Marks the chords the range spells: each beat whose notes spell a chord other than the one in effect gets that chord's
 * `@` marker, so names appear above the staff and highlights read every note against it.
 */
export const nameChords = (): TabTool => ({
  id: "name-chords",
  title: "Name chords",
  run: ({ score, range, beats, open }) => {
    let current = harmonyAt(score, range.from).chord;

    return beats.map((beat) => {
      const spelled = chordOf(soundingOf(beat, open).map(({ pitch }) => pitch));

      if (beat.chord !== undefined) {
        current = beat.chord === "-" ? undefined : beat.chord;

        return beat;
      }
      if (!spelled || spelled.name === current) {
        return beat;
      }
      current = spelled.name;

      return { ...beat, chord: spelled.name };
    });
  },
});

/** The tools that ship with the library. */
export const TOOLS: ReadonlyArray<TabTool> = [
  transpose(1),
  transpose(-1),
  octave(1),
  octave(-1),
  invert(1),
  invert(-1),
  refinger(1),
  refinger(-1),
  reverse(),
  nameChords(),
];
