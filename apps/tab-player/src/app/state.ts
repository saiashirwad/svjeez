import { UiSchema } from "@effect/ui";
import { AgentCommand, AskUpdate } from "../agent/protocol.ts";
import { parse } from "@svjeez/tab";
import { Schema } from "effect";
import type { Edit } from "../doc/edits.ts";
import { BeatRange, HighlightLayer, shiftLayers } from "../doc/layers.ts";
import { DEFAULT_LOOK, Look } from "../doc/look.ts";
import { LONG_SONG, TUNINGS } from "../doc/score.ts";
import { SyncState } from "../sync/sync.ts";
import { Direction, SyncStatus } from "tab-sync/client";
import { Doc as SyncDoc, Op as SyncOp } from "tab-sync/core";
import {
  initialVariations,
  VariationAction,
  VariationSet,
  VariationsState,
} from "../product/variations.ts";
import { Band, DEFAULT_SOUND, PresetId, SoundSettings, SourceName } from "../audio/settings.ts";

/** What undo and redo move between: the score, what is selected, and the highlight layers. */
export const Doc = Schema.Struct({
  score: Schema.String,
  selected: Schema.NullOr(BeatRange),
  layers: Schema.Array(HighlightLayer),
});
export type Doc = typeof Doc.Type;

/**
 * Undo and redo stacks. `typing` is true while keystrokes in the score editor merge into one step; it ends when
 * the typing pauses or anything else changes the document. `steps` counts the steps ever recorded: a synced page
 * sends the edits of one typing burst under it, so its selective undo takes the burst back at once. A synced page
 * undoes through the sync client, not these stacks.
 */
export const History = Schema.Struct({
  past: Schema.Array(Doc),
  future: Schema.Array(Doc),
  typing: Schema.Boolean,
  keystrokes: Schema.Finite,
  steps: Schema.Finite,
});
export type History = typeof History.Type;

/** A message the user sent to an agent, as the page last heard of it, with the agent's reply once it finished. */
export const Ask = Schema.Struct({
  id: Schema.String,
  instruction: Schema.String,
  status: Schema.Literals(["sending", "waiting", "working", "done", "failed"]),
  message: Schema.optionalKey(Schema.String),
});
export type Ask = typeof Ask.Type;

/** The bar's popups; one is open at a time. */
export const Popup = Schema.Literals(["look", "score", "tuning", "sound"]);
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
  /** The width the tab is drawn at; 0 until the page has measured it. */
  width: Schema.Finite,
  fonts: Schema.Boolean,
  /** Whether a drawing is on the page yet. Until then and the fonts, the page is hidden, so nothing shifts. */
  drawn: Schema.Boolean,
  rate: Schema.Finite,
  /** What the page plays and how it is mixed; kept between visits. */
  sound: SoundSettings,
  popup: Schema.NullOr(Popup),
  menu: ContextMenuState,
  /** Everything sent to agents since the page loaded, oldest first. */
  asks: Schema.Array(Ask),
  /** Whether the Cmd-K input is open, and what is typed in it. */
  asking: Schema.Boolean,
  askText: Schema.String,
  threadOpen: Schema.Boolean,
  /** Set when the page syncs its score (`?score=`). */
  sync: Schema.NullOr(SyncState),
  /** Alternative versions of measures, and the one being auditioned. */
  variations: VariationsState,
});
export type TabPlayerModel = typeof TabPlayerModel.Type;

const Key = { key: Schema.String };

export const TabPlayerMessage = UiSchema.TaggedEnum({
  CompletedLoadFonts: {},
  ChangedDoc: {},
  ReceivedSyncedDoc: { doc: SyncDoc, made: Schema.Int },
  ChangedSyncStatus: { status: SyncStatus, leader: Schema.Boolean },
  DroppedEdit: { op: SyncOp, reason: Schema.String },
  CompletedSyncUndo: { direction: Direction, done: Schema.Boolean, skipped: Schema.Finite },
  ResizedFrame: { width: Schema.Finite },
  DrewTab: {},
  DraggedSelection: { range: BeatRange },
  ContextClickedTab: { range: Schema.NullOr(BeatRange) },
  ChangedTempo: { rate: Schema.Finite },
  RestoredSound: { sound: Schema.NullOr(SoundSettings) },
  RequestedOpenSoundPopover: {},
  RequestedCloseSoundPopover: {},
  /** A practice item was applied: its sound is now the mix. */
  AppliedPractice: { sound: SoundSettings },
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
  UpdatedAskText: { text: Schema.String },
  PressedAskKey: Key,
  BlurredAskField: {},
  ClickedThreadFold: {},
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
  RequestedContextMenuQuery: { query: Schema.String },
  ConnectedBridge: {},
  ReceivedAgentCommand: { id: Schema.String, command: AgentCommand },
  ReceivedAskStatus: AskUpdate.fields,
  SettledPage: {},
  SucceededSendAsk: { id: Schema.String },
  FailedSendAsk: { id: Schema.String },
  SucceededCopyText: {},
  FailedCopyText: {},
  LoadedVariations: { sets: Schema.Array(VariationSet) },
  ChangedVariations: {},
  Varied: { action: VariationAction },
});
export type TabPlayerMessage = typeof TabPlayerMessage.Type;

export const initialModel = (): TabPlayerModel => ({
  doc: { score: LONG_SONG, selected: null, layers: [] },
  history: { past: [], future: [], typing: false, keystrokes: 0, steps: 0 },
  look: DEFAULT_LOOK,
  config: JSON.stringify(DEFAULT_LOOK, null, 2),
  configError: null,
  configOpen: false,
  tuning: TUNINGS[0]?.notes ?? "",
  size: 17,
  width: 0,
  fonts: false,
  drawn: false,
  rate: 1,
  sound: DEFAULT_SOUND,
  popup: null,
  menu: { open: false, target: null, query: "" },
  asks: [],
  asking: false,
  askText: "",
  threadOpen: true,
  sync: null,
  variations: initialVariations,
});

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
      steps: merge ? history.steps : history.steps + 1,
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
