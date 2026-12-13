import { Command, Component, Mount, Subscription } from "@effect/ui";
import { Html, HtmlSubscription } from "@effect/ui/html";
import { ToastProvider } from "@effect/ui-kit";
import type { ToastData } from "@effect/ui-kit/Toast";
import { format, parse, select, spanOf } from "@svjeez/tab";
import type { BeatRange } from "@svjeez/tab";
import { Effect, Hash, Layer, Match, Option, Queue, Result, Schema, Stream } from "effect";
import { AsyncResult } from "effect/reactivity";
import { applyAgentCommand, withTool } from "../agent/apply.ts";
import { AgentBridge, bridgeEvents } from "../agent/bridge.ts";
import { Ack, Snapshot } from "../agent/protocol.ts";
import { snapshot } from "../agent/snapshot.ts";
import { IndexBar, SelectionStrip } from "../bar/IndexBar.ts";
import { InstrumentDeck } from "../bar/InstrumentDeck.ts";
import { fromTab } from "../doc/errors.ts";
import type { EditError } from "../doc/errors.ts";
import { Hex, parseLook, RHYTHM, withColor, withPart } from "../doc/look.ts";
import type { Look } from "../doc/look.ts";
import { LONG_SONG, SONG, words } from "../doc/score.ts";
import type { Intent } from "../menu/actions.ts";
import { ASK_TYPED, menuActions, TabMenu } from "../menu/TabMenu.ts";
import { DrawTab } from "../queries/DrawTab.ts";
import { bindings } from "../stage/bindings.ts";
import type { KeyPress } from "../stage/bindings.ts";
import { Control, ControlPlayer, Playback } from "../stage/playback.ts";
import { MeasureFrame } from "../stage/Stage.ts";
import {
  changed,
  initialModel,
  redone,
  TabPlayerMessage,
  TabPlayerModel,
  undone,
} from "./state.ts";
import type { ContextMenuState } from "./state.ts";

// ---------------------------------------------------------------------------
// Commands
// ---------------------------------------------------------------------------

/** Waits for the page's font, so typography resolves cleanly. */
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

// ---------------------------------------------------------------------------
// Subscriptions
// ---------------------------------------------------------------------------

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

const noop = () => {};

const systemColorSchemeStream = Stream.callback<TabPlayerMessage>((queue) => {
  const onChange = (event: MediaQueryListEvent) => {
    Queue.offerUnsafe(queue, TabPlayerMessage.SystemThemeChanged({ dark: event.matches }));
  };

  return Effect.acquireRelease(
    Effect.sync(() => {
      if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
        return noop;
      }
      const media = window.matchMedia("(prefers-color-scheme: dark)");
      media.addEventListener("change", onChange);

      return () => media.removeEventListener("change", onChange);
    }),
    (stop) => Effect.sync(stop),
  );
});

// ---------------------------------------------------------------------------
// Pure helpers
// ---------------------------------------------------------------------------

interface Notice {
  readonly _tag: "RequestedAdd";
  readonly toast: ToastData;
}

const notice = (title: string, error = false): Notice => ({
  _tag: "RequestedAdd",
  toast: { id: "notice", title, type: error ? "error" : "info", timeout: error ? 6000 : 4000 },
});

const drawArgs = (model: TabPlayerModel, score: string) =>
  model.width <= 0
    ? undefined
    : {
        score,
        tuning: words(model.tuning),
        layers: model.doc.layers,
      };

const INK_ORDER = ["harmonic", "scale", "clean"] as const;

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
      args: ({ model }) =>
        drawArgs(
          model,
          model.history.typing
            ? (model.history.past.at(-1)?.score ?? model.doc.score)
            : model.doc.score,
        ),
    },
    typed: {
      query: DrawTab,
      debounce: "200 millis",
      args: ({ model }) => (model.history.typing ? drawArgs(model, model.doc.score) : undefined),
    },
  },
});

const closedMenu: Pick<ContextMenuState, "open" | "submenu" | "query"> = {
  open: false,
  submenu: null,
  query: "",
};

export const TabPlayerNoDeps = TabPlayerDef.make({
  init: ($) => $.set(initialModel()).run(LoadFonts.make()),
  update: ($, message) => {
    const { model } = $;
    const drawing = Option.getOrUndefined(
      Option.orElse(AsyncResult.value($.queries.typed), () => AsyncResult.value($.queries.drawing)),
    );
    const timeline = drawing?.timeline;
    const range =
      drawing && model.doc.selected && model.doc.selected.to < drawing.timeline.beats.length
        ? model.doc.selected
        : null;
    const attempt = (result: Result.Result<TabPlayerModel, EditError>) =>
      Result.match(result, {
        onSuccess: (next) => $.set(next),
        onFailure: ({ message: msg }) => $.send(ToastProvider, notice(msg, true)),
      });
    const copy = (target: BeatRange) =>
      Result.match(
        fromTab(() => format(select(parse(model.doc.score), target))),
        {
          onSuccess: (text) => $.run(CopyText.make({ text })),
          onFailure: ({ message: msg }) => $.send(ToastProvider, notice(msg, true)),
        },
      );
    const sendAsk = (instruction: string) =>
      $.evolve({ ask: { id: "", status: "sending" }, asking: false, askText: "" }).run(
        SendAsk.make({ instruction, state: snapshot(model) }),
      );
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
    const perform = (intent: Intent, target: BeatRange | null) => {
      switch (intent._tag) {
        case "PlayFromHere":
          return playFrom(target);
        case "LoopSelection":
          return loopOver(target);
        case "RunTool":
          return attempt(withTool(model, intent.id));
        case "AddLayer":
          return target
            ? $.set(
                changed(model, { layers: [...model.doc.layers, { id: intent.id, range: target }] }),
              )
            : $;
        case "Copy":
          return target ? copy(target) : $;
        case "Ask":
          return $.evolve({ asking: true, askText: "" });
        case "Undo":
        case "Redo": {
          const next = intent._tag === "Undo" ? undone(model) : redone(model);

          return next ? $.set(next) : $;
        }
        case "Clear":
          return $.evolve({ doc: { ...model.doc, selected: null } });
      }
    };

    return TabPlayerMessage.match(message, {
      CompletedLoadFonts: () => $.evolve({ fonts: true }),
      ResizedFrame: ({ width, height }) => $.evolve({ width, height }),
      DrewTab: () => $.evolve({ drawn: true }),
      DraggedSelection: ({ range: dragged }) =>
        $.evolve({ doc: { ...model.doc, selected: dragged } }),
      ContextClickedTab: ({ range: target }) =>
        target
          ? $.evolve({ doc: { ...model.doc, selected: target }, menu: { ...model.menu, target } })
          : $.evolve({ menu: { ...model.menu, ...closedMenu } }),
      ChangedTempo: ({ rate }) => $.evolve({ rate }),
      SelectedInkMode: ({ mode }) => $.evolve({ inkMode: mode }),
      CycledInkMode: () => {
        const idx = INK_ORDER.indexOf(model.inkMode);

        return $.evolve({ inkMode: INK_ORDER[(idx + 1) % INK_ORDER.length] ?? "harmonic" });
      },
      SelectedPalette: ({ palette }) => $.evolve({ palette, paletteLocked: true }),
      SystemThemeChanged: ({ dark }) =>
        model.paletteLocked ? model : $.evolve({ palette: dark ? "obsidian" : "archival" }),
      ToggledMute: () => $.evolve({ muted: !model.muted }),
      LoadedPresetScore: ({ preset }) =>
        $.set({
          ...changed(model, {
            score: preset === "short" ? SONG : LONG_SONG,
            selected: null,
          }),
          popup: null,
        }).run(ControlPlayer.make({ control: Control.Seek({ time: 0 }) })),
      PressedKey: (press) => {
        if (bindings.undo(press) || bindings.redo(press)) {
          const next = bindings.undo(press) ? undone(model) : redone(model);

          return next ? $.set(next) : $;
        }
        const shortcut = bindings.tools.find((tool) => tool.match(press));

        if (shortcut) {
          return range ? attempt(withTool(model, shortcut.id)) : model;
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
            return $.evolve({ doc: { ...model.doc, selected: null } });
          case keys.loopSelection:
            return loopOver(range);
          case keys.loopStart:
            return $.run(ControlPlayer.make({ control: Control.LoopFromHere() }));
          case keys.loopEnd:
            return $.run(ControlPlayer.make({ control: Control.LoopToHere() }));
          default:
            return model;
        }
      },
      ReleasedSpace: () => model,
      ClickedLoopSelection: () => loopOver(range),
      ClickedPlaySelection: () => playFrom(range),
      ClickedCopySelection: () => (range ? copy(range) : model),
      ClickedClearSelection: () => $.evolve({ doc: { ...model.doc, selected: null } }),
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
      PickedToolsMenuItem: ({ value }) => attempt(withTool(model, value)).evolve({ popup: null }),
      RequestedOpenHighlightMenu: () => $.evolve({ popup: "highlight" }),
      RequestedCloseHighlightMenu: () =>
        model.popup === "highlight" ? $.evolve({ popup: null }) : model,
      PickedHighlightMenuItem: ({ value }) =>
        range
          ? $.set({
              ...changed(model, { layers: [...model.doc.layers, { id: value, range }] }),
              popup: null,
            })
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
      UpdatedConfig: ({ text: typed }) =>
        Result.match(parseLook(typed), {
          onSuccess: (next) => $.evolve({ config: typed, look: next, configError: null }),
          onFailure: ({ message: msg }) => $.evolve({ config: typed, configError: msg }),
        }),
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
        const actions = menuActions(model);
        const intent = (
          actions.find((action) => action.id === value) ??
          actions.flatMap((action) => action.children ?? []).find((action) => action.id === value)
        )?.intent;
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
      ReceivedAgentCommand: ({ id, command }) =>
        Result.match(applyAgentCommand(model, command), {
          onSuccess: (next) =>
            $.set(next).run(AckAgentCommand.make({ ack: { id, state: snapshot(next) } })),
          onFailure: ({ message: msg }) => $.run(AckAgentCommand.make({ ack: { id, error: msg } })),
        }),
      ReceivedAskStatus: ({ id, status, message: said }) => {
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
      },
      SettledPage: () => $.run(PostState.make({ state: snapshot(model) })),
      SucceededSendAsk: ({ id }) => $.evolve({ ask: { id, status: "waiting" } }),
      FailedSendAsk: () =>
        $.evolve({ ask: null }).send(
          ToastProvider,
          notice("The agent bridge is not reachable.", true),
        ),
      SucceededCopyText: () => $.send(ToastProvider, notice("Copied")),
      FailedCopyText: () => $.send(ToastProvider, notice("Could not copy", true)),
    });
  },
  subscriptions: ({ model }) => [
    HtmlSubscription.onDocument("keydown", keyMessage, { preventDefault: true }),
    HtmlSubscription.onDocument(
      "keyup",
      ({ key, editable }) =>
        key === bindings.keys.togglePlay && !editable
          ? TabPlayerMessage.ReleasedSpace()
          : undefined,
      { preventDefault: true },
    ),
    Subscription.make("system-theme", systemColorSchemeStream),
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
    import.meta.hot !== undefined &&
      Subscription.make(
        "snapshot",
        Hash.string(JSON.stringify([model.doc, model.tuning, model.rate])),
        () =>
          Stream.fromEffect(Effect.as(Effect.sleep("150 millis"), TabPlayerMessage.SettledPage())),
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
      .class("app", drawing ? "ready" : "loading")
      .attr("data-palette", model.palette)
      .children(
        h.div.class("shell").children(
          IndexBar(h, { model, drawing, error }),
          h.main
            .class("instrument")
            .attr("data-palette", model.palette)
            .children(
              h.div
                .class("loom-host")
                .onMount(
                  MeasureFrame().pipe(
                    Mount.map(({ width, height }) =>
                      TabPlayerMessage.ResizedFrame({ width, height }),
                    ),
                  ),
                )
                .children(TabMenu(h, { model, drawing, range })),
              timeline && SelectionStrip(h, { model, timeline, range }),
              InstrumentDeck(h, {
                props: {
                  chapters: drawing
                    ? drawing.chapters.map(({ name, measure, start, end }) => ({
                        name,
                        measure,
                        start,
                        end,
                      }))
                    : [],
                  measures: timeline
                    ? timeline.measures.map(({ index, start, end }) => ({ index, start, end }))
                    : [],
                  selection: timeline && range ? spanOf(timeline, range) : null,
                  mode: model.inkMode,
                  muted: model.muted,
                },
                onEmit: {
                  ToggledMute: () => TabPlayerMessage.ToggledMute(),
                  CycledInkMode: () => TabPlayerMessage.CycledInkMode(),
                },
              }),
            ),
        ),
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
