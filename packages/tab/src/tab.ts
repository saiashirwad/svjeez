import {
  circle,
  clock,
  ease,
  group,
  moved,
  path,
  rect,
  scaled,
  sequence,
  shape,
  span,
  text,
  track,
} from "svjeez";
import type { Anim, Font, Geometry, Paint, PathBuilder, SceneElement, Vec } from "svjeez";
import { SceneError } from "svjeez/render";
import { typeset } from "./chordset.ts";
import { GLYPHS } from "./glyphs.ts";
import { isMarkStyle } from "./highlight.ts";
import { inksOf, snapOf } from "./style.ts";
import type { Inks } from "./style.ts";
import { SPACING, gapOf, layoutOf } from "./layout.ts";
import type { Extent, Layout, PlacedBeat, PlacedMeasure, System } from "./layout.ts";
import { lengthOf, parse } from "./parse.ts";
import {
  chordNamed,
  chordOf,
  degreeOf,
  keyNamed,
  nameOf,
  scaleDegreeOf,
  soundOf,
  tuningPitches,
} from "./theory.ts";
import type { Chord, Key } from "./theory.ts";
import type {
  Beat,
  MarkStyle,
  Note,
  NoteInfo,
  NoteLook,
  Score,
  TabMeasure,
  TabProps,
  TabRow,
  TabRows,
} from "./types.ts";

const STANDARD = ["E", "B", "G", "D", "A", "E"] as const;

/** Where a chord name on a rest lines up: as if the rest were a one-digit note. */
const REST_NOTE: Note = { string: 1, fret: 0 };

const BEND = new Map([
  [0.25, "¼"],
  [0.5, "½"],
  [1, "full"],
  [1.5, "1½"],
]);

/** Flags past a quarter note: 1 for an eighth, 3 for a thirty-second. */
const flagsOf = (duration: number) => Math.max(0, Math.log2(duration) - 2);

/** The bend amounts in a beat, smallest first: each gets its own arrow. */
const amountsOf = (beat: Beat) =>
  [...new Set(beat.notes.flatMap((n) => (n.bend === undefined ? [] : [n.bend])))].sort(
    (p, q) => p - q,
  );

/** How far apart side-by-side bend arrows sit: the widest label and a little air. */
const bendStepOf = (face: Font, size: number, amounts: ReadonlyArray<number>) =>
  Math.max(0, ...amounts.map((a) => face.measure(BEND.get(a) ?? String(a), 0.6 * size))) +
  0.4 * size;

const segments = (rows: ReadonlyArray<readonly [Vec, Vec]>): PathBuilder =>
  rows.reduce((p, [from, to]) => p.moveTo(from).lineTo(to), path());

type GlyphName = keyof typeof GLYPHS;
type RestName = "rest1" | "rest2" | "rest4" | "rest8" | "rest16" | "rest32";

const flagGlyphOf = (duration: number): "flag8" | "flag16" | "flag32" =>
  duration >= 32 ? "flag32" : duration >= 16 ? "flag16" : "flag8";

const restGlyphOf = (duration: number): RestName =>
  duration >= 32
    ? "rest32"
    : duration >= 16
      ? "rest16"
      : duration >= 8
        ? "rest8"
        : duration >= 4
          ? "rest4"
          : duration === 2
            ? "rest2"
            : "rest1";

/** A glyph outline scaled from staff spaces to pixels and placed with its origin at `at`. */
const glyph = (name: GlyphName, space: number, at: Vec): Geometry =>
  moved(scaled(path.parse(GLYPHS[name].d), space), at);

/** A beat with the line it landed on, so connectors can find their neighbors. */
interface Slot {
  readonly row: number;
  readonly system: System;
  readonly measure: PlacedMeasure;
  readonly placed: PlacedBeat;
  readonly index: number;
}

/** Sizes every mark derives from, in pixels. */
interface Metrics {
  readonly size: number;
  readonly gap: number;
  /**
   * A staff space for a rest glyph: 0.6 of a string gap, as a tab's strings sit wider apart than a staff's lines, unless
   * that stands taller than the staff (or 1.2 gaps on a short one).
   */
  readonly restSpace: (rest: RestName) => number;
  /** A staff space for flag glyphs. */
  readonly flagSpace: number;
  readonly stemGap: number;
  readonly stemLength: number;
  readonly beam: number;
  readonly beamStep: number;
}

export interface Look {
  readonly props: TabProps;
  readonly face: Font;
  readonly metrics: Metrics;
  readonly strings: number;
  readonly layout: Layout;
  /** Seconds per whole note, when playing. */
  readonly whole: number | undefined;
  /** The second the first beat plays at, on the clock the cursor runs on. */
  readonly origin: number;
  /** How each part is painted. */
  readonly inks: Inks;
  /** What the `notes` callback asked for this note. */
  readonly decor: (note: Note) => NoteLook | undefined;
  /** The text a note shows: its fret, or the callback's label. */
  readonly label: (note: Note) => string;
  /** Whether a small diamond stands left of a note's number: a harmonic the callback did not relabel. */
  readonly diamond: (note: Note) => boolean;
  /** How far left of its number a note's diamond reaches, and 0 for a note without one. */
  readonly lead: (note: Note) => number;
  /** Half the room a note's number, and its mark, take across. */
  readonly halfOf: (note: Note) => number;
  /** The whole tab, in whole notes. */
  readonly length: number;
  /** Whether fret numbers carry ids (`fret.measure.beat.string`) for a page to find and light them. */
  readonly ids: boolean;
}

const metricsOf = (size: number, strings: number, face: Font): Metrics => {
  const cap = ((face.metrics.capHeight ?? 0.72) * size) / 2;
  const gap = gapOf(size);
  const stemLength = Math.round(1.9 * size);

  return {
    size,
    gap,
    restSpace: (rest) =>
      Math.min(0.6 * gap, Math.max((strings - 1) * gap, 1.2 * gap) / GLYPHS[rest].height),
    flagSpace: stemLength / 3.6,
    // Stems start below the lowest a tie under the bottom string can bow.
    stemGap: Math.round(Math.max(0.6 * size, cap + 2.5 + 0.15 * size)),
    stemLength,
    beam: Math.max(2, Math.round(0.26 * size)),
    beamStep: Math.max(4, Math.round(0.45 * size)),
  };
};

/** Chord names are set a step larger than the fret numbers, so the changes read first. */
const CHORD_SCALE = 1.15;

/** A harmonic's diamond, as multiples of the type size: its height and width, and the gap to the number. */
const DIAMOND = { height: 0.45, width: 0.36, gap: 0.14 } as const;

/** How far a beat's marks reach either side of its x: fret labels, rests, dots, flags and bends. */
const extentOf =
  (face: Font, m: Metrics, halfOf: (note: Note) => number, lead: (note: Note) => number) =>
  (beat: Beat): Extent => {
    const { size } = m;
    const halves = beat.notes.map(halfOf);
    const half = Math.max(0, ...halves);
    // A chord name starts at the first number's left edge and needs its width, and some air, to the right.
    const nameReach =
      beat.chord === undefined || beat.chord === "-"
        ? 0
        : typeset(face, beat.chord, CHORD_SCALE * size).width -
          halfOf(beat.notes[0] ?? REST_NOTE) +
          0.6 * size;

    if (beat.notes.length === 0) {
      const rest =
        (GLYPHS[restGlyphOf(beat.duration)].width * m.restSpace(restGlyphOf(beat.duration))) / 2;

      return { left: rest, right: Math.max(rest, nameReach) };
    }
    const dots = beat.dots > 0 ? (0.38 + 0.3 * (beat.dots - 1) + 0.15) * size : 0;
    const flags = flagsOf(beat.duration);
    const flag = flags > 0 ? GLYPHS[flagGlyphOf(beat.duration)].width * m.flagSpace : 0;
    const vibrato = beat.notes.some((n) => n.vibrato) ? 0.9 * size : 0;
    const amounts = amountsOf(beat);
    const step = bendStepOf(face, size, amounts);
    const bend =
      amounts.length === 0 ? 0 : half + 0.85 * size + (amounts.length - 1) * step + step / 2;
    // A slide or slur needs room to be seen; a tie arrives from the left.
    const joins = beat.notes.some((n) => n.to === "slide")
      ? 0.9 * size
      : beat.notes.some((n) => n.to)
        ? 0.5 * size
        : 0;
    const tied = beat.notes.some((n) => n.tied) ? 0.5 * size : 0;

    return {
      left: Math.max(0, ...beat.notes.map((n) => halfOf(n) + lead(n))) + tied,
      right: Math.max(half + joins, dots, flag, bend, vibrato, nameReach),
    };
  };

/** The mark behind a note's number, `width` wide and `height` tall, centered on `at`. */
const markOf = (
  mark: Paint | MarkStyle,
  id: string,
  at: Vec,
  width: number,
  height: number,
  cap: number,
): ReadonlyArray<SceneElement> => {
  const style: MarkStyle = isMarkStyle(mark) ? mark : { fill: mark };
  const fill = style.fill ?? style.edge;
  const edge = style.edge ?? style.fill;
  const edgeOpacity = style.edgeOpacity ?? 0.6;
  const edgeWidth = style.edgeWidth ?? 1;
  const shapeOf = style.shape ?? "pill";

  if (fill === undefined || edge === undefined) {
    return [];
  }
  if (shapeOf === "underline") {
    const y = at[1] + cap / 2 + 1.5 + edgeWidth / 2;

    return [
      shape({
        key: `mark.${id}`,
        geometry: segments([
          [
            [at[0] - width / 2, y],
            [at[0] + width / 2, y],
          ],
        ]),
        stroke: { paint: edge, width: edgeWidth, cap: "round" },
        opacity: edgeOpacity,
      }),
    ];
  }
  const w = shapeOf === "circle" ? Math.max(width, height) : width;
  const radius =
    shapeOf === "box" ? 1.5 : shapeOf === "circle" ? height / 2 : Math.min(4.5, height / 2);
  const geometry = rect(w, height, { radius: Math.min(radius, w / 2) });

  return [
    shape({
      key: `mark.${id}`,
      geometry,
      at,
      anchor: "center",
      fill,
      opacity: style.fillOpacity ?? 0.22,
    }),
    ...(edgeOpacity > 0 && edgeWidth > 0
      ? [
          shape({
            key: `markedge.${id}`,
            geometry: rect(w - edgeWidth, height - edgeWidth, {
              radius: Math.max(0, Math.min(radius, w / 2) - edgeWidth / 2),
            }),
            at,
            anchor: "center",
            stroke: { paint: edge, width: edgeWidth },
            opacity: edgeOpacity,
          }),
        ]
      : []),
  ];
};

/** What the `notes` callback asks of each note, worked out once before layout so sizes and drawing agree. */
const decorOf = (
  score: Score,
  tuning: ReadonlyArray<string>,
  paint: ((info: NoteInfo) => NoteLook | undefined) | undefined,
): ReadonlyMap<Note, NoteLook> => {
  const looks = new Map<Note, NoteLook>();

  if (!paint) {
    return looks;
  }
  const open = tuningPitches(tuning);
  let index = 0;
  // The harmony the score names, carried forward from beat to beat.
  let named: Chord | undefined;
  let key: Key | undefined;

  for (const [measure, { beats }] of score.measures.entries()) {
    for (const beat of beats) {
      if (beat.chord !== undefined) {
        named = beat.chord === "-" ? undefined : chordNamed(beat.chord);
      }
      if (beat.key !== undefined) {
        key = keyNamed(beat.key);
      }
      const pitches = beat.notes.flatMap((n) => {
        const pitch = soundOf(open, n.string, n.fret);

        return pitch === undefined ? [] : [pitch];
      });
      const spelled = chordOf(pitches);
      const chord = named ?? spelled;

      for (const note of beat.notes) {
        const pitch = soundOf(open, note.string, note.fret);
        const look = paint({
          note,
          beat,
          index,
          measure,
          pitch,
          name: pitch === undefined ? undefined : nameOf(pitch, { octave: false }),
          chord,
          spelled,
          degree: chord && pitch !== undefined ? degreeOf(pitch, chord.root) : undefined,
          key,
          scaleDegree: key && pitch !== undefined ? scaleDegreeOf(pitch, key) : undefined,
          tuning: open,
        });

        if (look) {
          looks.set(note, look);
        }
      }
      index++;
    }
  }

  return looks;
};

export const lookOf = (props: TabProps): Look => {
  const size = props.size ?? 12;
  const tuning = props.tuning ?? STANDARD;
  const face = "face" in props.font ? props.font.face() : props.font;
  const score = typeof props.score === "string" ? parse(props.score) : props.score;
  const outside = score.measures
    .flatMap(({ beats }, measure) =>
      beats.flatMap(({ notes }) => notes.map((note) => ({ note, measure }))),
    )
    .find(({ note }) => note.string > tuning.length);

  if (outside) {
    throw new SceneError(
      `A note in measure ${outside.measure + 1} is on string ${outside.note.string}, but the tuning has ${tuning.length} strings.`,
      "Add strings to the tuning, or move the note to a string it has.",
    );
  }
  const metrics = metricsOf(size, tuning.length, face);
  const decor = decorOf(score, tuning, props.notes);
  const label = (note: Note) => {
    const fret = String(note.fret);

    return decor.get(note)?.label ?? (note.ghost || note.tied ? `(${fret})` : fret);
  };
  // A harmonic has a small diamond left of its number.
  const diamond = (note: Note) => note.harmonic === true && label(note) === String(note.fret);
  // A mark reaches a little past its number; a circle at least as wide as it is tall.
  const markHeight = Math.min((face.metrics.capHeight ?? 0.72) * size + 8, metrics.gap - 2);
  const halfOf = (note: Note) => {
    const mark = decor.get(note)?.mark;
    const text = face.measure(label(note), size) / 2;

    if (mark === undefined) {
      return text;
    }
    const circle = isMarkStyle(mark) && mark.shape === "circle";

    return circle ? Math.max(text + 4.5, markHeight / 2) : text + 4.5;
  };
  const lead = (note: Note) => (diamond(note) ? (DIAMOND.gap + DIAMOND.width) * size : 0);
  const widestName = Math.max(0, ...tuning.map((name) => face.measure(name, 0.7 * size)));
  const layout = layoutOf(score, {
    size,
    width: props.width,
    strings: tuning.length,
    gutter: widestName + 0.6 * size,
    extentOf: extentOf(face, metrics, halfOf, lead),
    ...(props.roomBelow !== undefined && { roomBelow: props.roomBelow }),
    ...(props.roomAbove !== undefined && { roomAbove: props.roomAbove }),
  });
  const whole = props.play && (4 * 60) / props.play.bpm;
  const length = score.measures
    .flatMap(({ beats }) => beats)
    .reduce((total, beat) => total + lengthOf(beat), 0);

  const origin = props.play?.clock === undefined ? (props.play?.start ?? 0) : 0;

  const inks = inksOf(props.colors, props.style);

  return {
    props,
    face,
    metrics,
    strings: tuning.length,
    layout,
    whole,
    length,
    origin,
    inks,
    decor: (note) => decor.get(note),
    label,
    diamond,
    lead,
    halfOf,
    ids: false,
  };
};

/** The tab's size, and when playing, the second its cursor reaches the end. */
export const measureTab = (props: TabProps): TabMeasure => {
  const { layout, whole, length } = lookOf(props);
  const play = props.play;

  return {
    size: [layout.width, layout.height],
    ...(play && whole !== undefined && { end: play.start + length * whole }),
  };
};

export const tab = (props: TabProps): SceneElement => {
  const look = lookOf(props);
  const { layout, whole, length } = look;
  const play = props.play;

  const slots = slotsOf(layout);

  const parts = [
    ...layout.systems.map((system, row) =>
      group({ key: `line.${row}` }, [
        ...shadeOf(look, system),
        staffOf(look, system, row, row === layout.systems.length - 1),
        rhythmOf(look, system),
        ...harmonicsOf(look, system),
        cursorOf(
          look,
          system,
          slots.filter((slot) => slot.row === row),
        ),
      ]),
    ),
    group(
      { key: "notes" },
      slots.map((slot) => beatOf(look, slots, slot)),
    ),
  ];

  // On a named clock the cursor plays where the static file shows it, and page code can take it over.
  const timed =
    play?.clock !== undefined && whole !== undefined && length > 0
      ? [sequence({ clock: clock(play.clock, span(play.start, length * whole)) }, parts)]
      : parts;

  return group({ key: props.key, offset: props.at ?? [0, 0] }, timed);
};

/** Every beat with the line it landed on, numbered across the tab. */
const slotsOf = (layout: Layout): ReadonlyArray<Slot> =>
  layout.systems
    .flatMap((system, row) =>
      system.measures.flatMap((measure) =>
        measure.beats.map((placed) => ({ row, system, measure, placed })),
      ),
    )
    .map((slot, index) => ({ ...slot, index }));

/** A CSS color for a paint a page draws with itself: a token follows the page's color scheme. */
const cssOf = (paint: Paint): string | undefined =>
  typeof paint === "string"
    ? paint
    : paint.kind === "token"
      ? `light-dark(${paint.light}, ${paint.dark})`
      : undefined;

/** A short, stable name for text: the 53-bit cyrb53 hash, in base 36. */
const hashOf = (text: string) => {
  let a = 0xde_ad_be_ef;
  let b = 0x41_c6_ce_57;

  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    a = Math.imul(a ^ code, 2_654_435_761);
    b = Math.imul(b ^ code, 1_597_334_677);
  }
  a = Math.imul(a ^ (a >>> 16), 2_246_822_507) ^ Math.imul(b ^ (b >>> 13), 3_266_489_909);
  b = Math.imul(b ^ (b >>> 16), 2_246_822_507) ^ Math.imul(a ^ (a >>> 13), 3_266_489_909);

  return (4_294_967_296 * (2_097_151 & b) + (a >>> 0)).toString(36);
};

/** A number for each font a tab is set in, so a row's key changes with its font. */
const fonts = new WeakMap<Font, number>();
let fontCount = 0;

/**
 * The tab as rows, one per line, each drawn on its own: draw only the rows that changed, or only those on screen. Line
 * breaking is the whole tab's, so the rows stacked at their `top`s look exactly like `tab()`. Rows never draw the
 * cursor, the measure playing or the notes lit while playing: a page draws those over them from `marks`, with
 * `rowPlayer()` from `@svjeez/tab/page`, which finds each row's fret numbers by the ids they carry.
 */
export const tabRows = (props: TabProps): TabRows => {
  const { play: _, ...still } = props;
  const look: Look = { ...lookOf(still), ids: true };
  const { layout, inks, face } = look;
  const { size } = look.metrics;
  const slots = slotsOf(layout);
  const [dx, dy] = props.at ?? [0, 0];
  const font = fonts.get(face) ?? fontCount++;
  fonts.set(face, font);
  // What every row's pixels depend on besides its own beats.
  const shared = JSON.stringify([
    font,
    look.metrics,
    props.tuning ?? STANDARD,
    layout.width,
    layout.left,
    layout.staff,
    inks,
    dx,
    props.firstMeasure ?? 0,
    props.roomBelow ?? 0,
    props.roomAbove ?? 0,
  ]);
  const cursor = cssOf(inks.cursor.paint);
  const measure = cssOf(inks.measure.paint);
  const playing = cssOf(inks.playing.paint);

  const rows = layout.systems.map((system, row): TabRow => {
    const top = system.band;
    const bottom = layout.systems[row + 1]?.band ?? layout.height;
    const final = row === layout.systems.length - 1;
    const own = slots.filter((slot) => slot.row === row);
    // Beats of one tuplet group by identity, which text can't show: number the groups instead.
    const tuplets = new Map<object, number>();
    const content = JSON.stringify([
      shared,
      row === 0,
      final,
      system.top - top,
      bottom - top,
      system.lanes,
      system.measures.map(({ index, left, right, beats }) => [
        index,
        left,
        right,
        beats.map(({ beat, x, width, start }) => {
          if (beat.tuplet && !tuplets.has(beat.tuplet)) {
            tuplets.set(beat.tuplet, tuplets.size);
          }

          return [
            x,
            width,
            start - (beats[0]?.start ?? 0),
            { ...beat, tuplet: beat.tuplet && [beat.tuplet, tuplets.get(beat.tuplet)] },
            beat.notes.map(look.decor),
          ];
        }),
      ]),
    ]);

    return {
      index: row,
      measures: [system.measures[0]?.index ?? 0, system.measures.at(-1)?.index ?? 0],
      top: dy + top,
      height: bottom - top,
      key: hashOf(content),
      draw: () =>
        group({ key: props.key, offset: [dx, dy] }, [
          group({ key: `line.${row}` }, [
            staffOf(look, system, row, final),
            rhythmOf(look, system),
            ...harmonicsOf(look, system),
          ]),
          group(
            { key: "notes" },
            own.map((slot) => beatOf(look, slots, slot)),
          ),
        ]),
    };
  });

  return {
    size: [layout.width, layout.height],
    rows,
    marks: {
      ...(cursor !== undefined &&
        inks.cursor.opacity > 0 && {
          cursor: {
            fill: cursor,
            opacity: inks.cursor.opacity,
            width: inks.cursor.width,
            above: Math.round(0.7 * size),
            height: layout.staff + Math.round(1.4 * size),
          },
        }),
      ...(measure !== undefined &&
        inks.measure.opacity > 0 && {
          measure: { fill: measure, opacity: inks.measure.opacity, pad: Math.round(0.6 * size) },
        }),
      ...(playing !== undefined && { playing: { fill: playing } }),
    },
  };
};

const yOf = (look: Look, system: System, string: number) =>
  system.top + (string - 1) * look.metrics.gap;

/** Where the string breaks for its fret numbers on this line, left to right. */
const gaps = (
  look: Look,
  system: System,
  string: number,
): ReadonlyArray<readonly [number, number]> =>
  system.measures
    .flatMap(({ beats }) => beats)
    .flatMap(({ beat, x }) =>
      beat.notes
        .filter((note) => note.string === string)
        .map((note): readonly [number, number] => {
          const half = look.halfOf(note) + 1.5;

          return [x + 0.5 - half - look.lead(note), x + 0.5 + half];
        }),
    );

/** A string drawn from `left` to `right` as the runs between its gaps, so the numbers sit in open space. */
const runsOf = (
  holes: ReadonlyArray<readonly [number, number]>,
  left: number,
  right: number,
  y: number,
): ReadonlyArray<readonly [Vec, Vec]> => {
  const runs: Array<readonly [Vec, Vec]> = [];
  let from = left;

  for (const [start, end] of holes) {
    if (start > from) {
      runs.push([
        [from, y],
        [start, y],
      ]);
    }
    from = Math.max(from, end);
  }
  if (right > from) {
    runs.push([
      [from, y],
      [right, y],
    ]);
  }

  return runs;
};

const staffOf = (look: Look, system: System, row: number, final: boolean): SceneElement => {
  const { strings, layout, props, inks } = look;
  const { size } = look.metrics;
  const right = system.measures.at(-1)?.right ?? layout.left;
  const top = system.top;
  const bottom = top + layout.staff + 1;
  const ys = Array.from({ length: strings }, (_, i) => yOf(look, system, i + 1));
  const lines = { paint: inks.strings.paint, width: inks.strings.width };
  const bars = { paint: inks.bars.paint, width: inks.bars.width };
  const lineAt = snapOf(inks.strings.width);
  const barAt = snapOf(inks.bars.width);
  const bar = (key: string, x: number) =>
    shape({
      key,
      geometry: segments([
        [
          [x + barAt, top],
          [x + barAt, bottom],
        ],
      ]),
      stroke: bars,
      opacity: inks.bars.opacity,
    });

  return group([
    shape({
      key: `strings.${row}`,
      geometry: segments(
        ys.flatMap((y, i) => runsOf(gaps(look, system, i + 1), layout.left, right, y + lineAt)),
      ),
      stroke: lines,
      opacity: inks.strings.opacity,
    }),
    ...system.measures.map(({ index, left }) => bar(`bar.${index}`, left)),
    ...(final
      ? [
          bar("bar.thin", right - 5),
          shape({
            key: "bar.end",
            geometry: rect(3, layout.staff + 1),
            at: [right - 3, top],
            fill: inks.bars.paint,
            opacity: inks.bars.opacity,
          }),
        ]
      : [bar(`bar.close${row}`, right)]),
    ...system.measures.map(({ index, left }) =>
      text(
        {
          key: `num.${index}`,
          font: props.font,
          size: 0.55 * size,
          at: [left + 1, top - system.lanes.number],
          anchor: "bottom-left",
          fill: inks.measureNumbers.paint,
          opacity: inks.measureNumbers.opacity,
        },
        String(index + 1 + (props.firstMeasure ?? 0)),
      ),
    ),
    ...(row === 0
      ? (props.tuning ?? STANDARD).map((name, i) =>
          text(
            {
              key: `tune.${i}`,
              font: props.font,
              size: 0.7 * size,
              at: [layout.left - 0.3 * size, (ys[i] ?? top) + 0.5],
              anchor: "right",
              fill: inks.tuning.paint,
              opacity: inks.tuning.opacity,
            },
            name,
          ),
        )
      : []),
  ]);
};

/** "Harm." over each run of beats that hold harmonics, with a dashed line along the run that ends in a short tick. */
const harmonicsOf = (look: Look, system: System): ReadonlyArray<SceneElement> => {
  const at = system.lanes.harmonic;
  const { face, props, inks } = look;
  const { size } = look.metrics;
  const runs: Array<Array<PlacedBeat>> = [];
  let open = false;

  for (const placed of system.measures.flatMap(({ beats }) => beats)) {
    if (!placed.beat.notes.some((n) => n.harmonic)) {
      open = false;
    } else if (open) {
      runs.at(-1)?.push(placed);
    } else {
      runs.push([placed]);
      open = true;
    }
  }
  const labelSize = 0.55 * size;
  const labelWidth = face.measure("Harm.", labelSize);
  const reach = (placed: PlacedBeat | undefined, sign: 1 | -1) =>
    Math.max(
      0,
      ...(placed?.beat.notes ?? [])
        .filter((n) => n.harmonic)
        .map((n) => (sign < 0 ? look.halfOf(n) + look.lead(n) : look.halfOf(n))),
    );

  return at === undefined
    ? []
    : runs.flatMap((run, k) => {
        const first = run[0];
        const last = run.at(-1);
        const left = (first?.x ?? 0) + 0.5 - reach(first, -1);
        const y = system.top - at - 0.5 * labelSize;
        const from = left + labelWidth + 0.3 * size;
        // The line never runs past the staff's end; a run too near it has only its label.
        const to = Math.min(
          Math.max((last?.x ?? 0) + 0.5 + reach(last, 1), from + 0.6 * size),
          (system.measures.at(-1)?.right ?? 0) - 2,
        );
        const line = { paint: inks.harmonics.paint, width: inks.harmonics.width };

        return [
          text(
            {
              key: `harm.${system.band}.${k}`,
              font: props.font,
              size: labelSize,
              at: [left, system.top - at],
              anchor: "bottom-left",
              fill: inks.harmonics.paint,
              opacity: inks.harmonics.opacity,
            },
            "Harm.",
          ),
          ...(to > from + 1
            ? [
                shape({
                  key: `harmline.${system.band}.${k}`,
                  geometry: segments([
                    [
                      [from, y],
                      [to, y],
                    ],
                  ]),
                  stroke: { ...line, dash: [3, 3] },
                  opacity: inks.harmonics.opacity,
                }),
                shape({
                  key: `harmtick.${system.band}.${k}`,
                  geometry: segments([
                    [
                      [to, y],
                      [to, y + 0.3 * size],
                    ],
                  ]),
                  stroke: line,
                  opacity: inks.harmonics.opacity,
                }),
              ]
            : []),
        ];
      });
};

/** A band behind the measure playing, while it plays; drawn only when `style.measure` has an opacity. */
const shadeOf = (look: Look, system: System): ReadonlyArray<SceneElement> => {
  const { inks, whole, layout } = look;
  const { size } = look.metrics;

  if (whole === undefined || inks.measure.opacity <= 0) {
    return [];
  }

  return system.measures.flatMap(({ index, left, right, beats }) => {
    const first = beats[0];
    const last = beats.at(-1);

    if (!first || !last) {
      return [];
    }
    const from = look.origin + first.start * whole;
    const to = look.origin + (last.start + lengthOf(last.beat)) * whole;
    const pad = Math.round(0.6 * size);

    return [
      shape({
        key: `measure.${index}`,
        geometry: rect(right - left - 1, layout.staff + 2 * pad, { radius: 2 }),
        at: [left + 1, system.top - pad],
        fill: inks.measure.paint,
        opacity: track(0).set(inks.measure.opacity, span(from)).set(0, span(to)),
      }),
    ];
  });
};

/** The beat that next sounds on this string, or the one before. */
const neighbor = (slots: ReadonlyArray<Slot>, from: number, string: number, step: 1 | -1) => {
  for (let i = from + step; i >= 0 && i < slots.length; i += step) {
    const slot = slots[i];
    const note = slot?.placed.beat.notes.find((n) => n.string === string);

    if (slot && note) {
      return { slot, note };
    }
  }

  return undefined;
};

const beatOf = (look: Look, slots: ReadonlyArray<Slot>, slot: Slot): SceneElement => {
  const { placed, system, measure } = slot;
  const { beat, x } = placed;
  const id = `${measure.index}.${measure.beats.indexOf(placed)}`;
  const lane = system.lanes.chord;
  const named =
    beat.chord === undefined || beat.chord === "-" || lane === undefined
      ? []
      : [
          group(
            { key: `chordname.${id}`, ...(look.ids && { id: `chord.${id}` }) },
            typeset(look.face, beat.chord, CHORD_SCALE * look.metrics.size).pieces.map((piece) => {
              const at: Vec = [
                x + 0.5 - look.halfOf(beat.notes[0] ?? REST_NOTE) + piece.x,
                system.top - lane - piece.rise,
              ];
              const { paint, opacity } = look.inks.chordNames;

              return piece.kind === "text"
                ? text(
                    {
                      font: look.props.font,
                      size: piece.size,
                      at,
                      anchor: "baseline-left",
                      fill: paint,
                      opacity: piece.bass ? opacity * 0.7 : opacity,
                    },
                    piece.text,
                  )
                : shape({
                    geometry: glyph(piece.mark, piece.space, at),
                    fill: paint,
                    opacity: piece.bass ? opacity * 0.7 : opacity,
                  });
            }),
          ),
        ];

  if (beat.notes.length === 0) {
    const alone = measure.beats.length === 1;

    // A measure of chord changes and no notes reads as a lead sheet: rhythm slashes, one per quarter beat.
    if (
      measure.beats.every((p) => p.beat.notes.length === 0) &&
      measure.beats.some((p) => p.beat.chord !== undefined && p.beat.chord !== "-")
    ) {
      const { strings } = look;
      const { gap } = look.metrics;
      const count = Math.max(1, Math.round(4 / beat.duration));
      // Alone in the measure, spread across it; else from the beat's x, a quarter note's share of its width apart.
      const step = (alone ? measure.right - measure.left : placed.width) / count;
      const half = Math.min(0.5 * gap, step / 3);
      const middle = system.top + ((strings - 1) * gap) / 2 + 0.5;

      return group([
        ...named,
        ...Array.from({ length: count }, (_, i) => {
          const cx = Math.round(alone ? measure.left + (i + 0.5) * step : x + i * step) + 0.5;

          return shape({
            key: `slash.${id}.${i}`,
            geometry: segments([
              [
                [cx - half, middle + half],
                [cx + half, middle - half],
              ],
            ]),
            stroke: { paint: look.inks.rests.paint, width: Math.max(2, 0.3 * gap), cap: "flat" },
            opacity: look.inks.rests.opacity,
          });
        }),
      ]);
    }

    return group([
      ...named,
      restOf(
        look,
        system,
        alone ? Math.round((measure.left + measure.right) / 2) : x,
        beat.duration,
        id,
      ),
    ]);
  }
  const { face, props, inks } = look;
  const { size } = look.metrics;
  const halves = beat.notes.map(look.halfOf);
  const widest = Math.max(...halves);
  const amounts = amountsOf(beat);
  const step = bendStepOf(face, size, amounts);
  const bendLine = { paint: inks.bends.paint, width: inks.bends.width, cap: "round" as const };
  const cx = x + 0.5;
  const tipY = system.top - (system.lanes.bend ?? 0);
  const tipX = (amount: number) => cx + widest + 0.85 * size + amounts.indexOf(amount) * step;

  const bends = beat.notes.flatMap((note, i) => {
    if (note.bend === undefined) {
      return [];
    }
    const y = yOf(look, system, note.string) + 0.5;
    const tip = tipX(note.bend);
    const from = cx + (halves[i] ?? 0) + 2;
    const turn = cx + widest + 2;

    return [
      ...(turn > from + 0.5
        ? [
            shape({
              key: `bendrun.${id}.${note.string}`,
              geometry: segments([
                [
                  [from, y],
                  [turn, y],
                ],
              ]),
              stroke: bendLine,
              opacity: inks.bends.opacity,
            }),
          ]
        : []),
      shape({
        key: `bend.${id}.${note.string}`,
        geometry: path()
          .moveTo([Math.max(from, turn), y])
          .quadTo([tip, y], [tip, tipY + 3]),
        stroke: bendLine,
        opacity: inks.bends.opacity,
      }),
    ];
  });
  const labels = amounts.flatMap((amount) => [
    shape({
      key: `arrow.${id}.${amount}`,
      geometry: path()
        .moveTo([tipX(amount) - 2.6, tipY + 3.5])
        .lineTo([tipX(amount), tipY])
        .lineTo([tipX(amount) + 2.6, tipY + 3.5])
        .close(),
      fill: inks.bends.paint,
      opacity: inks.bends.opacity,
    }),
    text(
      {
        key: `bendlabel.${id}.${amount}`,
        font: props.font,
        size: 0.6 * size,
        at: [tipX(amount), tipY - 1.5],
        anchor: "bottom",
        fill: inks.bendLabels.paint,
        opacity: inks.bendLabels.opacity,
      },
      BEND.get(amount) ?? String(amount),
    ),
  ]);

  const vibrato = (): ReadonlyArray<SceneElement> => {
    if (!beat.notes.some((n) => n.vibrato) || system.lanes.vibrato === undefined) {
      return [];
    }
    // Bravura's wiggle segments tile one advance apart, as many as fit before the next beat.
    const space = 0.7 * size;
    const step = GLYPHS.vibrato.advance * space;
    const count = Math.max(2, Math.floor((placed.width - 0.5 * size) / step));
    const vy = system.top - system.lanes.vibrato;

    return Array.from({ length: count }, (_, k) =>
      shape({
        key: `vib.${id}.${k}`,
        geometry: glyph("vibrato", space, [cx + k * step, vy]),
        fill: inks.vibrato.paint,
        opacity: inks.vibrato.opacity,
      }),
    );
  };

  return group({ key: `beat.${id}` }, [
    ...beat.notes.map((note, i) =>
      noteOf(look, slots, slot, note, halves[i] ?? 0, `${id}.${note.string}`),
    ),
    ...named,
    ...bends,
    ...labels,
    ...vibrato(),
  ]);
};

const noteOf = (
  look: Look,
  slots: ReadonlyArray<Slot>,
  slot: Slot,
  note: Note,
  half: number,
  id: string,
): SceneElement => {
  const { face, props, whole, inks } = look;
  const { size } = look.metrics;
  const { system, placed } = slot;
  const x = placed.x + 0.5;
  const y = yOf(look, system, note.string) + 0.5;
  const play = props.play;
  const lineOf = (part: "slurs" | "ties" | "slides") => ({
    stroke: { paint: inks[part].paint, width: inks[part].width, cap: "round" as const },
    opacity: inks[part].opacity,
  });

  const own = look.decor(note);
  const color = own?.color ?? inks.frets.paint;
  const fill: Anim<Paint> =
    play && whole !== undefined
      ? track<Paint>(color)
          .set(inks.playing.paint, span(look.origin + placed.start * whole))
          .set(color, span(look.origin + (placed.start + lengthOf(placed.beat)) * whole))
      : color;
  const cap = (face.metrics.capHeight ?? 0.72) * size;
  // The mark sits in the string's gap, and never reaches the next string's numbers.
  const markHeight = Math.min(cap + 8, look.metrics.gap - 2);
  const marker =
    own?.mark === undefined ? [] : markOf(own.mark, id, [x, y], 2 * half, markHeight, cap);

  const previous = note.tied ? neighbor(slots, slot.index, note.string, -1) : undefined;
  const next = note.to ? neighbor(slots, slot.index, note.string, 1) : undefined;
  const joined = next && next.slot.row === slot.row ? next : undefined;

  /**
   * A filled crescent from beside one number to beside the next, kept in the gap between this string's digits and the
   * next string's. `side` is -1 above the string, 1 below it; the ink's width scales its thickness.
   */
  const arc = (part: "slurs" | "ties", key: string, from: number, to: number, side: 1 | -1) => {
    const half = ((face.metrics.capHeight ?? 0.72) * size) / 2;
    const near = 0.3 * size;
    // Over the top string the arc stays under the measure numbers; under the bottom one, above the stems.
    const outer =
      side < 0 && note.string === 1
        ? SPACING.floor * size - 2
        : side > 0 && note.string === look.strings
          ? look.metrics.stemGap - 2
          : look.metrics.gap - half - Math.max(1.6, 0.1 * size);
    const thick = (0.1 * size * inks[part].width) / 1.1;
    const tip = 0.02 * size;
    const room = Math.max(thick + tip + 0.1 * size, outer - near);
    const wanted = Math.min(Math.max(0.18 * (to - from), 0.3 * size), 0.55 * look.metrics.gap);
    const height = Math.min(room, wanted);
    const base = y + side * near;
    const mid = (from + to) / 2;

    return shape({
      key,
      geometry: path()
        .moveTo([from, base])
        .quadTo([mid, base + side * 2 * height], [to, base])
        .lineTo([to, base + side * tip])
        .quadTo([mid, base + side * (tip + 2 * (height - thick - tip))], [from, base + side * tip])
        .close(),
      fill: inks[part].paint,
      opacity: inks[part].opacity,
    });
  };

  const connector = (): ReadonlyArray<SceneElement> => {
    if (!joined) {
      return [];
    }
    const nx = joined.slot.placed.x + 0.5;
    const nhalf = look.halfOf(joined.note);

    if (note.to === "slur") {
      return [arc("slurs", `slur.${id}`, x + half + 0.1 * size, nx - nhalf - 0.1 * size, -1)];
    }
    const up = joined.note.fret !== "x" && note.fret !== "x" && joined.note.fret > note.fret;
    const lift = 0.22 * size;
    const clear = Math.max(2, 0.12 * size);

    return [
      shape({
        key: `slide.${id}`,
        geometry: segments([
          [
            [x + half + clear, y + (up ? lift : -lift)],
            [nx - nhalf - clear, y + (up ? -lift : lift)],
          ],
        ]),
        ...lineOf("slides"),
      }),
    ];
  };

  const tie =
    previous && previous.slot.row === slot.row
      ? [
          arc(
            "ties",
            `tie.${id}`,
            previous.slot.placed.x + 0.5 + look.halfOf(previous.note) + 0.1 * size,
            x - half - 0.1 * size,
            1,
          ),
        ]
      : [];

  // A harmonic's small hollow diamond stands just left of its number, centered on it.
  const rhombus = look.diamond(note)
    ? [
        shape({
          key: `harmonic.${id}`,
          geometry: path()
            .moveTo([x - half - DIAMOND.gap * size - DIAMOND.width * size, y])
            .lineTo([
              x - half - DIAMOND.gap * size - (DIAMOND.width * size) / 2,
              y - (DIAMOND.height * size) / 2,
            ])
            .lineTo([x - half - DIAMOND.gap * size, y])
            .lineTo([
              x - half - DIAMOND.gap * size - (DIAMOND.width * size) / 2,
              y + (DIAMOND.height * size) / 2,
            ])
            .close(),
          stroke: { paint: fill, width: Math.max(1, Math.round(0.06 * size * 2) / 2) },
          opacity: own?.opacity ?? inks.frets.opacity,
        }),
      ]
    : [];

  return group([
    ...marker,
    ...rhombus,
    // Pinned by its baseline so the digits, not the line box, center on the string in any font.
    text(
      {
        key: `fret.${id}`,
        ...(look.ids && { id: `fret.${id}` }),
        font: props.font,
        size,
        at: [x, y + cap / 2],
        anchor: "baseline-center",
        fill,
        opacity: own?.opacity ?? inks.frets.opacity,
      },
      look.label(note),
    ),
    ...connector(),
    ...tie,
  ]);
};

const restOf = (
  look: Look,
  system: System,
  x: number,
  duration: number,
  id: string,
): SceneElement => {
  const { strings } = look;
  const { gap, restSpace } = look.metrics;
  const key = `rest.${id}`;

  // A whole rest hangs from the line above the middle; a half rest sits on the line below it; shorter rests center on the staff.
  const middle = system.top + ((strings - 1) * gap) / 2 + 0.5;
  const line = system.top + Math.floor((strings - 1) / 2) * gap + 0.5;

  return shape({
    key,
    geometry: glyph(restGlyphOf(duration), restSpace(restGlyphOf(duration)), [
      x + 0.5,
      duration === 1 ? line : duration === 2 ? line + gap : middle,
    ]),
    fill: look.inks.rests.paint,
    opacity: look.inks.rests.opacity,
  });
};

/** Stems hang below the staff; eighths and shorter beam together within each quarter-note pulse. */
const rhythmOf = (look: Look, system: System): SceneElement => {
  const { layout, props, metrics, inks } = look;
  const stemAt = snapOf(inks.stems.width);
  const { size, stemGap, stemLength, beam, beamStep, flagSpace } = metrics;
  const stemTop = system.top + layout.staff + stemGap + (props.roomBelow ?? 0);
  const beamY = stemTop + stemLength;
  const parts: Array<SceneElement> = [];

  for (const measure of system.measures) {
    const origin = measure.beats[0]?.start ?? 0;
    const groups: Array<Array<PlacedBeat>> = [];
    let pulse = -1;

    for (const [b, placed] of measure.beats.entries()) {
      const { beat, x, start } = placed;
      const id = `${measure.index}.${b}`;

      if (beat.notes.length === 0) {
        pulse = -1;
        continue;
      }
      const end = beat.duration === 2 ? stemTop + Math.round(0.55 * stemLength) : beamY;

      if (beat.duration > 1) {
        parts.push(
          shape({
            key: `stem.${id}`,
            geometry: segments([
              [
                [x + stemAt, stemTop],
                [x + stemAt, end],
              ],
            ]),
            stroke: { paint: inks.stems.paint, width: inks.stems.width },
            opacity: inks.stems.opacity,
          }),
        );
      }
      for (let d = 0; d < beat.dots; d++) {
        parts.push(
          shape({
            key: `dot.${id}.${d}`,
            geometry: circle(0.12 * size),
            offset: [
              x + 0.5 + (0.38 + 0.3 * d) * size,
              beat.duration === 1 ? stemTop + 0.4 * size : stemTop + (end - stemTop) * 0.55,
            ],
            fill: inks.dots.paint,
            opacity: inks.dots.opacity,
          }),
        );
      }

      if (beat.duration < 8) {
        pulse = -1;
        continue;
      }
      const here = Math.floor((start - origin) / 0.25 + 1e-6);
      const open = groups.at(-1);

      if (open && here === pulse) {
        open.push(placed);
      } else {
        groups.push([placed]);
      }
      pulse = here;
    }

    for (const run of groups) {
      const first = run[0];
      const last = run.at(-1);

      if (!first || !last) {
        continue;
      }
      const id = `${measure.index}.${measure.beats.indexOf(first)}`;

      if (run.length === 1) {
        parts.push(
          shape({
            key: `flag.${id}`,
            geometry: glyph(flagGlyphOf(first.beat.duration), flagSpace, [first.x + 1, beamY]),
            fill: inks.flags.paint,
            opacity: inks.flags.opacity,
          }),
        );
        continue;
      }
      parts.push(
        shape({
          key: `beam.${id}.0`,
          geometry: rect(last.x - first.x + 1, beam),
          at: [first.x, beamY - beam],
          fill: inks.beams.paint,
          opacity: inks.beams.opacity,
        }),
      );

      for (let k = 1; k < 4; k++) {
        const y = beamY - beam - k * beamStep + beam;
        let i = 0;

        while (i < run.length) {
          if (flagsOf(run[i]?.beat.duration ?? 0) <= k) {
            i++;
            continue;
          }
          let j = i;
          while (j + 1 < run.length && flagsOf(run[j + 1]?.beat.duration ?? 0) > k) {
            j++;
          }
          const a = run[i]?.x ?? 0;
          const b = run[j]?.x ?? 0;
          const stub = Math.round(0.55 * size);
          const [from, to] = i === j ? (i > 0 ? [a - stub, a] : [a, a + stub]) : [a, b];
          parts.push(
            shape({
              key: `beam.${id}.${k}.${i}`,
              geometry: rect(to - from + 1, beam),
              at: [from, y - beam],
              fill: inks.beams.paint,
              opacity: inks.beams.opacity,
            }),
          );
          i = j + 1;
        }
      }
    }

    const tuplets: Array<Array<PlacedBeat>> = [];
    for (const placed of measure.beats) {
      const open = tuplets.at(-1);
      const tuplet = placed.beat.tuplet;

      if (!tuplet) {
        continue;
      }
      if (open && open[0]?.beat.tuplet === tuplet && open.length < tuplet.count) {
        open.push(placed);
      } else {
        tuplets.push([placed]);
      }
    }

    for (const run of tuplets) {
      const a = (run[0]?.x ?? 0) + 0.5;
      const b = (run.at(-1)?.x ?? 0) + 0.5;
      const mid = (a + b) / 2;
      // The middle of a pixel, so a 1px line covers one row of pixels instead of blurring across two.
      const by = Math.floor(beamY + 0.75 * size) + 0.5;
      const label = String(run[0]?.beat.tuplet?.count ?? 3);
      const gap = look.face.measure(label, 0.65 * size) / 2 + 3;
      const hook = 0.3 * size;
      const id = `${measure.index}.${run[0] ? measure.beats.indexOf(run[0]) : 0}`;

      if (b - a > 2 * gap) {
        const stroke = { paint: inks.tuplets.paint, width: inks.tuplets.width };
        parts.push(
          shape({
            key: `bracket.${id}.l`,
            geometry: segments([
              [
                [a, by - hook],
                [a, by],
              ],
              [
                [a, by],
                [mid - gap, by],
              ],
            ]),
            stroke,
            opacity: inks.tuplets.opacity,
          }),
          shape({
            key: `bracket.${id}.r`,
            geometry: segments([
              [
                [mid + gap, by],
                [b, by],
              ],
              [
                [b, by],
                [b, by - hook],
              ],
            ]),
            stroke,
            opacity: inks.tuplets.opacity,
          }),
        );
      }
      parts.push(
        text(
          {
            key: `tuplet.${id}`,
            font: props.font,
            size: 0.65 * size,
            at: [mid, by],
            anchor: "center",
            fill: inks.tuplets.paint,
            opacity: inks.tuplets.opacity,
          },
          label,
        ),
      );
    }
  }

  return group(parts);
};

/** A bar that sweeps the line in time, shown only while this line plays. */
const cursorOf = (
  look: Look,
  system: System,
  slots: ReadonlyArray<Slot>,
): ReadonlyArray<SceneElement> => {
  const { props, whole, layout, inks } = look;
  const { size } = look.metrics;
  const play = props.play;
  const first = slots[0]?.placed;
  const last = slots.at(-1)?.placed;

  if (!play || whole === undefined || !first || !last || inks.cursor.opacity <= 0) {
    return [];
  }
  const timeOf = (at: number) => look.origin + at * whole;
  const end = last.start + lengthOf(last.beat);
  const right = system.measures.at(-1)?.right ?? last.x;
  const frames = [
    ...slots.map(({ placed }): readonly [number, Vec, typeof ease.linear] => [
      timeOf(placed.start),
      [placed.x, 0],
      ease.linear,
    ]),
    [timeOf(end), [right - 2, 0], ease.linear] as const,
  ];

  return [
    shape({
      key: "cursor",
      geometry: rect(inks.cursor.width, layout.staff + Math.round(1.4 * size), {
        radius: inks.cursor.width / 2,
      }),
      at: [0.5 - inks.cursor.width / 2, system.top - Math.round(0.7 * size)],
      fill: inks.cursor.paint,
      motion: { offset: track.keyframes<Vec>(frames) },
      opacity: track(0)
        .set(inks.cursor.opacity, span(timeOf(first.start)))
        .set(0, span(timeOf(end))),
    }),
  ];
};
