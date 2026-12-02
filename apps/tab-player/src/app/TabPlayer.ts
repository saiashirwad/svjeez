import { Command, Component, Mount, Subscription } from "@effect/ui";
import { Html, HtmlSubscription } from "@effect/ui/html";
import { ToastProvider } from "@effect/ui-kit";
import type { ToastData } from "@effect/ui-kit/Toast";
import { format, parse, select, spanOf } from "@svjeez/tab";
import type { BeatRange } from "@svjeez/tab";
import { Effect, Hash, Layer, Match, Option, Result, Schema, Stream } from "effect";
import { AsyncResult } from "effect/reactivity";
import type { Intent } from "../menu/actions.ts";
import { applyAgentCommand, withTool } from "../agent/apply.ts";
import { bindings } from "../stage/bindings.ts";
import type { KeyPress } from "../stage/bindings.ts";
import { AgentBridge, bridgeEvents } from "../agent/bridge.ts";
import { AnnounceNewScore } from "../agent/newScore.ts";
import { DrawTab } from "../queries/DrawTab.ts";
import { Ack, Snapshot } from "../agent/protocol.ts";
import { Hex, parseLook, RHYTHM, withColor, withPart } from "../doc/look.ts";
import { fromTab } from "../doc/errors.ts";
import type { EditError } from "../doc/errors.ts";
import type { Look } from "../doc/look.ts";
import { Control, ControlPlayer, Playback } from "../stage/playback.ts";
import { ApplySound, storedSound } from "../audio/Sound.ts";
import { presetOf, withPreset, withSource } from "../audio/settings.ts";
import type { SoundSettings } from "../audio/settings.ts";
import { words } from "../doc/score.ts";
import { CommandBar } from "../bar/CommandBar.ts";
import { SelectionBar } from "../bar/SelectionBar.ts";
import { Thread } from "../bar/Thread.ts";
import { Settings } from "../bar/Settings.ts";
import { MeasureFrame } from "../stage/Stage.ts";
import {
  changed,
  initialModel,
  redone,
  TabPlayerMessage,
  TabPlayerModel,
  undone,
} from "./state.ts";
import type { Ask, ContextMenuState } from "./state.ts";
import { snapshot } from "../agent/snapshot.ts";
import { adopt, docOf, startSync, Sync, SubmitOps } from "../sync/sync.ts";
import { Direction } from "tab-sync/client";
import { diffOps } from "tab-sync/core";
import { ASK_TYPED, menuActions, TabMenu } from "../menu/TabMenu.ts";
import { SoundPopover } from "../bar/Sound.ts";
import { AddItem, Practice } from "../practice/Practice.ts";
import { practiceItem } from "../practice/agent.ts";
import { TransportBar } from "../bar/TransportBar.ts";
import { Fretboard } from "../fretboard/Fretboard.ts";
import { FretboardToggle } from "../fretboard/FretboardToggle.ts";
import { SyncIndicator } from "../bar/SyncIndicator.ts";
import { Preview } from "../product/model.ts";
import { ValueChip } from "../bar/ValueChip.ts";
import { Variations } from "../bar/Variations.ts";
import { LibraryStore } from "../product/store.ts";
import { readVariations, VariationSet, writeVariations } from "../product/variations.ts";
import { auditioned, vary } from "./vary.ts";

// ---------------------------------------------------------------------------
// Commands
// ---------------------------------------------------------------------------

/** Waits for the page's font, so the first drawing shows in it and nothing reflows. */
export const LoadFonts = Command.make("LoadFonts", {}, () =>
  Effect.tryPromise(() => document.fonts.load("13px Geist")).pipe(
    Effect.ignore,
    Effect.as(TabPlayerMessage.CompletedLoadFonts()),
  ),
);

/** Reads the mix the page was left with. */
export const RestoreSound = Command.make("RestoreSound", {}, () =>
  Effect.map(storedSound, (sound) => TabPlayerMessage.RestoredSound({ sound })),
);

/** Tells the bridge what the page holds, so agents read it fresh. A newer state replaces one still on its way. */
export class PostState extends Command.Service<PostState>()("agent/PostState", {
  args: { state: Snapshot },
  mode: "switch",
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const bridge = yield* AgentBridge;

      return ({ state }) => bridge.publish(state);
    }),
  );
}

/** Answers an agent's command: the page's new state, or why the command failed. */
export class AckAgentCommand extends Command.Service<AckAgentCommand>()("agent/AckAgentCommand", {
  args: { ack: Ack },
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const bridge = yield* AgentBridge;

      return ({ ack }) => bridge.acknowledge(ack);
    }),
  );
}

/** Hands what the user typed to an agent, with the page's state. */
export class SendAsk extends Command.Service<SendAsk>()("agent/SendAsk", {
  args: { id: Schema.String, instruction: Schema.String, state: Snapshot },
  success: TabPlayerMessage,
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const bridge = yield* AgentBridge;

      return ({ id, instruction, state }) =>
        bridge.ask(id, instruction, state).pipe(
          Effect.match({
            onSuccess: () => TabPlayerMessage.SucceededSendAsk({ id }),
            onFailure: () => TabPlayerMessage.FailedSendAsk({ id }),
          }),
        );
    }),
  );
}

/** Takes this page's own last edit to the synced score back, or makes it again; others' edits stay. */
export class UndoSynced extends Command.Service<UndoSynced>()("sync/UndoSynced", {
  args: { direction: Direction },
  success: TabPlayerMessage,
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const sync = yield* Sync;

      return ({ direction }) =>
        Effect.map(sync.undo(direction), ({ done, skipped }) =>
          TabPlayerMessage.CompletedSyncUndo({ direction, done, skipped }),
        );
    }),
  );
}

/** Reads the variations this device keeps for the score in the address. */
export class LoadVariations extends Command.Service<LoadVariations>()("variations/Load", {
  args: { scoreId: Schema.NullOr(Schema.String) },
  success: TabPlayerMessage,
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const store = yield* LibraryStore;

      return ({ scoreId }) =>
        Effect.gen(function* () {
          return TabPlayerMessage.LoadedVariations({
            sets: scoreId === null ? [] : yield* readVariations(scoreId),
          });
        }).pipe(Effect.provideService(LibraryStore, store));
    }),
  );
}

/** Keeps the score's variations on this device. */
export class SaveVariations extends Command.Service<SaveVariations>()("variations/Save", {
  args: { scoreId: Schema.String, sets: Schema.Array(VariationSet) },
  mode: "switch",
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const store = yield* LibraryStore;

      return ({ scoreId, sets }) =>
        writeVariations(scoreId, sets).pipe(Effect.provideService(LibraryStore, store));
    }),
  );
}

const CopyText = Command.make("CopyText", { args: { text: Schema.String } }, ({ text: copied }) =>
  Effect.tryPromise(() => navigator.clipboard.writeText(copied)).pipe(
    Effect.match({
      onSuccess: () => TabPlayerMessage.SucceededCopyText(),
      onFailure: () => TabPlayerMessage.FailedCopyText(),
    }),
  ),
);

// ---------------------------------------------------------------------------
// Subscriptions
// ---------------------------------------------------------------------------

const single = new Set([
  ...Object.values(bindings.keys),
  bindings.keys.loopSelection.toUpperCase(),
  bindings.keys.practice.toUpperCase(),
]);

/** The keys the page answers to anywhere: history and the command bar always, the rest unless typing or already taken. */
const keyMessage = (
  press: KeyPress & { readonly editable: boolean; readonly defaultPrevented: boolean },
) => {
  if (press.defaultPrevented) {
    return undefined;
  }
  const message = TabPlayerMessage.PressedKey({
    key: press.key,
    shift: press.shift,
    ctrl: press.ctrl,
    meta: press.meta,
    alt: press.alt,
  });

  if (bindings.undo(press) || bindings.redo(press) || bindings.commandBar(press)) {
    return message;
  }
  if (press.editable || press.ctrl || press.meta || press.alt) {
    return undefined;
  }

  return single.has(press.key) || bindings.tools.some((tool) => tool.match(press))
    ? message
    : undefined;
};

// ---------------------------------------------------------------------------
// Pure helpers
// ---------------------------------------------------------------------------

/** A request to the toast provider to show one notice, replacing the last. */
interface Notice {
  readonly _tag: "RequestedAdd";
  readonly toast: ToastData;
}

export const notice = (title: string, error = false): Notice => ({
  _tag: "RequestedAdd",
  toast: { id: "notice", title, type: error ? "error" : "info", timeout: error ? 6000 : 4000 },
});

/** What the tab is drawn from: `score` and `tuning`, and the rest as the model has it; nothing until the page is measured. */
const drawArgs = (model: TabPlayerModel, score: string, tuning: string) =>
  model.width <= 0
    ? undefined
    : {
        score,
        tuning: words(tuning),
        size: model.size,
        width: model.width,
        look: model.look,
        layers: model.doc.layers,
      };

// ---------------------------------------------------------------------------
// The component
// ---------------------------------------------------------------------------

const TabPlayerDef = Html.component({
  name: "TabPlayer",
  props: Schema.Struct({
    /** A viewer of a shared score: nothing here may change it. */
    readOnly: Schema.Boolean,
    /** The score's id, which its practice items are kept under; null until the address names one. */
    scoreId: Schema.optionalKey(Schema.NullOr(Schema.String)),
    /** An older version shown in place of the score, also read-only. */
    preview: Schema.NullOr(Preview),
  }),
  model: TabPlayerModel,
  message: TabPlayerMessage,
  slots: ["lead", "tail"],
  queries: {
    // Edits draw at once. While the score editor is typing, this keeps the drawing from before the typing began, and
    // `typed` draws what is typed once it holds still.
    drawing: {
      query: DrawTab,
      args: ({ model, props }) =>
        drawArgs(
          model,
          props.preview?.score ??
            auditioned(model) ??
            (model.history.typing
              ? (model.history.past.at(-1)?.score ?? model.doc.score)
              : model.doc.score),
          props.preview?.tuning ?? model.tuning,
        ),
    },
    typed: {
      query: DrawTab,
      debounce: "200 millis",
      args: ({ model, props }) =>
        model.history.typing && props.preview === null
          ? drawArgs(model, model.doc.score, model.tuning)
          : undefined,
    },
  },
});

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

const closedMenu: Pick<ContextMenuState, "open" | "query"> = {
  open: false,
  query: "",
};

export const TabPlayerNoDeps = TabPlayerDef.make({
  init: ($) => {
    return $.set({ ...initialModel(), sync: startSync() })
      .run(LoadFonts.make())
      .run(RestoreSound.make())
      .run(
        LoadVariations.make({
          scoreId: new URLSearchParams(globalThis.location?.search).get("score"),
        }),
      );
  },
  update: ($, message) => {
    const { model, props } = $;
    const locked = props.readOnly || props.preview !== null || model.variations.audition !== null;
    // An edit of the score while it is view-only, or a past version is on show, goes nowhere.
    const refuse = () =>
      $.send(
        ToastProvider,
        notice(
          props.preview !== null
            ? "Go back to the latest to edit"
            : props.readOnly
              ? "This score is view only"
              : "Press Esc to close the variations, then edit",
        ),
      );
    // The drawing to show: what is being typed once it drew, else the latest, or the last good one while a newer one
    // failed or is on its way.
    const drawing = Option.getOrUndefined(
      Option.orElse(AsyncResult.value($.queries.typed), () => AsyncResult.value($.queries.drawing)),
    );
    const timeline = drawing?.timeline;
    // A selection survives a new drawing while its beats are still in it.
    const range =
      drawing && model.doc.selected && model.doc.selected.to < drawing.timeline.beats.length
        ? model.doc.selected
        : null;
    const attempt = (result: Result.Result<TabPlayerModel, EditError>) =>
      Result.match(result, {
        onSuccess: (next) => $.set(next),
        onFailure: ({ message }) => $.send(ToastProvider, notice(message, true)),
      });
    const copy = (target: BeatRange) =>
      Result.match(
        fromTab(() => format(select(parse(model.doc.score), target))),
        {
          onSuccess: (text) => $.run(CopyText.make({ text })),
          onFailure: ({ message }) => $.send(ToastProvider, notice(message, true)),
        },
      );
    const sendAsk = (instruction: string) => {
      const id = crypto.randomUUID();

      return $.evolve({
        asks: [...model.asks, { id, instruction, status: "sending" }],
        asking: false,
        askText: "",
        threadOpen: true,
      }).run(SendAsk.make({ id, instruction, state: snapshot(model) }));
    };
    // The ask `id` as the page last heard of it, changed by `patch`.
    const asked = (id: string, patch: Partial<Ask>) =>
      $.evolve({ asks: model.asks.map((ask) => (ask.id === id ? { ...ask, ...patch } : ask)) });
    const look = (next: Look) =>
      $.set({ ...model, look: next, config: JSON.stringify(next, null, 2), configError: null });
    const loopOver = (target: BeatRange | null) =>
      timeline && target
        ? $.run(
            ControlPlayer.make({ control: Control.SetLoop({ loop: spanOf(timeline, target) }) }),
          )
        : $;
    const playFrom = (target: BeatRange | null) =>
      timeline && target
        ? $.run(
            ControlPlayer.make({
              control: Control.PlayFrom({ time: spanOf(timeline, target)[0] }),
            }),
          )
        : $;
    // A synced score undoes only this page's edits, through the sync client; the view it sends back comes in as
    // ReceivedSyncedDoc. Otherwise the whole document steps back or forward.
    const history = (direction: Direction) => {
      if (locked) {
        return refuse();
      }
      // An undo counts as sent: the view with it in has one more in `made`.
      if (model.sync) {
        return $.evolve({
          history: { ...model.history, typing: false },
          sync: { ...model.sync, sent: model.sync.sent + 1 },
        }).run(UndoSynced.make({ direction }));
      }
      const next = direction === "undo" ? undone(model) : redone(model);

      return next ? $.set(next) : $;
    };
    const hear = (sound: SoundSettings) => $.evolve({ sound }).run(ApplySound.make({ sound }));
    const perform = (intent: Intent, target: BeatRange | null) => {
      switch (intent._tag) {
        case "PlayFromHere":
          return playFrom(target);
        case "LoopSelection":
          return loopOver(target);
        case "RunTool":
          return locked ? refuse() : attempt(withTool(model, intent.id));
        case "Copy":
          return target ? copy(target) : $;
        case "Undo":
          return history("undo");
        case "Redo":
          return history("redo");
        case "Clear":
          return $.evolve({ doc: { ...model.doc, selected: null } });
      }
    };

    return TabPlayerMessage.match(message, {
      CompletedLoadFonts: () => $.evolve({ fonts: true }),
      // Every change of the score or tuning, whoever made it, passes here: what differs from what the server
      // holds is sent as ops. A score or tuning that does not read yet waits.
      ChangedDoc: () => {
        const current = docOf(model);
        const ops = model.sync?.shared && current ? diffOps(model.sync.shared, current) : [];

        return model.sync?.shared && current && ops.length > 0
          ? $.evolve({
              sync: { ...model.sync, shared: current, sent: model.sync.sent + 1 },
            }).run(
              SubmitOps.make({
                base: model.sync.shared,
                ops,
                group: model.history.typing ? model.history.steps : null,
              }),
            )
          : model;
      },
      ReceivedSyncedDoc: ({ doc, made }) => {
        const { sync } = model;
        const current = docOf(model);

        // Passed over: a view from before the client took this page's last edit; what this page sent, as the server
        // has it; or the page has text not sent yet, or not reading yet as a measure is typed. A view with all of the
        // page's edits comes once they are sent.
        return !sync ||
          made < sync.sent ||
          (sync.shared && (same(doc, sync.shared) || !current || !same(current, sync.shared)))
          ? model
          : $.set(adopt(model, doc));
      },
      CompletedSyncUndo: ({ direction, skipped }) =>
        skipped > 0
          ? $.send(
              ToastProvider,
              notice(`Nothing left to ${direction} here: someone else changed it`),
            )
          : model,
      ChangedSyncStatus: ({ status, leader }) =>
        model.sync ? $.evolve({ sync: { ...model.sync, status, leader } }) : model,
      DroppedEdit: ({ op, reason }) =>
        $.send(
          ToastProvider,
          notice(
            reason === "superseded by another edit"
              ? op._tag === "ReplaceMeasures"
                ? `Your edit to m. ${op.from + 1} was replaced by another edit`
                : "Your edit was replaced by another edit"
              : `Your edit was not applied: ${reason}`,
            true,
          ),
        ),
      ResizedFrame: ({ width }) => $.evolve({ width }),
      // Auditioning loops the measures: a new drawing of them carries the loop to where they are now.
      DrewTab: () => {
        const drew = $.evolve({ drawn: true });

        return timeline && range && model.variations.open
          ? drew.run(
              ControlPlayer.make({ control: Control.SetLoop({ loop: spanOf(timeline, range) }) }),
            )
          : drew;
      },
      DraggedSelection: ({ range: dragged }) =>
        $.evolve({ doc: { ...model.doc, selected: dragged } }),
      ContextClickedTab: ({ range: target }) =>
        target
          ? $.evolve({ doc: { ...model.doc, selected: target }, menu: { ...model.menu, target } })
          : $.evolve({ menu: { ...model.menu, ...closedMenu } }),
      ChangedTempo: ({ rate }) => $.evolve({ rate }),
      RestoredSound: ({ sound }) => (sound ? hear(sound) : model),
      RequestedOpenSoundPopover: () => $.evolve({ popup: "sound" }),
      RequestedCloseSoundPopover: () =>
        model.popup === "sound" ? $.evolve({ popup: null }) : model,
      AppliedPractice: ({ sound }) => hear(sound),
      ClickedSoundPreset: ({ preset }) => hear(withPreset(model.sound, preset)),
      ChangedBand: ({ band }) => hear({ ...model.sound, band }),
      ToggledSoundSource: ({ source }) =>
        hear(withSource(model.sound, source, { on: !model.sound[source].on })),
      MovedSoundVolume: ({ source, volume }) => hear(withSource(model.sound, source, { volume })),
      ToggledSoundMute: () => hear({ ...model.sound, muted: !model.sound.muted }),
      PressedKey: (press) => {
        if (bindings.commandBar(press)) {
          return $.evolve({ asking: true });
        }
        if (bindings.undo(press) || bindings.redo(press)) {
          return history(bindings.undo(press) ? "undo" : "redo");
        }
        const shortcut = bindings.tools.find((tool) => tool.match(press));

        if (shortcut) {
          return locked ? refuse() : range ? attempt(withTool(model, shortcut.id)) : model;
        }
        const { keys } = bindings;

        switch (press.key.toLowerCase()) {
          case keys.togglePlay:
            return $.run(ControlPlayer.make({ control: Control.Toggle() }));
          case keys.stepForward.toLowerCase():
            return $.run(ControlPlayer.make({ control: Control.Step({ by: 1 }) }));
          case keys.stepBack.toLowerCase():
            return $.run(ControlPlayer.make({ control: Control.Step({ by: -1 }) }));
          case keys.clearSelection.toLowerCase():
            return model.variations.open
              ? attempt(vary(model, { _tag: "Close" }))
              : $.evolve({ doc: { ...model.doc, selected: null } });
          case keys.loopSelection:
            return loopOver(range);
          case keys.loopStart:
            // With the variations open, [ and ] step through them instead.
            return model.variations.open
              ? attempt(vary(model, { _tag: "Cycle", by: -1 }))
              : $.run(ControlPlayer.make({ control: Control.LoopFromHere() }));
          case keys.loopEnd:
            return model.variations.open
              ? attempt(vary(model, { _tag: "Cycle", by: 1 }))
              : $.run(ControlPlayer.make({ control: Control.LoopToHere() }));
          case keys.practice:
            // Backing and click alone, to play the part over; again, back to the tab.
            return hear(
              withPreset(
                model.sound,
                presetOf(model.sound)?.id === "backing" && !model.sound.muted ? "tab" : "backing",
              ),
            );
          default:
            return model;
        }
      },
      ReleasedSpace: () => model,
      ClickedLoopSelection: () => loopOver(range),
      ClickedPlaySelection: () => playFrom(range),
      ClickedCopySelection: () => (range ? copy(range) : model),
      ClickedClearSelection: () => $.evolve({ doc: { ...model.doc, selected: null } }),
      UpdatedAskText: ({ text: typed }) => $.evolve({ askText: typed }),
      PressedAskKey: ({ key }) =>
        key === "Escape"
          ? $.evolve({ asking: false })
          : model.askText.trim() === ""
            ? model
            : sendAsk(model.askText.trim()),
      BlurredAskField: () => $.evolve({ asking: false }),
      ClickedThreadFold: () => $.evolve({ threadOpen: !model.threadOpen }),
      AdjustedSizeChip: ({ value }) => $.evolve({ size: value }),
      RequestedOpenTuningPopover: () => $.evolve({ popup: "tuning" }),
      RequestedCloseTuningPopover: () =>
        model.popup === "tuning" ? $.evolve({ popup: null }) : model,
      ClickedTuningPreset: ({ notes }) =>
        locked ? refuse() : $.evolve({ tuning: notes, popup: null }),
      UpdatedCustomTuning: ({ text: typed }) => (locked ? refuse() : $.evolve({ tuning: typed })),
      PressedCustomTuningKey: () => $.evolve({ popup: null }),
      RequestedOpenLookPopover: () => $.evolve({ popup: "look" }),
      RequestedCloseLookPopover: () => (model.popup === "look" ? $.evolve({ popup: null }) : model),
      MovedLookSlider: ({ slider, value }) =>
        look(
          slider === "selection"
            ? { ...model.look, selection: { ...model.look.selection, opacity: value } }
            : slider === "cursor"
              ? withPart(model.look, ["cursor"], { width: value })
              : withPart(model.look, slider === "rhythm" ? RHYTHM : [slider], { opacity: value }),
        ),
      PickedSwatchColor: ({ swatch, color }) => {
        if (!Schema.is(Hex)(color)) {
          return model;
        }

        return look(
          swatch === "selection"
            ? { ...model.look, selection: { ...model.look.selection, color } }
            : withColor(model.look, swatch, color),
        );
      },
      ClickedResetSwatch: ({ swatch }) => {
        if (swatch !== "selection") {
          return look(withColor(model.look, swatch, undefined));
        }
        const { color: _, ...rest } = model.look.selection ?? {};

        return look({ ...model.look, selection: rest });
      },
      ClickedAddLayer: ({ id }) =>
        $.set(changed(model, { layers: [...model.doc.layers, { id, range: "all" }] })),
      ClickedRemoveLayer: ({ index }) =>
        $.set(changed(model, { layers: model.doc.layers.filter((_, i) => i !== index) })),
      ClickedConfigFold: () => $.evolve({ configOpen: !model.configOpen }),
      UpdatedConfig: ({ text: typed }) => {
        return Result.match(parseLook(typed), {
          onSuccess: (next) => $.evolve({ config: typed, look: next, configError: null }),
          onFailure: ({ message }) => $.evolve({ config: typed, configError: message }),
        });
      },
      RequestedOpenScorePopover: () => $.evolve({ popup: "score" }),
      RequestedCloseScorePopover: () =>
        model.popup === "score" ? $.evolve({ popup: null }) : model,
      UpdatedScore: ({ text: typed }) =>
        locked ? refuse() : $.set(changed(model, { score: typed }, true)),
      PausedTyping: () => $.evolve({ history: { ...model.history, typing: false } }),
      RequestedOpenContextMenu: () => $.evolve({ menu: { ...model.menu, open: true, query: "" } }),
      RequestedCloseContextMenu: () => $.evolve({ menu: { ...model.menu, ...closedMenu } }),
      PickedContextMenuItem: ({ value }) => {
        const target = model.menu.target ?? range;
        const query = model.menu.query.trim();
        const intent = menuActions(model).find((action) => action.id === value)?.intent;
        const step =
          value === ASK_TYPED && query !== ""
            ? sendAsk(query)
            : intent
              ? perform(intent, target)
              : $;

        return step.evolve({ menu: { ...model.menu, ...closedMenu } });
      },
      RequestedContextMenuQuery: ({ query }) => $.evolve({ menu: { ...model.menu, query } }),
      ConnectedBridge: () => $.run(PostState.make({ state: snapshot(model) })),
      ReceivedAgentCommand: ({ id, command }) =>
        // Options for measures leave the score alone, so they land even while it is locked.
        locked && command.type !== "propose" && command.type !== "practice"
          ? $.run(AckAgentCommand.make({ ack: { id, error: "this score is view only" } }))
          : Result.match(applyAgentCommand(model, command), {
              onSuccess: (next) =>
                command.type === "practice"
                  ? // A practice item is kept on this device; the score and the page stay as they are.
                    Result.match(practiceItem(model, command.args), {
                      onSuccess: (item) =>
                        typeof props.scoreId === "string"
                          ? $.run(AddItem.make({ scoreId: props.scoreId, item })).run(
                              AckAgentCommand.make({ ack: { id, state: snapshot(next) } }),
                            )
                          : $.run(AckAgentCommand.make({ ack: { id, error: "no score is open" } })),
                      onFailure: ({ message }) =>
                        $.run(AckAgentCommand.make({ ack: { id, error: message } })),
                    })
                  : command.type === "newscore"
                    ? $.run(AckAgentCommand.make({ ack: { id, state: snapshot(next) } })).run(
                        AnnounceNewScore.make({
                          title: command.args.title ?? "Changes",
                          text: command.args.text,
                        }),
                      )
                    : $.set(next).run(AckAgentCommand.make({ ack: { id, state: snapshot(next) } })),
              onFailure: ({ message }) =>
                $.run(AckAgentCommand.make({ ack: { id, error: message } })),
            }),
      ReceivedAskStatus: ({ id, status, message: said }) =>
        // A "waiting" the page already knows of changes nothing.
        status === "waiting"
          ? model
          : asked(id, { status, ...(said !== undefined && said !== "" && { message: said }) }),
      SettledPage: () => $.run(PostState.make({ state: snapshot(model) })),
      // The agent's updates can arrive before the answer to the post, so only a still-sending ask moves to waiting.
      SucceededSendAsk: ({ id }) =>
        model.asks.some((ask) => ask.id === id && ask.status === "sending")
          ? asked(id, { status: "waiting" })
          : model,
      FailedSendAsk: ({ id }) =>
        asked(id, { status: "failed", message: "The agent bridge is not reachable." }),
      SucceededCopyText: () => $.send(ToastProvider, notice("Copied")),
      FailedCopyText: () => $.send(ToastProvider, notice("Could not copy", true)),
      LoadedVariations: ({ sets }) =>
        $.evolve({ variations: { ...model.variations, sets, loaded: true } }),
      ChangedVariations: () => {
        const scoreId = new URLSearchParams(globalThis.location?.search).get("score");

        return scoreId === null
          ? model
          : $.run(SaveVariations.make({ scoreId, sets: model.variations.sets }));
      },
      Varied: ({ action }) => {
        if (props.preview !== null || (props.readOnly && action._tag === "Use")) {
          return refuse();
        }
        const next = vary(model, action);

        if (Result.isFailure(next)) {
          return $.send(ToastProvider, notice(next.failure.message, true));
        }
        const set = $.set(next.success);

        // Opening it starts the loop over the measures.
        return action._tag === "Open" && timeline && range
          ? set.run(
              ControlPlayer.make({ control: Control.SetLoop({ loop: spanOf(timeline, range) }) }),
            )
          : set;
      },
    });
  },
  subscriptions: ({ model }) => [
    HtmlSubscription.onDocument("keydown", keyMessage, { preventDefault: true }),
    // Space also clicks a focused button on keyup; the player takes it instead.
    HtmlSubscription.onDocument(
      "keyup",
      ({ key, editable }) =>
        key === bindings.keys.togglePlay && !editable
          ? TabPlayerMessage.ReleasedSpace()
          : undefined,
      { preventDefault: true },
    ),
    Subscription.make(
      "tempo",
      Stream.unwrap(Effect.map(Effect.service(Playback), (playback) => playback.changes)).pipe(
        Stream.map(({ rate }) => rate),
        Stream.changes,
        Stream.map((rate) => TabPlayerMessage.ChangedTempo({ rate })),
      ),
    ),
    import.meta.hot !== undefined &&
      Subscription.make(
        "bridge",
        bridgeEvents.pipe(
          Stream.map((event): TabPlayerMessage =>
            Match.value(event).pipe(
              Match.tagsExhaustive({
                Command: ({ id, command }) =>
                  TabPlayerMessage.ReceivedAgentCommand({ id, command }),
                Ask: ({ _tag, ...update }) => TabPlayerMessage.ReceivedAskStatus(update),
                Connected: () => TabPlayerMessage.ConnectedBridge(),
              }),
            ),
          ),
        ),
      ),
    // Keyed on a number that changes when what an agent reads changes.
    import.meta.hot !== undefined &&
      Subscription.make(
        "snapshot",
        Hash.string(JSON.stringify([model.doc, model.tuning, model.rate])),
        () =>
          Stream.fromEffect(Effect.as(Effect.sleep("150 millis"), TabPlayerMessage.SettledPage())),
      ),
    model.sync &&
      Subscription.make(
        "sync",
        Stream.unwrap(
          Effect.map(Effect.service(Sync), (sync) =>
            Stream.mergeAll(
              [
                sync.view.pipe(
                  Stream.map(({ doc, made }): TabPlayerMessage =>
                    TabPlayerMessage.ReceivedSyncedDoc({ doc, made }),
                  ),
                ),
                sync.dropped.pipe(
                  Stream.map(({ op, reason }): TabPlayerMessage =>
                    TabPlayerMessage.DroppedEdit({ op, reason }),
                  ),
                ),
                sync.status.pipe(
                  Stream.map(({ status, leader }): TabPlayerMessage =>
                    TabPlayerMessage.ChangedSyncStatus({ status, leader }),
                  ),
                ),
              ],
              { concurrency: 3 },
            ),
          ),
        ),
      ),
    model.sync &&
      Subscription.make("doc", Hash.string(JSON.stringify([model.doc.score, model.tuning])), () =>
        Stream.make(TabPlayerMessage.ChangedDoc()),
      ),
    model.variations.loaded &&
      Subscription.make("variations", Hash.string(JSON.stringify(model.variations.sets)), () =>
        Stream.make(TabPlayerMessage.ChangedVariations()),
      ),
    model.history.typing &&
      Subscription.make("typing", model.history.keystrokes, () =>
        Stream.fromEffect(Effect.as(Effect.sleep("800 millis"), TabPlayerMessage.PausedTyping())),
      ),
  ],
  view: (h, model) => {
    const drawing = Option.getOrUndefined(
      Option.orElse(AsyncResult.value(h.queries.typed), () => AsyncResult.value(h.queries.drawing)),
    );
    const timeline = drawing?.timeline;
    const range =
      drawing && model.doc.selected && model.doc.selected.to < drawing.timeline.beats.length
        ? model.doc.selected
        : null;
    const drawn = model.history.typing ? h.queries.typed : h.queries.drawing;
    const error = AsyncResult.isFailure(drawn)
      ? Option.getOrUndefined(AsyncResult.error(drawn))?.message
      : undefined;

    return h.div
      .class(
        "app",
        drawing && model.drawn && model.fonts ? "ready" : "loading",
        model.sync && !model.sync.shared && "waiting",
      )
      .children(
        TransportBar(h, {
          props: {
            measures: timeline
              ? timeline.measures.map(({ index, start, end }) => ({ index, start, end }))
              : [],
            selection: timeline && range ? spanOf(timeline, range) : null,
          },
          slots: {
            selection:
              timeline &&
              range &&
              SelectionBar(h, {
                timeline,
                range,
                sets: model.variations.sets,
              }),
            sync: model.sync && SyncIndicator(h, model.sync),
            view: FretboardToggle(h, {}),
            practice:
              typeof h.props.scoreId === "string" &&
              Practice(h, {
                key: "practice",
                props: {
                  scoreId: h.props.scoreId,
                  sound: model.sound,
                  measures: timeline ? timeline.measures : [],
                  beats: timeline ? timeline.beats : [],
                },
                onEmit: { Applied: ({ sound }) => TabPlayerMessage.AppliedPractice({ sound }) },
              }),
            sound: SoundPopover(h, model),
            size: ValueChip(h, {
              key: "size",
              props: { label: "Size", unit: "size", value: model.size, min: 9, max: 20 },
              onEmit: { Adjusted: ({ value }) => TabPlayerMessage.AdjustedSizeChip({ value }) },
            }),
            settings: Settings(h, {
              model,
              timeline,
              error,
              locked: h.props.readOnly || h.props.preview !== null,
            }),
            lead: h.slots.lead,
            tail: h.slots.tail,
          },
        }),
        Fretboard(h, {
          props: {
            score: h.props.preview?.score ?? model.doc.score,
            tuning: words(h.props.preview?.tuning ?? model.tuning),
            selected: range?.from ?? null,
          },
        }),
        h.main
          .onMount(
            MeasureFrame().pipe(Mount.map((width) => TabPlayerMessage.ResizedFrame({ width }))),
          )
          .children(TabMenu(h, { model, drawing, range })),
        CommandBar(h, { model, timeline, range }),
        Variations(h, model, h.props.readOnly),
        Thread(h, model),
      );
  },
});

export const TabPlayer = TabPlayerNoDeps.pipe(
  Component.provide(
    Layer.mergeAll(
      Layer.mergeAll(PostState.layer, AckAgentCommand.layer, SendAsk.layer).pipe(
        Layer.provide(AgentBridge.layer),
      ),
      UndoSynced.layer,
      Layer.mergeAll(LoadVariations.layer, SaveVariations.layer).pipe(
        Layer.provide(LibraryStore.layer),
      ),
    ),
  ),
);
