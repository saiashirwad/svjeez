import { Command, Component, Mount, Subscription } from "@effect/ui";
import { Html, HtmlSubscription } from "@effect/ui/html";
import { ToastProvider } from "@effect/ui-kit";
import type { ToastData } from "@effect/ui-kit/Toast";
import { format, parse, select, spanOf } from "@svjeez/tab";
import type { BeatRange } from "@svjeez/tab";
import { Effect, Hash, Layer, Match, Option, Schema, Stream } from "effect";
import { AsyncResult } from "effect/reactivity";
import { actionOf } from "../menu/actions.ts";
import type { Intent } from "../menu/actions.ts";
import { applyAgentCommand, withLayer, withTool } from "../agent/apply.ts";
import { bindings } from "../stage/bindings.ts";
import type { KeyPress } from "../stage/bindings.ts";
import { AgentBridge, bridged, bridgeEvents } from "../agent/bridge.ts";
import type { BridgeEvent } from "../agent/bridge.ts";
import { DrawTab } from "../queries/DrawTab.ts";
import type { Drawing } from "../queries/DrawTab.ts";
import { Ack, Snapshot } from "../agent/protocol.ts";
import type { AgentCommand, AskUpdate } from "../agent/protocol.ts";
import { parseLook, RHYTHM, withColor, withPart, withSelection } from "../doc/look.ts";
import type { Look } from "../doc/look.ts";
import { Control, ControlPlayer, Playback } from "../stage/playback.ts";
import { words } from "../doc/score.ts";
import { SelectionBar } from "../bar/SelectionBar.ts";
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
import type { ContextMenuState, LookSlider, Swatch } from "./state.ts";
import { snapshot } from "../agent/snapshot.ts";
import { ASK_TYPED, menuActions, TabMenu } from "../menu/TabMenu.ts";
import { TransportBar } from "../bar/TransportBar.ts";
import { ValueChip } from "../bar/ValueChip.ts";

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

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
  args: { instruction: Schema.String, state: Snapshot },
  success: TabPlayerMessage,
}) {
  static readonly layer = this.toLayer(
    Effect.gen(function* () {
      const bridge = yield* AgentBridge;

      return ({ instruction, state }) =>
        bridge.ask(instruction, state).pipe(
          Effect.match({
            onSuccess: (id) => TabPlayerMessage.SucceededSendAsk({ id }),
            onFailure: () => TabPlayerMessage.FailedSendAsk(),
          }),
        );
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

const control = (value: Control) => ControlPlayer.make({ control: value });

// ---------------------------------------------------------------------------
// Subscriptions
// ---------------------------------------------------------------------------

const tempoChanges = Stream.unwrap(
  Effect.map(Effect.service(Playback), (playback) => playback.changes),
).pipe(
  Stream.map(({ rate }) => rate),
  Stream.changes,
  Stream.map((rate) => TabPlayerMessage.ChangedTempo({ rate })),
);

const fromBridge = (event: BridgeEvent): TabPlayerMessage =>
  Match.value(event).pipe(
    Match.tagsExhaustive({
      Command: ({ id, command }) => TabPlayerMessage.ReceivedAgentCommand({ id, command }),
      Ask: ({ _tag, ...update }) => TabPlayerMessage.ReceivedAskStatus(update),
      Connected: () => TabPlayerMessage.ConnectedBridge(),
    }),
  );

const bridgeMessages = bridgeEvents.pipe(Stream.map(fromBridge));

const single = new Set([
  ...Object.values(bindings.keys),
  bindings.keys.loopSelection.toUpperCase(),
]);

/** The keys the page answers to anywhere: history always, the rest unless typing or already taken. */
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

  if (bindings.undo(press) || bindings.redo(press)) {
    return message;
  }
  if (press.editable || press.ctrl || press.meta || press.alt) {
    return undefined;
  }

  return single.has(press.key) || bindings.tools.some((tool) => tool.match(press))
    ? message
    : undefined;
};

// Space also clicks a focused button on keyup; the player takes it instead.
const spaceUp = ({ key, editable }: { readonly key: string; readonly editable: boolean }) =>
  key === bindings.keys.togglePlay && !editable ? TabPlayerMessage.ReleasedSpace() : undefined;

const typingPause = () =>
  Stream.fromEffect(Effect.as(Effect.sleep("800 millis"), TabPlayerMessage.PausedTyping()));

const settle = () =>
  Stream.fromEffect(Effect.as(Effect.sleep("150 millis"), TabPlayerMessage.SettledPage()));

/** A number that changes when what an agent reads changes, to key the snapshot's Subscription on. */
const fingerprint = (model: TabPlayerModel) =>
  Hash.string(JSON.stringify([model.doc, model.tuning, model.rate]));

// ---------------------------------------------------------------------------
// Pure helpers
// ---------------------------------------------------------------------------

/** The drawing to show: the latest, or the last good one while a newer one failed or is on its way. */
const drawingOf = (result: AsyncResult.AsyncResult<Drawing, { readonly message: string }>) =>
  Option.getOrUndefined(AsyncResult.value(result));

const drawingError = (result: AsyncResult.AsyncResult<Drawing, { readonly message: string }>) =>
  AsyncResult.isFailure(result)
    ? Option.getOrUndefined(AsyncResult.error(result))?.message
    : undefined;

/** A selection survives a new drawing while its beats are still in it. */
const rangeIn = (drawing: Drawing | undefined, selected: BeatRange | null) =>
  drawing && selected && selected.to < drawing.timeline.beats.length ? selected : null;

const withLook = (model: TabPlayerModel, look: Look): TabPlayerModel => ({
  ...model,
  look,
  config: JSON.stringify(look, null, 2),
  configError: null,
});

const slid = (look: Look, slider: LookSlider, value: number): Look => {
  switch (slider) {
    case "strings":
      return withPart(look, ["strings"], { opacity: value });
    case "bars":
      return withPart(look, ["bars"], { opacity: value });
    case "rhythm":
      return withPart(look, RHYTHM, { opacity: value });
    case "measure":
      return withPart(look, ["measure"], { opacity: value });
    case "cursor":
      return withPart(look, ["cursor"], { width: value });
    case "selection":
      return withSelection(look, { opacity: value });
  }
};

const isHex = (value: string): value is `#${string}` => value.startsWith("#");

const painted = (look: Look, swatch: Swatch, color: `#${string}` | undefined): Look =>
  swatch === "selection"
    ? { ...look, selection: { ...look.selection, ...(color && { color }) } }
    : withColor(look, swatch, color);

const unpainted = (look: Look, swatch: Swatch): Look => {
  if (swatch !== "selection") {
    return withColor(look, swatch, undefined);
  }
  const { color: _, ...rest } = look.selection ?? {};

  return { ...look, selection: rest };
};

/** A request to the toast provider to show one notice, replacing the last. */
interface Notice {
  readonly _tag: "RequestedAdd";
  readonly toast: ToastData;
}

const notice = (title: string, error = false): Notice => ({
  _tag: "RequestedAdd",
  toast: { id: "notice", title, type: error ? "error" : "info", timeout: error ? 6000 : 4000 },
});

// ---------------------------------------------------------------------------
// The component
// ---------------------------------------------------------------------------

const TabPlayerDef = Html.component({
  name: "TabPlayer",
  model: TabPlayerModel,
  message: TabPlayerMessage,
  queries: {
    drawing: {
      query: DrawTab,
      debounce: "200 millis",
      args: ({ model }) =>
        model.width <= 0
          ? undefined
          : {
              score: model.doc.score,
              tuning: words(model.tuning),
              size: model.size,
              width: model.width,
              look: model.look,
              layers: model.doc.layers,
            },
    },
  },
});

type Tried = { readonly model: TabPlayerModel } | { readonly error: string };

/** Runs a change that can throw a readable error, such as a tool on a bad score. */
const tried = (run: () => TabPlayerModel): Tried => {
  try {
    return { model: run() };
  } catch (error_) {
    return { error: messageOf(error_) };
  }
};

const closedMenu: Pick<ContextMenuState, "open" | "submenu" | "query"> = {
  open: false,
  submenu: null,
  query: "",
};

export const TabPlayerNoDeps = TabPlayerDef.make({
  init: ($) => $.set(initialModel()).run(LoadFonts.make()),
  update: ($, message) => {
    const { model } = $;
    const drawing = drawingOf($.queries.drawing);
    const timeline = drawing?.timeline;
    const range = rangeIn(drawing, model.doc.selected);
    const toast = (title: string, error = false) => $.send(ToastProvider, notice(title, error));
    const attempt = (run: () => TabPlayerModel) => {
      const result = tried(run);

      return "model" in result ? $.set(result.model) : toast(result.error, true);
    };
    const choose = (selected: BeatRange | null) => $.evolve({ doc: { ...model.doc, selected } });
    const copy = (target: BeatRange) => {
      try {
        return $.run(CopyText.make({ text: format(select(parse(model.doc.score), target)) }));
      } catch (error_) {
        return toast(messageOf(error_), true);
      }
    };
    const sendAsk = (instruction: string) =>
      $.evolve({ ask: { id: "", status: "sending" }, asking: false, askText: "" }).run(
        SendAsk.make({ instruction, state: snapshot(model) }),
      );
    const history = (next: TabPlayerModel | undefined) => (next ? $.set(next) : $);
    const look = (next: Look) => $.set(withLook(model, next));
    const loopOver = (target: BeatRange | null) =>
      timeline && target ? $.run(control(Control.SetLoop({ loop: spanOf(timeline, target) }))) : $;
    const playFrom = (target: BeatRange | null) =>
      timeline && target
        ? $.run(control(Control.PlayFrom({ time: spanOf(timeline, target)[0] })))
        : $;
    const perform = (intent: Intent, target: BeatRange | null) => {
      switch (intent._tag) {
        case "PlayFromHere":
          return playFrom(target);
        case "LoopSelection":
          return loopOver(target);
        case "RunTool":
          return attempt(() => withTool(model, intent.id));
        case "AddLayer":
          return target ? $.set(withLayer(model, intent.id, target)) : $;
        case "Copy":
          return target ? copy(target) : $;
        case "Ask":
          return $.evolve({ asking: true, askText: "" });
        case "Undo":
          return history(undone(model));
        case "Redo":
          return history(redone(model));
        case "Clear":
          return choose(null);
      }
    };
    const pressed = (press: KeyPress) => {
      if (bindings.undo(press)) {
        return history(undone(model));
      }
      if (bindings.redo(press)) {
        return history(redone(model));
      }
      const shortcut = bindings.tools.find((tool) => tool.match(press));

      if (shortcut) {
        return range ? attempt(() => withTool(model, shortcut.id)) : model;
      }
      const { keys } = bindings;

      switch (press.key.toLowerCase()) {
        case keys.togglePlay:
          return $.run(control(Control.Toggle()));
        case keys.stepForward.toLowerCase():
          return $.run(control(Control.Step({ by: 1 })));
        case keys.stepBack.toLowerCase():
          return $.run(control(Control.Step({ by: -1 })));
        case keys.clearSelection.toLowerCase():
          return choose(null);
        case keys.loopSelection:
          return loopOver(range);
        case keys.loopStart:
          return $.run(control(Control.LoopFromHere()));
        case keys.loopEnd:
          return $.run(control(Control.LoopToHere()));
        default:
          return model;
      }
    };
    const agent = (id: string, command: AgentCommand) => {
      const result = tried(() => applyAgentCommand(model, command));

      return "model" in result
        ? $.set(result.model).run(
            AckAgentCommand.make({ ack: { id, state: snapshot(result.model) } }),
          )
        : $.run(AckAgentCommand.make({ ack: { id, error: result.error } }));
    };
    const askStatus = ({ id, status, message: said }: AskUpdate) => {
      if (!model.ask || id !== model.ask.id || status === "waiting") {
        return model;
      }
      if (status === "working") {
        return $.evolve({ ask: { id, status: "working" } });
      }
      const fallback = status === "done" ? "The agent is done." : "The agent could not do it.";

      return $.evolve({ ask: null }).send(
        ToastProvider,
        notice(said !== undefined && said !== "" ? said : fallback, status === "failed"),
      );
    };

    return TabPlayerMessage.match(message, {
      CompletedLoadFonts: () => $.evolve({ fonts: true }),
      ResizedFrame: ({ width }) => $.evolve({ width }),
      DrewTab: () => $.evolve({ drawn: true }),
      DraggedSelection: ({ range: dragged }) => choose(dragged),
      ContextClickedTab: ({ range: target }) =>
        target
          ? $.evolve({ doc: { ...model.doc, selected: target }, menu: { ...model.menu, target } })
          : $.evolve({ menu: { ...model.menu, ...closedMenu } }),
      ChangedTempo: ({ rate }) => $.evolve({ rate }),
      PressedKey: (press) => pressed(press),
      ReleasedSpace: () => model,
      ClickedLoopSelection: () => loopOver(range),
      ClickedPlaySelection: () => playFrom(range),
      ClickedCopySelection: () => (range ? copy(range) : model),
      ClickedClearSelection: () => choose(null),
      ClickedAskAgent: () => $.evolve({ asking: true, askText: "" }),
      UpdatedAskText: ({ text: typed }) => $.evolve({ askText: typed }),
      PressedAskKey: ({ key }) =>
        key === "Escape"
          ? $.evolve({ asking: false })
          : model.askText.trim() === ""
            ? model
            : sendAsk(model.askText.trim()),
      BlurredAskField: () => (model.askText === "" ? $.evolve({ asking: false }) : model),
      RequestedOpenToolsMenu: () => $.evolve({ popup: "tools" }),
      RequestedCloseToolsMenu: () => (model.popup === "tools" ? $.evolve({ popup: null }) : model),
      PickedToolsMenuItem: ({ value }) =>
        attempt(() => withTool(model, value)).evolve({ popup: null }),
      RequestedOpenHighlightMenu: () => $.evolve({ popup: "highlight" }),
      RequestedCloseHighlightMenu: () =>
        model.popup === "highlight" ? $.evolve({ popup: null }) : model,
      PickedHighlightMenuItem: ({ value }) =>
        range
          ? $.set({ ...withLayer(model, value, range), popup: null })
          : $.evolve({ popup: null }),
      AdjustedSizeChip: ({ value }) => $.evolve({ size: value }),
      RequestedOpenTuningPopover: () => $.evolve({ popup: "tuning" }),
      RequestedCloseTuningPopover: () =>
        model.popup === "tuning" ? $.evolve({ popup: null }) : model,
      ClickedTuningPreset: ({ notes }) => $.evolve({ tuning: notes, popup: null }),
      UpdatedCustomTuning: ({ text: typed }) => $.evolve({ tuning: typed }),
      PressedCustomTuningKey: () => $.evolve({ popup: null }),
      RequestedOpenLookPopover: () => $.evolve({ popup: "look" }),
      RequestedCloseLookPopover: () => (model.popup === "look" ? $.evolve({ popup: null }) : model),
      MovedLookSlider: ({ slider, value }) => look(slid(model.look, slider, value)),
      PickedSwatchColor: ({ swatch, color }) =>
        isHex(color) ? look(painted(model.look, swatch, color)) : model,
      ClickedResetSwatch: ({ swatch }) => look(unpainted(model.look, swatch)),
      ClickedAddLayer: ({ id }) => $.set(withLayer(model, id, "all")),
      ClickedRemoveLayer: ({ index }) =>
        $.set(changed(model, { layers: model.doc.layers.filter((_, i) => i !== index) })),
      ClickedConfigFold: () => $.evolve({ configOpen: !model.configOpen }),
      UpdatedConfig: ({ text: typed }) => {
        try {
          return $.evolve({ config: typed, look: parseLook(typed), configError: null });
        } catch (error_) {
          return $.evolve({ config: typed, configError: messageOf(error_) });
        }
      },
      RequestedOpenScorePopover: () => $.evolve({ popup: "score" }),
      RequestedCloseScorePopover: () =>
        model.popup === "score" ? $.evolve({ popup: null }) : model,
      UpdatedScore: ({ text: typed }) => $.set(changed(model, { score: typed }, true)),
      PausedTyping: () => $.evolve({ history: { ...model.history, typing: false } }),
      RequestedOpenContextMenu: () =>
        $.evolve({ menu: { ...model.menu, open: true, submenu: null, query: "" } }),
      RequestedCloseContextMenu: () => $.evolve({ menu: { ...model.menu, ...closedMenu } }),
      PickedContextMenuItem: ({ value }) => {
        const target = model.menu.target ?? range;
        const query = model.menu.query.trim();
        const intent = actionOf(menuActions(model), value)?.intent;
        const step =
          value === ASK_TYPED && query !== ""
            ? sendAsk(query)
            : intent
              ? perform(intent, target)
              : $;

        return step.evolve({ menu: { ...model.menu, ...closedMenu } });
      },
      RequestedOpenContextSubmenu: ({ id }) => $.evolve({ menu: { ...model.menu, submenu: id } }),
      RequestedCloseContextSubmenu: ({ id }) =>
        model.menu.submenu === id ? $.evolve({ menu: { ...model.menu, submenu: null } }) : model,
      RequestedContextMenuQuery: ({ query }) =>
        $.evolve({ menu: { ...model.menu, query, submenu: null } }),
      ConnectedBridge: () => $.run(PostState.make({ state: snapshot(model) })),
      ReceivedAgentCommand: ({ id, command }) => agent(id, command),
      ReceivedAskStatus: ({ _tag, ...update }) => askStatus(update),
      SettledPage: () => $.run(PostState.make({ state: snapshot(model) })),
      SucceededSendAsk: ({ id }) => $.evolve({ ask: { id, status: "waiting" } }),
      FailedSendAsk: () =>
        $.evolve({ ask: null }).send(
          ToastProvider,
          notice("The agent bridge is not reachable.", true),
        ),
      SucceededCopyText: () => toast("Copied"),
      FailedCopyText: () => toast("Could not copy", true),
    });
  },
  subscriptions: ({ model }) => [
    HtmlSubscription.onDocument("keydown", keyMessage, { preventDefault: true }),
    HtmlSubscription.onDocument("keyup", spaceUp, { preventDefault: true }),
    Subscription.make("tempo", tempoChanges),
    bridged() && Subscription.make("bridge", bridgeMessages),
    bridged() && Subscription.make("snapshot", fingerprint(model), settle),
    model.history.typing && Subscription.make("typing", model.history.keystrokes, typingPause),
  ],
  view: (h, model) => {
    const drawing = drawingOf(h.queries.drawing);
    const timeline = drawing?.timeline;
    const range = rangeIn(drawing, model.doc.selected);
    const error = drawingError(h.queries.drawing);

    return h.div.class("app", drawing && model.drawn && model.fonts ? "ready" : "loading").children(
      TransportBar(h, {
        props: {
          measures: timeline
            ? timeline.measures.map(({ index, start, end }) => ({ index, start, end }))
            : [],
          selection: timeline && range ? spanOf(timeline, range) : null,
        },
        slots: {
          selection: timeline && range && SelectionBar(h, { model, timeline, range }),
          size: ValueChip(h, {
            key: "size",
            props: { label: "Size", unit: "size", value: model.size, min: 9, max: 20 },
            onEmit: { Adjusted: ({ value }) => TabPlayerMessage.AdjustedSizeChip({ value }) },
          }),
          settings: Settings(h, { model, timeline, error }),
        },
      }),
      h.main
        .onMount(
          MeasureFrame().pipe(Mount.map((width) => TabPlayerMessage.ResizedFrame({ width }))),
        )
        .children(TabMenu(h, { model, drawing, range })),
    );
  },
});

export const TabPlayer = TabPlayerNoDeps.pipe(
  Component.provide(
    Layer.mergeAll(PostState.layer, AckAgentCommand.layer, SendAsk.layer).pipe(
      Layer.provide(AgentBridge.layer),
    ),
  ),
);
