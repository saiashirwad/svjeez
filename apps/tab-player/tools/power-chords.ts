import { chordOf, classOf, playable, soundOf } from "@svjeez/tab";
import type { Note, TabTool } from "@svjeez/tab";

/** Turns each chord into a power chord: its root, the fifth above, and the octave when it fits. */
const tool: TabTool = {
  id: "power-chords",
  title: "Power chords",
  run: ({ beats, open }) =>
    beats.map((beat) => {
      const pitches = beat.notes.flatMap((note) => {
        const pitch = soundOf(open, note.string, note.fret);

        return pitch === undefined ? [] : [pitch];
      });
      const chord = chordOf(pitches);

      if (!chord) {
        return beat;
      }
      const root = Math.min(...pitches.filter((p) => classOf(p) === chord.root));
      const near = beat.notes.flatMap((n) =>
        n.fret === "x" ? [] : [{ string: n.string, fret: n.fret }],
      );
      const spot =
        playable([root, root + 7, root + 12], open, near) ?? playable([root, root + 7], open, near);

      if (!spot) {
        return beat;
      }
      const notes = spot.map((s): Note => ({ string: s.string, fret: s.fret }));

      return { ...beat, notes: notes.sort((a, b) => a.string - b.string) };
    }),
};

export default tool;
