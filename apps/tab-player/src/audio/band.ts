import { twoFeelLine, walkingLine } from "./bassline.ts";
import type { Slot } from "./bassline.ts";
import { sameBand } from "./settings.ts";
import type { Band, Comp, Drums } from "../../model/sound.ts";
import type {
  BassEvent,
  ChordSpan,
  CompEvent,
  DrumEvent,
  DrumPiece,
  Song,
  SoundEvent,
} from "./song.ts";
import { swingBeat, swingTime } from "./swing.ts";
import { nearestRootless } from "./voicing.ts";

/** A hit in a comping figure: when in the measure (in beats), how long it rings (in beats) and how hard. */
interface Hit {
  readonly beat: number;
  readonly length: number;
  readonly level: number;
}

/** Charleston and its variations, one per measure in turn: the chord on one and the and of two, and a push on four. */
const CHARLESTON: ReadonlyArray<ReadonlyArray<Hit>> = [
  [
    { beat: 0, length: 0.75, level: 0.9 },
    { beat: 1.5, length: 0.4, level: 0.75 },
  ],
  [
    { beat: 0, length: 0.75, level: 0.9 },
    { beat: 1.5, length: 0.4, level: 0.75 },
  ],
  [
    { beat: 0, length: 0.75, level: 0.9 },
    { beat: 1.5, length: 0.4, level: 0.75 },
    { beat: 3.5, length: 0.4, level: 0.6 },
  ],
  [
    { beat: 0.5, length: 0.4, level: 0.7 },
    { beat: 2.5, length: 0.4, level: 0.8 },
  ],
];

/** A bossa guitar's two measures: syncopated chords over the clave. */
const BOSSA: ReadonlyArray<ReadonlyArray<Hit>> = [
  [
    { beat: 0, length: 0.5, level: 0.85 },
    { beat: 1.5, length: 0.5, level: 0.7 },
    { beat: 3, length: 0.5, level: 0.75 },
  ],
  [
    { beat: 1.5, length: 0.5, level: 0.7 },
    { beat: 2.5, length: 0.5, level: 0.75 },
    { beat: 3.5, length: 0.5, level: 0.6 },
  ],
];

/** Seconds between the notes of a rolled chord, low to high. */
const ROLL = 0.035;

const spanAt = (song: Song, time: number) =>
  song.chords.findIndex(({ at, end }) => at <= time + 1e-6 && time < end - 1e-6);

/** The chords' pitches, one rootless voicing per chord that changed, led smoothly from the one before. */
const voicingsOf = (spans: ReadonlyArray<ChordSpan>) => {
  let voicing: ReadonlyArray<number> | undefined;

  return spans.map(({ chord, fresh }) => {
    voicing = fresh || !voicing ? nearestRootless(chord, voicing) : voicing;

    return voicing;
  });
};

/** The comping hits of a measure of `beats` beats, with a hit wherever a chord starts. */
export const hitsOf = (
  style: Comp,
  bar: number,
  beats: number,
  starts: ReadonlyArray<number>,
  span: number,
): ReadonlyArray<Hit> => {
  const whole = beats === 4;
  const figure =
    style === "swing"
      ? CHARLESTON[bar % CHARLESTON.length]
      : style === "bossa"
        ? BOSSA[bar % BOSSA.length]
        : undefined;
  const base: ReadonlyArray<Hit> =
    figure && whole
      ? figure
      : style === "ballad"
        ? bar % 2 === 0 || !whole
          ? [{ beat: 0, length: Math.max(1, span - 0.1), level: 0.75 }]
          : [
              { beat: 0, length: 1.9, level: 0.75 },
              { beat: 2, length: 1.9, level: 0.6 },
            ]
        : [{ beat: 0, length: Math.max(0.5, beats / 2), level: 0.85 }];
  const hits = base.filter((hit) => hit.beat < beats);

  // A chord that starts where the figure is silent is struck there, so the harmony is never late.
  for (const start of starts) {
    if (start > 0 && !hits.some((hit) => Math.abs(hit.beat - start) < 0.25)) {
      hits.push({ beat: start, length: 0.5, level: 0.8 });
    }
  }

  return hits.toSorted((a, b) => a.beat - b.beat);
};

const comping = (song: Song, style: Comp, amount: number): ReadonlyArray<CompEvent> => {
  const voicings = voicingsOf(song.chords);
  const { quarter } = song.grid;
  const made: Array<CompEvent> = [];

  for (const [bar, { start, end }] of song.grid.measures.entries()) {
    const beats = Math.max(1, Math.round((end - start) / quarter));
    const starts = song.chords
      .filter((span) => span.at > start + 1e-6 && span.at < end - 1e-6)
      .map((span) => (span.at - start) / quarter);
    const first = song.chords[spanAt(song, start)];

    for (const hit of hitsOf(
      style,
      bar,
      beats,
      starts,
      first ? (first.end - first.at) / quarter : beats,
    )) {
      const at = start + swingBeat(hit.beat, amount) * quarter;
      const index = spanAt(song, start + hit.beat * quarter);
      const pitches = voicings[index];

      if (!pitches) {
        continue;
      }
      const length = Math.min(hit.length * quarter, (song.chords[index]?.end ?? end) - at);

      if (style === "ballad") {
        // Rolled: one note at a time, low to high.
        for (const [turn, pitch] of pitches.entries()) {
          made.push({
            kind: "comp",
            at: at + turn * ROLL,
            length,
            pitches: [pitch],
            level: hit.level * 0.55,
          });
        }
      } else {
        made.push({ kind: "comp", at, length, pitches, level: hit.level });
      }
    }
  }

  return made;
};

/** The bass's quarter-note slots: the chord in effect at each beat of every measure, if any. */
export const slotsOf = (
  song: Song,
): ReadonlyArray<{ readonly at: number; readonly slot: Slot | undefined }> => {
  const { quarter } = song.grid;
  let before = -1;

  return song.grid.measures.flatMap(({ start, end }) =>
    Array.from({ length: Math.max(1, Math.round((end - start) / quarter)) }, (_, beat) => {
      const at = start + beat * quarter;
      const index = spanAt(song, at);
      const chord = song.chords[index]?.chord;
      const slot = chord && { chord, beat, start: index !== before };
      before = index;

      return { at, slot };
    }),
  );
};

const bassing = (song: Song, style: "walking" | "two-feel"): ReadonlyArray<BassEvent> => {
  const { quarter } = song.grid;
  const slots = slotsOf(song);
  const marked = slots.map(({ slot }) => slot);
  const line = style === "walking" ? walkingLine(marked) : twoFeelLine(marked);
  const made: Array<BassEvent> = [];

  for (const [index, pitch] of line.entries()) {
    const at = slots[index]?.at;

    if (pitch === undefined || at === undefined) {
      continue;
    }
    let beats = 1;

    // A two-feel note rings until the next one, a walking note is a quarter, a little detached.
    while (
      style === "two-feel" &&
      index + beats < slots.length &&
      line[index + beats] === undefined &&
      slots[index + beats]?.slot !== undefined
    ) {
      beats++;
    }
    made.push({
      kind: "bass",
      at,
      length: Math.max(0.2, beats * quarter * (style === "walking" ? 0.9 : 0.95)),
      pitch,
    });
  }

  return made;
};

const hit = (at: number, piece: DrumPiece, level: number): DrumEvent => ({
  kind: "drum",
  at,
  piece,
  level,
});

/** A measure's drum hits as [beat, piece, level], for a style, `bar` measures in and `beats` beats long. */
export const patternOf = (
  style: Exclude<Drums, "off">,
  bar: number,
  beats: number,
): ReadonlyArray<readonly [number, DrumPiece, number]> => {
  const hits: Array<readonly [number, DrumPiece, number]> = [];

  for (let beat = 0; beat < beats; beat++) {
    if (style === "swing") {
      hits.push([beat, "ride", 0.55]);

      if (beat % 2 === 1) {
        hits.push([beat + 0.5, "ride", 0.4], [beat, "hat", 0.5]);
      }
      if (beat % 2 === 0) {
        hits.push([beat, "kick", 0.22]);
      }
    } else if (style === "bossa") {
      hits.push([beat, "shaker", 0.35], [beat + 0.5, "shaker", 0.22]);

      if (beat % 2 === 0) {
        hits.push([beat, "kick", 0.35]);
      }
    } else {
      hits.push([beat, "swish", 0.4]);

      if (beat % 2 === 1) {
        hits.push([beat, "tap", 0.5]);
      } else {
        hits.push([beat + 0.5, "swish", 0.22]);
      }
    }
  }
  if (style === "bossa") {
    // The clave on the cross-stick, over two measures.
    for (const beat of bar % 2 === 0 ? [0, 1.5, 3] : [1, 2]) {
      if (beat < beats) {
        hits.push([beat, "stick", 0.6]);
      }
    }
  }

  return hits;
};

const drumming = (song: Song, style: Exclude<Drums, "off">, amount: number) => {
  const { quarter } = song.grid;

  return song.grid.measures.flatMap(({ start, end }, bar) => {
    const beats = Math.max(1, Math.round((end - start) / quarter));

    return patternOf(style, bar, beats).map(([beat, piece, level]) =>
      hit(start + swingBeat(beat, amount) * quarter, piece, level),
    );
  });
};

/**
 * The song with its band: the tab's notes and click as they are, but with the off-beat eighths of the notes delayed by
 * the swing, the pad or bass replaced by the chosen comping, bass line and drums. Pure, and cheap enough to run
 * whenever the band changes. The tab's cursor is the straight grid, so swung sound runs a little behind it.
 */
export const arrange = (song: Song, band: Band): Song => {
  if (sameBand(band, { comp: "pad", bass: "roots", drums: "off", swing: 0 })) {
    return song;
  }
  const kept = song.events.flatMap((event): ReadonlyArray<SoundEvent> => {
    switch (event.kind) {
      case "note":
        return [{ ...event, at: swingTime(song.grid, event.at, band.swing) }];
      case "pad":
        return band.comp === "pad" ? [event] : [];
      case "bass":
        return band.bass === "roots" ? [event] : [];
      default:
        return [event];
    }
  });

  return {
    ...song,
    pads: band.comp === "pad" ? song.pads : [],
    events: [
      ...kept,
      ...(band.comp === "pad" ? [] : comping(song, band.comp, band.swing)),
      ...(band.bass === "roots" ? [] : bassing(song, band.bass)),
      ...(band.drums === "off" ? [] : drumming(song, band.drums, band.swing)),
    ].toSorted((a, b) => a.at - b.at),
  };
};
