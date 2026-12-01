import {
  chordNamed,
  degreeOf,
  keyNamed,
  lengthOf,
  nameOf,
  scaleDegreeOf,
  soundOf,
  tuningPitches,
} from "@svjeez/tab";
import type { Score } from "@svjeez/tab";

/** The most measures one analysis covers. */
export const ANALYZE_LIMIT = 32;

const VALUES = "whqest";
/** Roots whose major scale is written with flats: F, Bb, Eb, Ab, Db, Gb. */
const FLAT_MAJORS = new Set([5, 10, 3, 8, 1, 6]);

/**
 * Whether a chord or key is spelled with flats: by what its symbol says, else by the major key it sits in (a minor
 * chord in its relative major, a dominant in the key it leads to), so Gm7 has Bb and D7 has F#.
 */
const flatsOf = (symbol: string, root: number, quality: string) => {
  if (/^[A-G]b/.test(symbol)) {
    return true;
  }
  if (/^[A-G]#/.test(symbol)) {
    return false;
  }
  const home =
    quality === "7" || quality === "sus4"
      ? root + 5
      : /^(m(?!aj)|dim|min)/.test(quality)
        ? root + 3
        : root;

  return FLAT_MAJORS.has(home % 12);
};

/**
 * Reads measures `from` to `to` (1-based) of a score as theory, in compact JSON for an agent: the open strings, then per
 * beat its place, length, the chord and key in effect, and per note its string, fret, pitch with octave, MIDI number,
 * degree over the chord and degree in the key. `chord` stays on every beat it covers; `tones` and `key` come with the
 * beat where they begin to apply. Notes are spelled to suit the chord (else the key), with sharps otherwise.
 */
export const analyze = (score: Score, tuning: ReadonlyArray<string>, from: number, to: number) => {
  const open = tuningPitches(tuning);
  const last = Math.min(to, from + ANALYZE_LIMIT - 1);
  let index = 0;
  let chordName: string | undefined;
  let keyName: string | undefined;
  let shownChord: string | undefined;
  let shownKey: string | undefined;

  const measures = score.measures.flatMap((measure, m) => {
    let at = 0;
    const beats = measure.beats.map((beat) => {
      chordName =
        beat.chord === undefined ? chordName : beat.chord === "-" ? undefined : beat.chord;
      keyName = beat.key ?? keyName;
      const chord = chordName === undefined ? undefined : chordNamed(chordName);
      const key = keyName === undefined ? undefined : keyNamed(keyName);
      const flats = chord
        ? flatsOf(chord.name, chord.root, chord.quality)
        : key
          ? flatsOf(key.name, key.tonic, key.minor ? "m" : "")
          : false;
      const entry = {
        beat: index++,
        at: Math.round(at * 4000) / 1000,
        dur: `${VALUES[Math.log2(beat.duration)] ?? "q"}${".".repeat(beat.dots)}`,
        ...(beat.tuplet && { tuplet: `${beat.tuplet.count}:${beat.tuplet.in}` }),
        ...(chord && { chord: chord.name }),
        ...(chord &&
          shownChord !== chord.name && {
            tones: chord.tones.map((pc) => nameOf(pc, { flats, octave: false })),
          }),
        ...(key && shownKey !== key.name && { key: key.name }),
        notes: beat.notes.map((note) => {
          const pitch = soundOf(open, note.string, note.fret);

          return {
            s: note.string,
            f: note.fret,
            ...(pitch !== undefined && {
              p: nameOf(pitch, { flats }),
              midi: pitch,
              ...(chord && { deg: degreeOf(pitch, chord.root) }),
              ...(key && { sd: scaleDegreeOf(pitch, key) }),
            }),
          };
        }),
      };
      shownChord = chord?.name;
      shownKey = key?.name;
      at += lengthOf(beat);

      return entry;
    });

    return m + 1 >= from && m + 1 <= last ? [{ m: m + 1, beats }] : [];
  });

  return {
    tuning,
    open: open.map((pitch, i) => nameOf(pitch, { flats: /^[A-Ga-g]b/.test(tuning[i] ?? "") })),
    ...(last < to && { truncated: `Stopped at measure ${last}; ask again from ${last + 1}.` }),
    measures,
  };
};
