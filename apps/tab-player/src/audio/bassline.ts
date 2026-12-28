import { classOf } from "@svjeez/tab";

/** The bass's range: E1 to C3, as MIDI pitches. */
export const BASS_LOW = 28;
export const BASS_HIGH = 48;

/** A quarter-note slot of the song: the chord in effect, whether it began here, and which beat of its measure. */
export interface Slot {
  readonly chord: {
    readonly root: number;
    readonly bass: number;
    readonly tones: ReadonlyArray<number>;
  };
  readonly start: boolean;
  readonly beat: number;
}

/** The pitch of class `pc` inside the bass's range that is nearest `target`; the lower one on a tie. */
const near = (pc: number, target: number) => {
  let best = BASS_LOW + classOf(pc - BASS_LOW);

  for (let pitch = best; pitch <= BASS_HIGH; pitch += 12) {
    if (Math.abs(pitch - target) < Math.abs(best - target)) {
      best = pitch;
    }
  }

  return best;
};

const inRange = (pitch: number) => pitch >= BASS_LOW && pitch <= BASS_HIGH;

/** Where the line starts, and a root's octave is chosen near: the middle of the range. */
const MIDDLE = 38;

/**
 * A walking line, one pitch per slot (undefined where no chord sounds). A chord's first slot is its bass note; the
 * slots after it walk through its third, fifth and seventh toward the next chord; the slot before the next chord's
 * first is an approach: a half step above or below its root, or a whole step on every other chord. A walk that has no
 * chord after it ends on a chord tone. Every pitch is between E1 and C3.
 */
export const walkingLine = (
  slots: ReadonlyArray<Slot | undefined>,
): ReadonlyArray<number | undefined> => {
  const line: Array<number | undefined> = slots.map(() => undefined);
  const starts: Array<number> = [];
  let last = MIDDLE;

  for (const [index, slot] of slots.entries()) {
    if (slot?.start === true) {
      last = near(slot.chord.bass, last);
      line[index] = last;
      starts.push(index);
    }
  }
  for (const [turn, from] of starts.entries()) {
    const slot = slots[from];

    if (!slot) {
      continue;
    }
    let end = from + 1;

    while (end < slots.length && slots[end] !== undefined && slots[end]?.start !== true) {
      end++;
    }
    const upcoming = end < slots.length && slots[end]?.start === true ? line[end] : undefined;
    const target = upcoming ?? line[from] ?? MIDDLE;
    const tones = new Set(slot.chord.tones.map((pc) => classOf(pc)));
    tones.delete(classOf(slot.chord.root));
    let before = line[from] ?? MIDDLE;

    for (let index = from + 1; index < end; index++) {
      const approach = index === end - 1 && upcoming !== undefined;
      let pitch: number;

      if (approach) {
        const whole = turn % 2 === 1 ? 2 : 1;
        const below =
          before <= target ? [target - whole, target + whole] : [target + whole, target - whole];
        pitch = below.find((candidate) => inRange(candidate) && candidate !== before) ?? target - 1;
      } else {
        const heading = target === before ? 1 : Math.sign(target - before);
        const aim = before + heading * 3;
        const candidates = Array.from(
          { length: BASS_HIGH - BASS_LOW + 1 },
          (_, offset) => BASS_LOW + offset,
        ).flatMap((candidate) =>
          tones.has(classOf(candidate)) && candidate !== before ? [candidate] : [],
        );
        pitch = candidates.reduce(
          (best, candidate) =>
            Math.abs(candidate - aim) < Math.abs(best - aim) ? candidate : best,
          candidates[0] ?? before,
        );
      }
      line[index] = pitch;
      before = pitch;
    }
  }

  return line;
};

/** A two-feel: the bass note on beat one and the fifth above it on beat three, a note per slot of those. */
export const twoFeelLine = (
  slots: ReadonlyArray<Slot | undefined>,
): ReadonlyArray<number | undefined> =>
  slots.map((slot) => {
    if (!slot) {
      return undefined;
    }
    const root = BASS_LOW + classOf(slot.chord.bass - BASS_LOW);

    if (slot.start || slot.beat === 0) {
      return root;
    }

    return slot.beat === 2 ? root + 7 : undefined;
  });
