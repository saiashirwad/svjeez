import { UiSchema } from "@effect/ui";
import { Effect, Schema } from "effect";
import { TakeId } from "../../model/passage.ts";
import { Span } from "../../model/piece.ts";
import { Band, DEFAULT_SOUND, SoundSettings, SourceName } from "../../model/sound.ts";
import { PresetId } from "../audio/settings.ts";
import { Phrase } from "../audio/phrase.ts";
import { Vamp } from "../audio/vamp.ts";
import { View } from "../connection/Connection.ts";
import { BeatRange } from "../doc/layers.ts";
import { DEFAULT_LOOK, Look } from "../doc/look.ts";

/** The sidebar's popups, which open beside it; one is open at a time. */
export const Popup = Schema.Literals(["text", "history"]);
export type Popup = typeof Popup.Type;

/** The context menu: open or not, the beats it acts on, and what was typed to filter it. */
export const ContextMenuState = Schema.Struct({
  open: Schema.Boolean,
  target: Schema.NullOr(BeatRange),
  query: Schema.String,
});
export type ContextMenuState = typeof ContextMenuState.Type;

export const LookSlider = Schema.Literals([
  "strings",
  "bars",
  "rhythm",
  "measure",
  "cursor",
  "selection",
]);
export type LookSlider = typeof LookSlider.Type;

export const Swatch = Schema.Literals(["ink", "line", "selection", "accent"]);
export type Swatch = typeof Swatch.Type;

/** One highlighter over a span of the piece, or all of it. Layers stack in order, later ones winning. */
export const Layer = Schema.Struct({
  id: Schema.String,
  span: Schema.Union([Span, Schema.Literal("all")]),
});
export type Layer = typeof Layer.Type;

/** Something the page says in the thread itself, such as that no agent is connected: shown after the message `after`. */
export const Note = Schema.Struct({ id: Schema.String, text: Schema.String, after: Schema.String });
export type Note = typeof Note.Type;

/** "Edit as text": the measures it replaces (all for none), the text as typed, and why it didn't read. */
export const TextDraft = Schema.Struct({
  span: Schema.NullOr(Span),
  text: Schema.String,
  error: Schema.NullOr(Schema.String),
});
export type TextDraft = typeof TextDraft.Type;

/**
 * What the study view looks at beyond its measures: the degrees marked (the chips clicked, and the one hovered), the
 * scale chosen by name, the chord picked among the measure's, the guide tone hovered, the beat playing, and whether
 * the dots and the tab's row under the notes show degrees or fingers.
 */
export const StudyLook = Schema.Struct({
  degrees: Schema.Array(Schema.String),
  hover: Schema.NullOr(Schema.String),
  scale: Schema.NullOr(Schema.String),
  chord: Schema.NullOr(Schema.Int),
  guide: Schema.NullOr(Schema.Literals(["3rd", "7th"])),
  beat: Schema.NullOr(Schema.Int),
  /** What the neck's dots and the tab's row under the notes say: each note's degree, or the finger that plays it. */
  dots: Schema.Literals(["degrees", "fingers"]),
  /** What fills the neck's place: the neck itself, or the measure as a row of hand-shape diagrams. */
  view: Schema.Literals(["neck", "shapes"]),
  /** The hand shape lit by the pointer over its bracket, and the one pinned by a click; each an index among the measures' shapes. */
  shape: Schema.NullOr(Schema.Int),
  pinned: Schema.NullOr(Schema.Int),
  /** The other place for the picked note hovered in the note panel: its string and fret. */
  spot: Schema.NullOr(Schema.Struct({ string: Schema.Int, fret: Schema.Int })),
});
export type StudyLook = typeof StudyLook.Type;

export const PLAIN_STUDY: StudyLook = {
  degrees: [],
  hover: null,
  scale: null,
  chord: null,
  guide: null,
  beat: null,
  dots: "degrees",
  view: "neck",
  shape: null,
  pinned: null,
  spot: null,
};

/** What the score's notes are labelled with: their frets, or a highlight layer over them: the chords' roots, each note's degree, the hand's positions. */
export const NoteLabels = Schema.Literals(["frets", "roots", "degrees", "positions"]);
export type NoteLabels = typeof NoteLabels.Type;

/** The ids of the highlight layers that a note label stands for. */
export const NOTE_LABELS = ["roots", "degrees", "positions"] as const;

/** The sidebar's tabs: what is under the playhead, how to practice it, how the tab is drawn, and the agent. */
export const SideTab = Schema.Literals(["harmony", "practice", "display", "agent"]);
export type SideTab = typeof SideTab.Type;

/**
 * The sidebar beside the score: open or folded to its rail, how wide it is open, the tab it is on, and whether the
 * Harmony tab's chord shapes are open under their heading.
 */
export const Sidebar = Schema.Struct({
  open: Schema.Boolean,
  width: Schema.Finite,
  tab: SideTab,
  // A sidebar kept before the fold existed has no `shapes`: it opens closed.
  shapes: Schema.Boolean.pipe(Schema.withDecodingDefaultKey(Effect.succeed(false))),
});
export type Sidebar = typeof Sidebar.Type;

export const SIDEBAR_WIDTH = { min: 280, max: 520, initial: 340 };

/** Under this many pixels the open sidebar floats over the score as a sheet instead of docking beside it (the stylesheet's media query says the same). */
export const NARROW = 1000;

/** Whether the window is narrower than that. */
export const isNarrow = () => (globalThis.innerWidth ?? Number.POSITIVE_INFINITY) < NARROW;

export const TabPlayerModel = Schema.Struct({
  /** The piece in the address. */
  pieceId: Schema.String,
  /** What the connection shows: the piece with this page's pending edits, the log's tail and the passages. */
  ...View.fields,
  /** The passage: what is selected. Tools, takes, drills, asks and text edits act on it. */
  selected: Schema.NullOr(Span),
  /** What the player loops, kept as a span so it follows edits. */
  loop: Schema.NullOr(Span),
  /** The measures the study view blows up, if it is open. While it is, the player loops them. */
  study: Schema.NullOr(Span),
  /** The loop that was there before the study view opened, given back when it closes. */
  studyLoop: Schema.NullOr(Span),
  /** The note the pointer is over in the score, by its beat across the piece (from 0) and its string. */
  scoreHover: Schema.NullOr(Schema.Struct({ beat: Schema.Int, string: Schema.Int })),
  /** The beat under the cursor across the piece (from 0), playing or not; null before the player has one. */
  cursor: Schema.NullOr(Schema.Int),
  /** The note picked in the study view: its beat across the piece (from 0) and its string. */
  studyNote: Schema.NullOr(Schema.Struct({ beat: Schema.Int, string: Schema.Int })),
  studyLook: StudyLook,
  layers: Schema.Array(Layer),
  /** The take shown and played in place of its span, if any. */
  audition: Schema.NullOr(TakeId),
  look: Look,
  /** The look as JSON text in the config editor; it can be mid-edit and invalid. */
  config: Schema.String,
  configError: Schema.NullOr(Schema.String),
  configOpen: Schema.Boolean,
  /** A custom tuning as typed, applied on Enter. */
  tuningDraft: Schema.String,
  size: Schema.Finite,
  /** The width the tab is drawn at; 0 until the page has measured it. */
  width: Schema.Finite,
  fonts: Schema.Boolean,
  /** Whether a drawing is on the page yet. Until then and the fonts, the page is hidden, so nothing shifts. */
  drawn: Schema.Boolean,
  /** The playback speed against the piece's tempo. */
  rate: Schema.Finite,
  /** What the page plays and how it is mixed; kept between visits. */
  sound: SoundSettings,
  /** The chord the band is looping for the player to practice over, if any. Page state only: never stored or sent. */
  vamp: Schema.NullOr(Vamp),
  popup: Schema.NullOr(Popup),
  side: Sidebar,
  /** The sidebar has been read from storage, so it may be kept from now on. */
  restored: Schema.Boolean,
  menu: ContextMenuState,
  /** Whether the Cmd-K input is open, and what is typed in it. */
  asking: Schema.Boolean,
  askText: Schema.String,
  notes: Schema.Array(Note),
  text: TextDraft,
});
export type TabPlayerModel = typeof TabPlayerModel.Type;

const Key = { key: Schema.String };

export const TabPlayerMessage = UiSchema.TaggedEnum({
  CompletedLoadFonts: {},
  /** The connection has a new view of the piece. */
  Synced: { view: View },
  /** The connection has something to tell the person. */
  Noticed: { text: Schema.String },
  ResizedFrame: { width: Schema.Finite },
  DrewTab: {},
  DraggedSelection: { range: BeatRange },
  ClickedTab: {},
  /** A chord to vamp on: the one in effect at beat `beat` (from 0) of the tab, which stops when it is the one vamped. */
  ClickedChord: { beat: Schema.Finite },
  /**
   * The `mark`th chord (from 0) written in measure `measure` (from 0), picked on the song map or the chart: vamped
   * on as if clicked in the tab.
   */
  ClickedMapChord: { measure: Schema.Finite, mark: Schema.Finite },
  /** Measures `from` to `to` (from 0, either order), picked in the chord chart: selected. */
  DraggedChartMeasures: { from: Schema.Finite, to: Schema.Finite },
  ClickedStopVamp: {},
  /** The player started playing. */
  StartedPlayer: {},
  ContextClickedTab: { range: Schema.NullOr(BeatRange) },
  ChangedTempo: { rate: Schema.Finite },
  RestoredSound: { sound: Schema.NullOr(SoundSettings) },
  /** The speed slider: the playback speed against the piece's tempo. */
  MovedRateSlider: { rate: Schema.Finite },
  /** What the notes of the score say: fret numbers, or a highlight over them. */
  ChoseNoteLabels: { labels: NoteLabels },
  /** A drill was resumed: its mix is now the page's. */
  AppliedDrill: { sound: SoundSettings },
  ClickedSoundPreset: { preset: PresetId },
  ToggledSoundSource: { source: SourceName },
  MovedSoundVolume: { source: SourceName, volume: Schema.Finite },
  ToggledSoundMute: {},
  ChangedBand: { band: Band },
  PressedKey: {
    key: Schema.String,
    shift: Schema.Boolean,
    ctrl: Schema.Boolean,
    meta: Schema.Boolean,
    alt: Schema.Boolean,
  },
  ReleasedSpace: {},
  ClickedLoopSelection: {},
  ClickedPlaySelection: {},
  ClickedCopySelection: {},
  ClickedClearSelection: {},
  /** The footer's loop button: off when on, else the passage or the measure `measure` (from 0). */
  ToggledLoop: { measure: Schema.NullOr(Schema.Int) },
  ClearedLoop: {},
  /** The measure `measure` (from 0) was asked for in the study view: from its icon on the tab, or a double click. */
  ClickedStudyMeasure: { measure: Schema.Int },
  /** The address names measures `from` to `to` (from 0): the study view they were left on. */
  ReadStudyAddress: { from: Schema.Int, to: Schema.Int },
  /** The study view moves to the measures `by` after it, or before for less than 0. */
  SteppedStudy: { by: Schema.Int },
  ClosedStudy: {},
  /** The note on string `string` of beat `beat` (from 0, across the piece) was picked in the study view; again, let go. */
  ClickedStudyNote: { beat: Schema.Int, string: Schema.Int },
  /** The pointer is over a note of the score, or has left them: the Harmony tab explains it. */
  HoveredScoreNote: {
    note: Schema.NullOr(Schema.Struct({ beat: Schema.Int, string: Schema.Int })),
  },
  /** A note of the score was clicked: the Harmony tab keeps it. */
  ClickedScoreNote: { beat: Schema.Int, string: Schema.Int },
  /** The pointer is over the degree chip `degree`, or has left it. */
  HoveredStudyDegree: { degree: Schema.NullOr(Schema.String) },
  /** The degree chip `degree` was clicked: its notes stay marked; again, they don't. */
  ClickedStudyDegree: { degree: Schema.String },
  ClickedStudyScale: { name: Schema.String },
  /** The `index`th chord (from 0) of the study view's measures was picked. */
  ClickedStudyChord: { index: Schema.Int },
  /** The other place for the picked note at this string and fret was hovered in the note panel; null for none. */
  HoveredStudySpot: {
    spot: Schema.NullOr(Schema.Struct({ string: Schema.Int, fret: Schema.Int })),
  },
  HoveredStudyGuide: { tone: Schema.NullOr(Schema.Literals(["3rd", "7th"])) },
  /** The pointer is over the bracket of the study view's hand shape `shape`, or has left it. */
  HoveredStudyShape: { shape: Schema.NullOr(Schema.Int) },
  /** The bracket of hand shape `shape` was clicked: it stays lit; again, it doesn't. */
  ClickedStudyShape: { shape: Schema.Int },
  /** The study view shows the neck or the shapes diagrams. */
  ChangedStudyView: { view: Schema.Literals(["neck", "shapes"]) },
  /** The study view's dots and tab row show degrees or fingers. */
  ChangedStudyDots: { dots: Schema.Literals(["degrees", "fingers"]) },
  /** The study view's Listen buttons: this phrase is played once. */
  ClickedStudyListen: { phrase: Phrase },
  /**
   * The beat playing across the piece (from 0) while the study view or the Harmony tab is on view, null when stopped;
   * and the beat the cursor is on, playing or not.
   */
  MovedStudyBeat: { beat: Schema.NullOr(Schema.Int), cursor: Schema.NullOr(Schema.Int) },
  /** Auditions a take; null for the passage's first. */
  ClickedTake: { take: Schema.NullOr(TakeId) },
  ClickedTakeLink: { take: TakeId },
  ClickedKeepTake: {},
  ClickedDiscardTake: { take: TakeId },
  ClickedStopAudition: {},
  RequestedOpenHistory: {},
  RequestedCloseHistory: {},
  ClickedLogEntry: { seq: Schema.Int },
  ClickedAsk: {},
  UpdatedAskText: { text: Schema.String },
  PressedAskKey: Key,
  BlurredAskField: {},
  /** A tab of the sidebar was clicked, on its header or the rail: the sidebar opens on it. */
  ClickedSideTab: { tab: SideTab },
  ClickedCollapseSide: {},
  /** The Harmony tab's chord shapes fold away, or come back. */
  ToggledSideShapes: {},
  /** The sidebar was kept from the last visit; null when there was none. */
  RestoredSidebar: { side: Schema.NullOr(Sidebar) },
  /** The sidebar's edge was dragged, or moved with the arrow keys, to make it `width` wide. */
  DraggedSideEdge: { width: Schema.Finite },
  ClickedCopyConnect: {},
  AdjustedSize: { value: Schema.Finite },
  ClickedTuningPreset: { notes: Schema.String },
  UpdatedCustomTuning: { text: Schema.String },
  PressedCustomTuningKey: Key,
  MovedLookSlider: { slider: LookSlider, value: Schema.Finite },
  PickedSwatchColor: { swatch: Swatch, color: Schema.String },
  ClickedResetSwatch: { swatch: Swatch },
  ClickedAddLayer: { id: Schema.String },
  ClickedRemoveLayer: { index: Schema.Finite },
  ClickedConfigFold: {},
  UpdatedConfig: { text: Schema.String },
  RequestedOpenTextPopover: {},
  RequestedCloseTextPopover: {},
  UpdatedText: { text: Schema.String },
  ClickedApplyText: {},
  RequestedOpenContextMenu: {},
  RequestedCloseContextMenu: {},
  PickedContextMenuItem: { value: Schema.String },
  RequestedContextMenuQuery: { query: Schema.String },
  SucceededCopyText: {},
  FailedCopyText: {},
});
export type TabPlayerMessage = typeof TabPlayerMessage.Type;

export const initialModel = (pieceId: string): TabPlayerModel => ({
  pieceId,
  piece: null,
  seq: 0,
  log: [],
  takes: [],
  drills: [],
  messages: [],
  agents: [],
  online: false,
  waiting: 0,
  selected: null,
  loop: null,
  study: null,
  studyLoop: null,
  scoreHover: null,
  cursor: null,
  studyNote: null,
  studyLook: PLAIN_STUDY,
  // Roots are marked from the start, so each chord's root shows wherever the line plays it.
  layers: [{ id: "roots", span: "all" }],
  audition: null,
  look: DEFAULT_LOOK,
  config: JSON.stringify(DEFAULT_LOOK, null, 2),
  configError: null,
  configOpen: false,
  tuningDraft: "",
  size: 17,
  width: 0,
  fonts: false,
  drawn: false,
  rate: 1,
  sound: DEFAULT_SOUND,
  vamp: null,
  popup: null,
  side: { open: true, width: SIDEBAR_WIDTH.initial, tab: "harmony", shapes: false },
  restored: false,
  menu: { open: false, target: null, query: "" },
  asking: false,
  askText: "",
  notes: [],
  text: { span: null, text: "", error: null },
});
