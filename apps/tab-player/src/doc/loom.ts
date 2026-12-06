import {
  chordNamed,
  chordOf,
  classOf,
  degreeOf,
  keyNamed,
  layer,
  nameOf,
  parse,
  scaleDegreeOf,
  soundOf,
  tuningPitches,
  within,
} from "@svjeez/tab";
import type {
  Beat,
  Chord,
  Degree,
  Highlight,
  Key,
  MarkStyle,
  Note,
  NoteInfo,
  NoteLook,
  Pitch,
  ScaleDegree,
  Timeline,
  TimelineBeat,
  TimelineMeasure,
} from "@svjeez/tab";
import type { Result } from "effect";
import type { Paint } from "svjeez";
import type { SceneError } from "svjeez/render";
import { fromTab } from "./errors.ts";
import type { HighlightLayer } from "./layers.ts";
import { BASE_BPM } from "./score.ts";
import type { Highlighter } from "../registry.ts";

export type HarmonicRole = "root" | "third" | "ext" | "neut";
export type InkMode = "harmonic" | "scale" | "clean";
export type SurfacePalette = "archival" | "obsidian" | "slate";

/** Resolved tint from a user/agent highlight layer (`doc.layers`): semantic role or custom CSS color. */
export type LayerTint =
  | { readonly kind: "role"; readonly role: HarmonicRole }
  | { readonly kind: "hex"; readonly color: string; readonly key: string };

export interface LoomNote {
  readonly note: Note;
  readonly pitch: Pitch | undefined;
  readonly name: string | undefined;
  readonly chordDegree: Degree | undefined;
  readonly chordRole: HarmonicRole;
  readonly scaleDegree: ScaleDegree | undefined;
  readonly scaleRole: HarmonicRole;
  readonly layerTint: LayerTint | undefined;
  readonly layerLabel: string | undefined;
  readonly layerOpacity: number | undefined;
}

export interface LoomBeat {
  readonly index: number;
  readonly measure: number;
  readonly start: number;
  readonly end: number;
  readonly startQ: number;
  readonly endQ: number;
  readonly durQ: number;
  readonly chord: Chord | undefined;
  /** Non-empty when this beat begins a new chord name to float above the staff. */
  readonly chordChange: string | undefined;
  readonly key: Key | undefined;
  readonly notes: ReadonlyArray<LoomNote>;
}

export interface LoomMeasure {
  readonly index: number;
  readonly start: number;
  readonly end: number;
  readonly startQ: number;
  readonly endQ: number;
  readonly firstBeat: number;
  readonly lastBeat: number;
  readonly beatsQ: number;
}

export interface LoomChapter {
  readonly name: string;
  /** 1-based measure number where this chapter opens. */
  readonly measure: number;
  readonly start: number;
  readonly end: number;
  readonly startQ: number;
  readonly endQ: number;
}

export interface LoomScore {
  readonly timeline: Timeline;
  readonly beats: ReadonlyArray<LoomBeat>;
  readonly measures: ReadonlyArray<LoomMeasure>;
  readonly chapters: ReadonlyArray<LoomChapter>;
  /** Pre-aggregated register/energy silhouette (0..1) across the full song for the Chapter Rail. */
  readonly silhouette: ReadonlyArray<number>;
  /** Custom hex colors used by active `doc.layers` highlighters, for SVG `<defs>` gradients. */
  readonly customColors: ReadonlyArray<readonly [key: string, color: string]>;
  readonly tuning: ReadonlyArray<string>;
  readonly open: ReadonlyArray<Pitch>;
  readonly totalQ: number;
  readonly duration: number;
  readonly defaultKey: Key | undefined;
}

const MAJOR_INTERVALS = new Set([0, 2, 4, 5, 7, 9, 11]);
const MINOR_INTERVALS = new Set([0, 2, 3, 5, 7, 8, 10]);

interface ChordRoleInfo {
  readonly degree: Degree | undefined;
  readonly role: HarmonicRole;
}

interface ScaleRoleInfo {
  readonly degree: ScaleDegree | undefined;
  readonly role: HarmonicRole;
}

const chordRoleOf = (pitch: Pitch | undefined, chord: Chord | undefined): ChordRoleInfo => {
  if (pitch === undefined || chord === undefined) {
    return { degree: undefined, role: "neut" };
  }
  const pc = classOf(pitch);

  if (!chord.tones.includes(pc)) {
    return { degree: undefined, role: "neut" };
  }
  const degree = degreeOf(pitch, chord.root);

  if (degree === "R") {
    return { degree, role: "root" };
  }
  if (degree === "3" || degree === "b3") {
    return { degree, role: "third" };
  }
  if (degree === "5") {
    return { degree, role: "neut" };
  }

  return { degree, role: "ext" };
};

const scaleRoleOf = (pitch: Pitch | undefined, key: Key | undefined): ScaleRoleInfo => {
  if (pitch === undefined || key === undefined) {
    return { degree: undefined, role: "neut" };
  }
  const semi = classOf(pitch - key.tonic);
  const diatonic = key.minor ? MINOR_INTERVALS : MAJOR_INTERVALS;

  if (!diatonic.has(semi)) {
    return { degree: undefined, role: "neut" };
  }
  const degree = scaleDegreeOf(pitch, key);

  if (degree === "1") {
    return { degree, role: "root" };
  }
  if (degree === "b3" || degree === "3") {
    return { degree, role: "third" };
  }
  if (degree === "4" || degree === "b7" || degree === "7") {
    return { degree, role: "ext" };
  }

  return { degree, role: "neut" };
};

const isMarkStyle = (mark: Paint | MarkStyle | undefined): mark is MarkStyle =>
  typeof mark === "object" && mark !== null && !("kind" in mark);

const paintToTint = (
  paint: Paint | undefined,
  customMap: Map<string, string>,
): LayerTint | undefined => {
  if (paint === undefined) {
    return undefined;
  }
  if (typeof paint === "string") {
    const key = `c${paint.replaceAll(/[^a-zA-Z0-9]/g, "")}`;
    customMap.set(key, paint);

    return { kind: "hex", color: paint, key };
  }
  if (paint.kind === "token") {
    if (paint.name === "orange" || paint.name === "red") {
      return { kind: "role", role: "root" };
    }
    if (paint.name === "blue" || paint.name === "cyan" || paint.name === "green") {
      return { kind: "role", role: "third" };
    }
    if (paint.name === "magenta" || paint.name === "yellow") {
      return { kind: "role", role: "ext" };
    }
    const key = `t${paint.name}`;
    customMap.set(key, `light-dark(${paint.light}, ${paint.dark})`);

    return { kind: "hex", color: `light-dark(${paint.light}, ${paint.dark})`, key };
  }

  return undefined;
};

const beatLengthWhole = ({ duration, dots, tuplet }: Beat): number => {
  const dotted = 2 - 0.5 ** dots;

  return (dotted / duration) * (tuplet ? tuplet.in / tuplet.count : 1);
};

/**
 * Extracts chapter headings from `# Heading` comments in raw tab text, mapped onto the 0-based measure indices
 * that follow them. Falls back to clean numbered spans when a score has no `#` section comments.
 */
export const extractChapters = (
  source: string,
  measures: ReadonlyArray<LoomMeasure>,
): ReadonlyArray<LoomChapter> => {
  if (measures.length === 0) {
    return [];
  }
  const headings = new Map<number, string>();
  let measureIndex = 0;
  let hasBeatInMeasure = false;

  for (const rawLine of source.split(/\r?\n/)) {
    const trimmed = rawLine.trim();

    if (trimmed === "") {
      continue;
    }
    if (trimmed.startsWith("#")) {
      const title = trimmed.slice(1).trim();

      if (title !== "" && !headings.has(measureIndex)) {
        headings.set(measureIndex, title.toUpperCase());
      }
      continue;
    }
    // Strip inline trailing comment (only after whitespace so C#m isn't cut)
    const stripped = rawLine.replaceAll(/(^|\s)#.*$/gm, "$1");
    const tokens = stripped
      .replaceAll(/(\d+)\{/g, " $1{ ")
      .replaceAll(/[}|]/g, " $& ")
      .split(/\s+/)
      .filter((token) => token !== "");

    for (const token of tokens) {
      if (token === "|") {
        if (hasBeatInMeasure) {
          measureIndex += 1;
          hasBeatInMeasure = false;
        }
      } else if (
        !/^([whqest])(\.*)$/.test(token) &&
        !/^(\d+)\{$/.test(token) &&
        token !== "}" &&
        !token.startsWith("@")
      ) {
        hasBeatInMeasure = true;
      }
    }
  }

  const starts = [...headings.entries()]
    .filter(([idx]) => idx < measures.length)
    .sort((a, b) => a[0] - b[0]);

  if (starts.length === 0) {
    const step = measures.length <= 8 ? measures.length : measures.length <= 24 ? 4 : 8;
    const chapters: Array<LoomChapter> = [];

    for (let i = 0; i < measures.length; i += step) {
      const first = measures[i];
      const last = measures[Math.min(measures.length - 1, i + step - 1)];

      if (first && last) {
        chapters.push({
          name: i === 0 ? "OPENING" : `PART ${chapters.length + 1}`,
          measure: first.index + 1,
          start: first.start,
          end: last.end,
          startQ: first.startQ,
          endQ: last.endQ,
        });
      }
    }

    return chapters;
  }

  return starts.flatMap(([mIdx, name], i): ReadonlyArray<LoomChapter> => {
    const first = measures[mIdx];
    const nextStart = starts[i + 1]?.[0] ?? measures.length;
    const last = measures[Math.min(measures.length - 1, Math.max(mIdx, nextStart - 1))];

    if (!first || !last) {
      return [];
    }

    return [
      {
        name,
        measure: first.index + 1,
        start: first.start,
        end: last.end,
        startQ: first.startQ,
        endQ: last.endQ,
      },
    ];
  });
};

const SILHOUETTE_BINS = 180;

const buildSilhouette = (
  beats: ReadonlyArray<LoomBeat>,
  duration: number,
): ReadonlyArray<number> => {
  const bins = new Float32Array(SILHOUETTE_BINS);

  if (duration <= 0 || beats.length === 0) {
    return Array.from(bins);
  }
  for (const beat of beats) {
    if (beat.notes.length === 0) {
      continue;
    }
    const idx = Math.min(
      SILHOUETTE_BINS - 1,
      Math.max(0, Math.floor((beat.start / duration) * SILHOUETTE_BINS)),
    );
    let fretSum = 0;
    let fretCount = 0;

    for (const n of beat.notes) {
      if (n.note.fret !== "x") {
        fretSum += n.note.fret;
        fretCount += 1;
      }
    }
    const avgFret = fretCount > 0 ? fretSum / fretCount : 0;
    const energy = Math.min(1, (3 + Math.min(11, avgFret * 0.7 + beat.notes.length * 1.4)) / 14);

    if (energy > (bins[idx] ?? 0)) {
      bins[idx] = energy;
    }
  }

  return Array.from(bins);
};

export interface BuildLoomInput {
  readonly score: string;
  readonly tuning: ReadonlyArray<string>;
  readonly layers: ReadonlyArray<HighlightLayer>;
  readonly highlighters: ReadonlyArray<Highlighter>;
}

/**
 * Compiles tab text into a virtualizable `LoomScore` with harmonic roles, scale degrees, stacked highlight layers,
 * section chapters, pre-aggregated silhouette, and an exact `Timeline` matching `@svjeez/tab`.
 */
export const buildLoomScore = (input: BuildLoomInput): Result.Result<LoomScore, SceneError> =>
  fromTab((): LoomScore => {
    const parsed = parse(input.score);
    const open = tuningPitches(input.tuning);
    const wholeSec = (4 * 60) / BASE_BPM;
    const notesHighlight: Highlight | undefined =
      input.layers.length === 0
        ? undefined
        : layer(
            ...input.layers.map(({ id, range }) => {
              const found = input.highlighters.find((h) => h.id === id)?.notes;

              return found && (range === "all" ? found : within(range, found));
            }),
          );

    const customColors = new Map<string, string>();
    const loomBeats: Array<LoomBeat> = [];
    const timelineBeats: Array<TimelineBeat> = [];
    const loomMeasures: Array<LoomMeasure> = [];
    const timelineMeasures: Array<TimelineMeasure> = [];

    let beatIndex = 0;
    let cursorWhole = 0;
    let activeChord: Chord | undefined;
    let activeKey: Key | undefined;
    let defaultKey: Key | undefined;
    let lastShownChord = "";

    for (let mIdx = 0; mIdx < parsed.measures.length; mIdx += 1) {
      const measure = parsed.measures[mIdx];

      if (!measure) {
        continue;
      }
      const measureStartWhole = cursorWhole;
      const firstBeat = beatIndex;

      for (const beat of measure.beats) {
        if (beat.chord !== undefined) {
          activeChord = beat.chord === "-" ? undefined : chordNamed(beat.chord);
        }
        if (beat.key !== undefined) {
          activeKey = keyNamed(beat.key);
          defaultKey ??= activeKey;
        }
        const pitches = beat.notes.flatMap((n) => {
          const p = soundOf(open, n.string, n.fret);

          return p === undefined ? [] : [p];
        });
        const spelled = chordOf(pitches);
        const chord = activeChord ?? spelled;
        const chordSymbol = chord?.name ?? "";
        const chordChange =
          chordSymbol !== "" && chordSymbol !== lastShownChord ? chordSymbol : undefined;

        if (chordSymbol !== "") {
          lastShownChord = chordSymbol;
        } else if (beat.chord === "-") {
          lastShownChord = "";
        }

        const lenWhole = beatLengthWhole(beat);
        const start = cursorWhole * wholeSec;
        const end = (cursorWhole + lenWhole) * wholeSec;
        const startQ = cursorWhole * 4;
        const durQ = lenWhole * 4;
        const endQ = startQ + durQ;
        const idx = beatIndex++;

        const loomNotes = beat.notes.map((note): LoomNote => {
          const pitch = soundOf(open, note.string, note.fret);
          const name = pitch === undefined ? undefined : nameOf(pitch, { octave: false });
          const chordInfo = chordRoleOf(pitch, chord);
          const scaleInfo = scaleRoleOf(pitch, activeKey);

          let layerLook: NoteLook | undefined;

          if (notesHighlight) {
            const info: NoteInfo = {
              note,
              beat,
              index: idx,
              measure: mIdx,
              pitch,
              name,
              chord,
              spelled,
              degree: pitch === undefined || !chord ? undefined : degreeOf(pitch, chord.root),
              key: activeKey,
              scaleDegree:
                pitch === undefined || !activeKey ? undefined : scaleDegreeOf(pitch, activeKey),
              tuning: open,
            };
            layerLook = notesHighlight(info);
          }

          const markPaint = isMarkStyle(layerLook?.mark)
            ? (layerLook.mark.fill ?? layerLook.mark.edge)
            : layerLook?.mark;
          const layerTint = paintToTint(markPaint ?? layerLook?.color, customColors);

          return {
            note,
            pitch,
            name,
            chordDegree: chordInfo.degree,
            chordRole: chordInfo.role,
            scaleDegree: scaleInfo.degree,
            scaleRole: scaleInfo.role,
            layerTint,
            layerLabel: layerLook?.label,
            layerOpacity: layerLook?.opacity,
          };
        });

        loomBeats.push({
          index: idx,
          measure: mIdx,
          start,
          end,
          startQ,
          endQ,
          durQ,
          chord,
          chordChange,
          key: activeKey,
          notes: loomNotes,
        });

        timelineBeats.push({
          index: idx,
          measure: mIdx,
          start,
          end,
          line: 0,
          x: startQ * 76,
          notes: beat.notes,
        });

        cursorWhole += lenWhole;
      }

      const measureEndWhole = cursorWhole;
      const lastBeat = Math.max(firstBeat, beatIndex - 1);
      const mStart = measureStartWhole * wholeSec;
      const mEnd = measureEndWhole * wholeSec;
      const mStartQ = measureStartWhole * 4;
      const mEndQ = measureEndWhole * 4;

      loomMeasures.push({
        index: mIdx,
        start: mStart,
        end: mEnd,
        startQ: mStartQ,
        endQ: mEndQ,
        firstBeat,
        lastBeat,
        beatsQ: Math.max(1, mEndQ - mStartQ),
      });

      timelineMeasures.push({
        index: mIdx,
        start: mStart,
        end: mEnd,
        line: 0,
        left: mStartQ * 76,
        right: mEndQ * 76,
      });
    }

    const totalQ = cursorWhole * 4;
    const duration = cursorWhole * wholeSec;
    const timeline: Timeline = {
      duration,
      bpm: BASE_BPM,
      beats: timelineBeats,
      measures: timelineMeasures,
      lines: [
        {
          index: 0,
          top: 88,
          bottom: 298,
          left: 0,
          right: totalQ * 76,
          start: 0,
          end: duration,
        },
      ],
    };

    const chapters = extractChapters(input.score, loomMeasures);
    const silhouette = buildSilhouette(loomBeats, duration);

    return {
      timeline,
      beats: loomBeats,
      measures: loomMeasures,
      chapters,
      silhouette,
      customColors: [...customColors.entries()],
      tuning: input.tuning,
      open,
      totalQ,
      duration,
      defaultKey,
    };
  });

/** Binary-search visible beat range `[start, end)` whose spans intersect `[minQ, maxQ]`. O(log N). */
export const visibleBeatSlice = (
  beats: ReadonlyArray<LoomBeat>,
  minQ: number,
  maxQ: number,
): readonly [start: number, end: number] => {
  const n = beats.length;

  if (n === 0) {
    return [0, 0];
  }
  let lo = 0;
  let hi = n;

  while (lo < hi) {
    const mid = (lo + hi) >>> 1;

    if ((beats[mid]?.endQ ?? 0) < minQ) {
      lo = mid + 1;
    } else {
      hi = mid;
    }
  }
  const start = lo;
  let end = start;

  while (end < n && (beats[end]?.startQ ?? 0) <= maxQ) {
    end += 1;
  }

  return [start, end];
};

/** Binary-search visible measure range `[start, end)` whose spans intersect `[minQ, maxQ]`. O(log N). */
export const visibleMeasureSlice = (
  measures: ReadonlyArray<LoomMeasure>,
  minQ: number,
  maxQ: number,
): readonly [start: number, end: number] => {
  const n = measures.length;

  if (n === 0) {
    return [0, 0];
  }
  let lo = 0;
  let hi = n;

  while (lo < hi) {
    const mid = (lo + hi) >>> 1;

    if ((measures[mid]?.endQ ?? 0) < minQ) {
      lo = mid + 1;
    } else {
      hi = mid;
    }
  }
  const start = lo;
  let end = start;

  while (end < n && (measures[end]?.startQ ?? 0) <= maxQ) {
    end += 1;
  }

  return [start, end];
};

/** Beat containing or immediately preceding quarter position `q`. O(log N). */
export const beatAtQuarter = (beats: ReadonlyArray<LoomBeat>, q: number): LoomBeat | undefined => {
  if (beats.length === 0) {
    return undefined;
  }
  let lo = 0;
  let hi = beats.length - 1;

  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);

    if ((beats[mid]?.startQ ?? 0) <= q) {
      lo = mid;
    } else {
      hi = mid - 1;
    }
  }

  return beats[lo];
};

/** Measure containing quarter position `q`. O(log N). */
export const measureAtQuarter = (
  measures: ReadonlyArray<LoomMeasure>,
  q: number,
): LoomMeasure | undefined => {
  if (measures.length === 0) {
    return undefined;
  }
  let lo = 0;
  let hi = measures.length - 1;

  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);

    if ((measures[mid]?.startQ ?? 0) <= q) {
      lo = mid;
    } else {
      hi = mid - 1;
    }
  }

  return measures[lo];
};
