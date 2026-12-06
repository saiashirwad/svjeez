import { UiSchema } from "@effect/ui";
import { parse } from "@svjeez/tab";
import { Schema } from "effect";
import { AgentCommand, AskUpdate } from "../agent/protocol.ts";
import type { Edit } from "../doc/edits.ts";
import { BeatRange, HighlightLayer, shiftLayers } from "../doc/layers.ts";
import { DEFAULT_LOOK, Look } from "../doc/look.ts";
import { LONG_SONG, SONG, TUNINGS } from "../doc/score.ts";

/** What undo and redo move between: the score, what is selected, and the highlight layers. */
export const Doc = Schema.Struct({
  score: Schema.String,
  selected: Schema.NullOr(BeatRange),
  layers: Schema.Array(HighlightLayer),
});
export type Doc = typeof Doc.Type;

/**
 * Undo and redo stacks. `typing` is true while keystrokes in the score editor merge into one step; it ends when
 * the typing pauses or anything else changes the document.
 */
export const History = Schema.Struct({
  past: Schema.Array(Doc),
  future: Schema.Array(Doc),
  typing: Schema.Boolean,
  keystrokes: Schema.Finite,
});
export type History = typeof History.Type;

/** An ask sent to an agent, as the page last heard of it. */
export const Ask = Schema.Struct({
  id: Schema.String,
  status: Schema.Literals(["sending", "waiting", "working"]),
});
export type Ask = typeof Ask.Type;

/** The instrument's popups; one is open at a time. */
export const Popup = Schema.Literals(["look", "score", "tuning", "tools", "highlight"]);
export type Popup = typeof Popup.Type;

export const InkModeSchema = Schema.Literals(["harmonic", "scale", "clean"]);
export const SurfacePaletteSchema = Schema.Literals(["archival", "obsidian", "slate"]);
export const PresetScoreSchema = Schema.Literals(["short", "long"]);

/** The context menu: open or not, the beats it acts on, the submenu showing, and what was typed to filter it. */
export const ContextMenuState = Schema.Struct({
  open: Schema.Boolean,
  target: Schema.NullOr(BeatRange),
  submenu: Schema.NullOr(Schema.String),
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

export const TabPlayerModel = Schema.Struct({
  doc: Doc,
  history: History,
  look: Look,
  /** The look as JSON text in the config editor; it can be mid-edit and invalid. */
  config: Schema.String,
  configError: Schema.NullOr(Schema.String),
  configOpen: Schema.Boolean,
  tuning: Schema.String,
  size: Schema.Finite,
  /** The dimensions of the instrument canvas; 0 until measured. */
  width: Schema.Finite,
  height: Schema.Finite,
  fonts: Schema.Boolean,
  drawn: Schema.Boolean,
  rate: Schema.Finite,
  inkMode: InkModeSchema,
  palette: SurfacePaletteSchema,
  paletteLocked: Schema.Boolean,
  muted: Schema.Boolean,
  popup: Schema.NullOr(Popup),
  menu: ContextMenuState,
  ask: Schema.NullOr(Ask),
  asking: Schema.Boolean,
  askText: Schema.String,
});
export type TabPlayerModel = typeof TabPlayerModel.Type;

const Key = { key: Schema.String };

export const TabPlayerMessage = UiSchema.TaggedEnum({
  CompletedLoadFonts: {},
  ResizedFrame: { width: Schema.Finite, height: Schema.Finite },
  DrewTab: {},
  DraggedSelection: { range: BeatRange },
  ContextClickedTab: { range: Schema.NullOr(BeatRange) },
  ChangedTempo: { rate: Schema.Finite },
  SelectedInkMode: { mode: InkModeSchema },
  CycledInkMode: {},
  SelectedPalette: { palette: SurfacePaletteSchema },
  SystemThemeChanged: { dark: Schema.Boolean },
  ToggledMute: {},
  LoadedPresetScore: { preset: PresetScoreSchema },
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
  ClickedAskAgent: {},
  UpdatedAskText: { text: Schema.String },
  PressedAskKey: Key,
  BlurredAskField: {},
  RequestedOpenToolsMenu: {},
  RequestedCloseToolsMenu: {},
  PickedToolsMenuItem: { value: Schema.String },
  RequestedOpenHighlightMenu: {},
  RequestedCloseHighlightMenu: {},
  PickedHighlightMenuItem: { value: Schema.String },
  AdjustedSizeChip: { value: Schema.Finite },
  RequestedOpenTuningPopover: {},
  RequestedCloseTuningPopover: {},
  ClickedTuningPreset: { notes: Schema.String },
  UpdatedCustomTuning: { text: Schema.String },
  PressedCustomTuningKey: Key,
  RequestedOpenLookPopover: {},
  RequestedCloseLookPopover: {},
  MovedLookSlider: { slider: LookSlider, value: Schema.Finite },
  PickedSwatchColor: { swatch: Swatch, color: Schema.String },
  ClickedResetSwatch: { swatch: Swatch },
  ClickedAddLayer: { id: Schema.String },
  ClickedRemoveLayer: { index: Schema.Finite },
  ClickedConfigFold: {},
  UpdatedConfig: { text: Schema.String },
  RequestedOpenScorePopover: {},
  RequestedCloseScorePopover: {},
  UpdatedScore: { text: Schema.String },
  PausedTyping: {},
  RequestedOpenContextMenu: {},
  RequestedCloseContextMenu: {},
  PickedContextMenuItem: { value: Schema.String },
  RequestedOpenContextSubmenu: { id: Schema.String },
  RequestedCloseContextSubmenu: { id: Schema.String },
  RequestedContextMenuQuery: { query: Schema.String },
  ConnectedBridge: {},
  ReceivedAgentCommand: { id: Schema.String, command: AgentCommand },
  ReceivedAskStatus: AskUpdate.fields,
  SettledPage: {},
  SucceededSendAsk: { id: Schema.String },
  FailedSendAsk: {},
  SucceededCopyText: {},
  FailedCopyText: {},
});
export type TabPlayerMessage = typeof TabPlayerMessage.Type;

interface InitialEnv {
  readonly palette: typeof SurfacePaletteSchema.Type;
  readonly paletteLocked: boolean;
  readonly inkMode: typeof InkModeSchema.Type;
  readonly score: string;
}

const initialEnvironment = (): InitialEnv => {
  if (typeof window === "undefined") {
    return { palette: "archival", paletteLocked: false, inkMode: "harmonic", score: LONG_SONG };
  }
  const params = new URLSearchParams(window.location.search);
  const p = params.get("p");
  const m = params.get("m");
  const songParam = params.get("song");
  const prefersDark =
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-color-scheme: dark)").matches;

  const palette: typeof SurfacePaletteSchema.Type =
    p === "archival" || p === "obsidian" || p === "slate"
      ? p
      : prefersDark
        ? "obsidian"
        : "archival";
  const paletteLocked = p === "archival" || p === "obsidian" || p === "slate";
  const inkMode: typeof InkModeSchema.Type =
    m === "harmonic" || m === "scale" || m === "clean" ? m : "harmonic";
  const score = songParam === "short" ? SONG : LONG_SONG;

  return { palette, paletteLocked, inkMode, score };
};

export const initialModel = (): TabPlayerModel => {
  const env = initialEnvironment();

  return {
    doc: { score: env.score, selected: null, layers: [] },
    history: { past: [], future: [], typing: false, keystrokes: 0 },
    look: DEFAULT_LOOK,
    config: JSON.stringify(DEFAULT_LOOK, null, 2),
    configError: null,
    configOpen: false,
    tuning: TUNINGS[0]?.notes ?? "",
    size: 12,
    width: 0,
    height: 0,
    fonts: false,
    drawn: false,
    rate: 1,
    inkMode: env.inkMode,
    palette: env.palette,
    paletteLocked: env.paletteLocked,
    muted: true,
    popup: null,
    menu: { open: false, target: null, submenu: null, query: "" },
    ask: null,
    asking: false,
    askText: "",
  };
};

const LIMIT = 200;

/**
 * The model after a change to the document, which history records. A keystroke in the score editor (`typing`)
 * merges into the step before it while the typing hasn't paused.
 */
export const changed = (
  model: TabPlayerModel,
  patch: Partial<Doc>,
  typing = false,
): TabPlayerModel => {
  const { history, doc } = model;
  const merge = typing && history.typing;
  const past = merge ? history.past : [...history.past, doc].slice(-LIMIT);

  return {
    ...model,
    doc: { ...doc, ...patch },
    history: {
      past,
      future: [],
      typing,
      keystrokes: typing ? history.keystrokes + 1 : history.keystrokes,
    },
  };
};

/** An edit of `old`: the score, the new selection, and the layers moved to follow. Throws for a bad score. */
export const edited = (model: TabPlayerModel, edit: Edit, old: BeatRange): TabPlayerModel => {
  const written =
    old.to -
    old.from +
    1 +
    parse(edit.score).measures.reduce((sum, measure) => sum + measure.beats.length, 0) -
    parse(model.doc.score).measures.reduce((sum, measure) => sum + measure.beats.length, 0);

  return changed(model, {
    score: edit.score,
    selected: edit.range,
    layers: shiftLayers(model.doc.layers, old, written),
  });
};

export const undone = (model: TabPlayerModel): TabPlayerModel | undefined => {
  const before = model.history.past.at(-1);

  return (
    before && {
      ...model,
      doc: before,
      history: {
        ...model.history,
        past: model.history.past.slice(0, -1),
        future: [...model.history.future, model.doc],
        typing: false,
      },
    }
  );
};

export const redone = (model: TabPlayerModel): TabPlayerModel | undefined => {
  const after = model.history.future.at(-1);

  return (
    after && {
      ...model,
      doc: after,
      history: {
        ...model.history,
        past: [...model.history.past, model.doc],
        future: model.history.future.slice(0, -1),
        typing: false,
      },
    }
  );
};
