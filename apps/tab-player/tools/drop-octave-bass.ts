import { fingeringNear, soundOf } from "@svjeez/tab";
import type { TabTool } from "@svjeez/tab";

/** Drops the lowest note of every chord an octave, when it fits on the neck without crowding another string. */
const tool: TabTool = {
  id: "drop-octave-bass",
  title: "Drop the bass an octave",
  run: ({ beats, open }) =>
    beats.map((beat) => {
      const sounding = beat.notes
        .flatMap((note) => {
          const pitch = soundOf(open, note.string, note.fret);

          return pitch === undefined ? [] : [{ note, pitch }];
        })
        .sort((a, b) => a.pitch - b.pitch);
      const low = sounding[0];

      if (!low || sounding.length < 2 || low.note.fret === "x") {
        return beat;
      }
      const spot = fingeringNear([low.pitch - 12], open, [
        { string: low.note.string, fret: low.note.fret },
      ])?.[0];

      if (!spot || beat.notes.some((n) => n !== low.note && n.string === spot.string)) {
        return beat;
      }

      return {
        ...beat,
        notes: beat.notes
          .map((n) => (n === low.note ? { ...n, string: spot.string, fret: spot.fret } : n))
          .sort((a, b) => a.string - b.string),
      };
    }),
};

export default tool;
