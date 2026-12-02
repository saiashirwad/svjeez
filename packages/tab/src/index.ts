export { measureTab, tab, tabRows } from "./tab.ts";

export { lengthOf, parse } from "./parse.ts";

export { leadsheet, type LeadSheet } from "./leadsheet.ts";

export { parseNotes, type NotesOptions } from "./notes.ts";

export { format, harmonyAt, select } from "./format.ts";

export {
  byDegree,
  byScaleDegree,
  labels,
  layer,
  when,
  within,
  type Highlight,
} from "./highlight.ts";

export {
  applyTool,
  beatsIn,
  replaceBeats,
  replaceText,
  type Edited,
  type TabTool,
  type ToolInput,
  type ToolOutput,
} from "./edit.ts";

export {
  TOOLS,
  invert,
  nameChords,
  octave,
  playable,
  refinger,
  reverse,
  toPosition,
  transpose,
} from "./tools.ts";

export {
  DEGREES,
  chordOf,
  classOf,
  degreeOf,
  nameOf,
  chordNamed,
  keyNamed,
  pitchOf,
  scaleDegreeOf,
  SCALE_DEGREES,
  soundOf,
  tuningPitches,
  type Chord,
  type Degree,
  type Key,
  type ScaleDegree,
  type Pitch,
} from "./theory.ts";

export {
  distanceOf,
  fingeringNear,
  fingerings,
  voicings,
  type FretOptions,
  type Fretted,
} from "./fretting.ts";

export {
  areasOf,
  beatAt,
  beatNear,
  pointAt,
  rangeOf,
  spanOf,
  tabTimeline,
  timeAt,
} from "./timeline.ts";

export type {
  Area,
  BeatRange,
  CursorPoint,
  Timeline,
  TimelineBeat,
  TimelineLine,
  TimelineMeasure,
} from "./timeline.ts";

export type {
  Beat,
  Duration,
  Measure,
  Note,
  NoteInfo,
  NoteLook,
  MarkStyle,
  Score,
  PartStyle,
  TabColors,
  TabMeasure,
  TabPart,
  TabProps,
  TabRow,
  TabRows,
  PlayMarks,
  TabStyle,
  Tuplet,
} from "./types.ts";
