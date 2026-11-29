import type { Vec } from "svjeez";
import { lengthOf } from "./parse.ts";
import { lookOf } from "./tab.ts";
import type { Note, TabProps } from "./types.ts";

/** One beat: when it plays, in seconds on the cursor's clock, and where it sits, in the tab's scene coordinates. */
export interface TimelineBeat {
  readonly index: number;
  readonly measure: number;
  readonly start: number;
  readonly end: number;
  readonly line: number;
  readonly x: number;
  readonly notes: ReadonlyArray<Note>;
}

export interface TimelineMeasure {
  readonly index: number;
  readonly start: number;
  readonly end: number;
  readonly line: number;
  readonly left: number;
  readonly right: number;
}

/** A line of tab: its staff from the highest string to the lowest, and the time it covers. */
export interface TimelineLine {
  readonly index: number;
  readonly top: number;
  readonly bottom: number;
  readonly left: number;
  readonly right: number;
  readonly start: number;
  readonly end: number;
}

export interface Timeline {
  /** Seconds from the first beat to the end of the last, at the tab's tempo. */
  readonly duration: number;
  readonly bpm: number;
  readonly beats: ReadonlyArray<TimelineBeat>;
  readonly measures: ReadonlyArray<TimelineMeasure>;
  readonly lines: ReadonlyArray<TimelineLine>;
}

/**
 * When and where every beat of a tab plays, laid out exactly as `tab()` draws it. Times start at 0 on the first
 * beat, which is the cursor's clock time when `play.clock` is set. Without `play`, the tempo is 120 bpm.
 */
export const tabTimeline = (props: TabProps): Timeline => {
  const { layout } = lookOf(props);
  const bpm = props.play?.bpm ?? 120;
  const whole = (4 * 60) / bpm;
  const [dx, dy] = props.at ?? [0, 0];
  let index = 0;

  const beats = layout.systems.flatMap((system, line) =>
    system.measures.flatMap((measure) =>
      measure.beats.map((placed): TimelineBeat => ({
        index: index++,
        measure: measure.index,
        start: placed.start * whole,
        end: (placed.start + lengthOf(placed.beat)) * whole,
        line,
        x: dx + placed.x + 0.5,
        notes: placed.beat.notes,
      })),
    ),
  );

  // Beats run in measure order, so each measure's are a run starting where the one before ended.
  let first = 0;
  const measures = layout.systems.flatMap((system, line) =>
    system.measures.map((measure): TimelineMeasure => {
      const own = beats.slice(first, (first += measure.beats.length));

      return {
        index: measure.index,
        start: own[0]?.start ?? 0,
        end: own.at(-1)?.end ?? 0,
        line,
        left: dx + measure.left,
        right: dx + measure.right,
      };
    }),
  );

  let at = 0;
  const lines = layout.systems.map((system, line): TimelineLine => {
    const own = measures.slice(at, (at += system.measures.length));

    return {
      index: line,
      top: dy + system.top,
      bottom: dy + system.top + layout.staff,
      left: dx + layout.left,
      right: own.at(-1)?.right ?? dx + layout.left,
      start: own[0]?.start ?? 0,
      end: own.at(-1)?.end ?? 0,
    };
  });

  return { duration: beats.at(-1)?.end ?? 0, bpm, beats, measures, lines };
};

/** The beat playing at `time`: the last one started by then, or the first. */
export const beatAt = (timeline: Timeline, time: number): TimelineBeat | undefined => {
  const { beats } = timeline;
  let low = 0;
  let high = beats.length - 1;

  while (low < high) {
    const mid = Math.ceil((low + high) / 2);

    if ((beats[mid]?.start ?? 0) <= time) {
      low = mid;
    } else {
      high = mid - 1;
    }
  }

  return beats[low];
};

/** How far `y` is from a line's staff: 0 on it. */
const distance = (line: TimelineLine, y: number) =>
  y < line.top ? line.top - y : y > line.bottom ? y - line.bottom : 0;

/** The line closest to `y`. */
const lineNear = (timeline: Timeline, y: number) =>
  timeline.lines.reduce<TimelineLine | undefined>(
    (best, line) => (best === undefined || distance(line, y) < distance(best, y) ? line : best),
    undefined,
  );

/**
 * The time at a point on the tab: on the nearest line, between the beats either side of it, as the cursor moves.
 * Turns a click or a drag into a seek.
 */
export const timeAt = (timeline: Timeline, [x, y]: Vec): number => {
  const line = lineNear(timeline, y);

  if (!line) {
    return 0;
  }
  const beats = timeline.beats.filter((b) => b.line === line.index);
  const stops = [...beats.map((b) => [b.x, b.start] as const), [line.right, line.end] as const];

  if (x <= (stops[0]?.[0] ?? 0)) {
    return line.start;
  }
  for (let i = 0; i + 1 < stops.length; i++) {
    const [x0, t0] = stops[i] ?? [0, 0];
    const [x1, t1] = stops[i + 1] ?? [0, 0];

    if (x <= x1) {
      return t0 + ((x - x0) / Math.max(1e-9, x1 - x0)) * (t1 - t0);
    }
  }

  return line.end;
};

/** Where the cursor stands at `time`: its line and x, as `tab()` moves it. */
/** Where on the tab the cursor stands. */
export interface CursorPoint {
  readonly line: number;
  readonly x: number;
}

export const pointAt = (timeline: Timeline, time: number): CursorPoint => {
  const beat = beatAt(timeline, time);

  if (!beat) {
    return { line: 0, x: 0 };
  }
  const line = timeline.lines[beat.line];
  const next = timeline.beats[beat.index + 1];
  const [x1, t1] =
    next && next.line === beat.line
      ? [next.x, next.start]
      : [line?.right ?? beat.x, line?.end ?? beat.end];
  const share = Math.min(1, Math.max(0, (time - beat.start) / Math.max(1e-9, t1 - beat.start)));

  return { line: beat.line, x: beat.x + share * (x1 - beat.x) };
};

/** Beats `from` to `to`, both included, counted across the whole tab from 0. */
export interface BeatRange {
  readonly from: number;
  readonly to: number;
}

/** A rectangle on one line of tab, in scene coordinates: the part of a range that lies on that line. */
export interface Area {
  readonly line: number;
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}

/** The beat nearest a point: on the nearest line, the beat whose x is closest. */
export const beatNear = (timeline: Timeline, [x, y]: Vec): TimelineBeat | undefined => {
  const line = lineNear(timeline, y);

  return timeline.beats
    .filter((b) => b.line === line?.index)
    .reduce<TimelineBeat | undefined>(
      (best, beat) =>
        best === undefined || Math.abs(beat.x - x) < Math.abs(best.x - x) ? beat : best,
      undefined,
    );
};

/** The range between two beats, in either order. */
export const rangeOf = (a: number, b: number): BeatRange => ({
  from: Math.min(a, b),
  to: Math.max(a, b),
});

/** When a range plays: from its first beat's start to its last beat's end, in seconds. */
export const spanOf = (
  timeline: Timeline,
  { from, to }: BeatRange,
): readonly [start: number, end: number] => [
  timeline.beats[from]?.start ?? 0,
  timeline.beats[to]?.end ?? timeline.duration,
];

/**
 * Where a range lies on the tab, one area a line. Each beat owns the space halfway to its neighbors in its measure, and
 * the beats at a measure's ends reach its barlines, so areas of touching ranges meet without gaps and never cross into a
 * measure the range doesn't hold. `margin` grows each area above and below the staff, in pixels.
 */
export const areasOf = (timeline: Timeline, range: BeatRange, margin = 0): ReadonlyArray<Area> => {
  const { beats, lines } = timeline;
  // A beat owns the space halfway to its neighbor in the same measure, and up to the barline otherwise, so a range
  // never spills into a measure it doesn't hold.
  const edge = (beat: TimelineBeat, side: -1 | 1) => {
    const neighbor = beats[beat.index + side];
    const measure = timeline.measures.find((m) => m.index === beat.measure);

    if (neighbor && neighbor.measure === beat.measure) {
      return (beat.x + neighbor.x) / 2;
    }

    return side < 0 ? (measure?.left ?? beat.x) + 1 : (measure?.right ?? beat.x);
  };

  return lines.flatMap((line): ReadonlyArray<Area> => {
    const inside = beats.filter(
      (b) => b.line === line.index && b.index >= range.from && b.index <= range.to,
    );
    const first = inside[0];
    const last = inside.at(-1);

    if (!first || !last) {
      return [];
    }

    return [
      {
        line: line.index,
        left: edge(first, -1),
        right: edge(last, 1),
        top: line.top - margin,
        bottom: line.bottom + margin,
      },
    ];
  });
};
