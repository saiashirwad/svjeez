import { Command, Component, Mount, Subscription } from "@effect/ui";
import { Html, HtmlSubscription } from "@effect/ui/html";
import { ToastProvider } from "@effect/ui-kit";
import type { ToastData } from "@effect/ui-kit/Toast";
import { format, parse, tuningPitches } from "@svjeez/tab";
import type { BeatRange } from "@svjeez/tab";
import { Effect, Hash, Option, Result, Schema, Stream } from "effect";
import { AsyncResult } from "effect/reactivity";
import { tuningNames } from "../../model/fret.ts";
import { describe } from "../../model/log.ts";
import type { Op } from "../../model/ops.ts";
import { lengthOfMeasure, resolveSpan, spanOfMeasures } from "../../model/piece.ts";
import type { TakeId } from "../../model/passage.ts";
import type { Span } from "../../model/piece.ts";
import type { ClientMessage } from "../../model/protocol.ts";
import { formatText } from "../../model/text.ts";
import type { SoundSettings } from "../../model/sound.ts";
import { presetOf, withPreset, withSource } from "../audio/settings.ts";
import { ApplySound, PlayPhrase, PlayVamp, storedSound } from "../audio/Sound.ts";
import { chordAt, vampAfter } from "../audio/vamp.ts";
import { SelectionBar } from "../bar/SelectionBar.ts";
import { SyncIndicator } from "../bar/SyncIndicator.ts";
import { Takes } from "../bar/Takes.ts";
import { Agent, CONNECT_AGENT } from "../side/Agent.ts";
import { AgentConnect } from "../side/AgentConnect.ts";
import { Display } from "../side/Display.ts";
import { keepSidebar, storedSidebar } from "../side/persist.ts";
import { Practice } from "../side/Practice.ts";
import { Sidebar } from "../side/Sidebar.ts";
import { TransportBar } from "../bar/TransportBar.ts";
import { VampChip } from "../bar/VampChip.ts";
import { Connection, SendMessage, SubmitOps } from "../connection/Connection.ts";
import type { EditRefused } from "../doc/errors.ts";
import { Hex, parseLook, RHYTHM, withColor, withPart } from "../doc/look.ts";
import type { Look } from "../doc/look.ts";
import { words } from "../doc/score.ts";
import {
  beatsOfSpan,
  drawnOf,
  overlaps,
  secondsOfSpan,
  spanLabel,
  spanOfBeats,
} from "../doc/spans.ts";
import type { Intent } from "../menu/actions.ts";
import { ASK_TYPED, menuActions, TabMenu } from "../menu/TabMenu.ts";
import { Drills } from "../practice/Drills.ts";
import { DrawTab } from "../queries/DrawTab.ts";
import { tools } from "../registry.ts";
import { bindings } from "../stage/bindings.ts";
import type { KeyPress } from "../stage/bindings.ts";
import { Control, ControlPlayer, Playback, VampAtCursor } from "../stage/playback.ts";
import { MeasureFrame } from "../stage/Stage.ts";
import { Harmony, harmonyMeasure, harmonyOf } from "../side/Harmony.ts";
import { analysed } from "../study/analysis.ts";
import { momentsOf } from "../study/harmony.ts";
import { Study, STUDY_SIZE, STUDY_SIZE_SHORT, STUDY_WIDTH } from "../study/Study.ts";
import { roomOf } from "../study/StudyDegrees.ts";
import { bracketRoomOf, positionsRoomOf } from "../study/StudyShapes.ts";
import { shapesOf } from "../study/shapes.ts";
import { Chart } from "./Chart.ts";
import { auditionOf, textGesture, toolGesture } from "./edit.ts";
import {
  initialModel,
  isNarrow,
  NOTE_LABELS,
  PLAIN_STUDY,
  SIDEBAR_WIDTH,
  TabPlayerMessage,
  TabPlayerModel,
} from "./state.ts";
import type { ContextMenuState } from "./state.ts";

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

/** Reads the sidebar the page was left with: open or folded, how wide, and its tab. */
export const RestoreSidebar = Command.make("RestoreSidebar", {}, () =>
  Effect.map(storedSidebar, (side) => TabPlayerMessage.RestoredSidebar({ side })),
);

/** Reads the mix the page was left with. */
export const RestoreSound = Command.make("RestoreSound", {}, () =>
  Effect.map(storedSound, (sound) => TabPlayerMessage.RestoredSound({ sound })),
);

const CopyText = Command.make("CopyText", { args: { text: Schema.String } }, ({ text: copied }) =>
  Effect.tryPromise(() => navigator.clipboard.writeText(copied)).pipe(
    Effect.match({
      onSuccess: () => TabPlayerMessage.SucceededCopyText(),
      onFailure: () => TabPlayerMessage.FailedCopyText(),
    }),
  ),
);

/** Copies the command that connects an agent; where the clipboard is refused, selects it to copy by hand. */
const CopyConnect = Command.make("CopyConnect", {}, () =>
  Effect.tryPromise(() => navigator.clipboard.writeText(CONNECT_AGENT)).pipe(
    Effect.as(TabPlayerMessage.SucceededCopyText()),
    Effect.catch(() =>
      Effect.sync(() => {
        const code = document.querySelector(".connect code");

        if (code) {
          getSelection()?.selectAllChildren(code);
        }

        return Component.noop;
      }),
    ),
  ),
);

/** Reads the measures the address names, such as #m3 or #m3-5, so a reload opens the study view again. */
export const ReadStudyAddress = Command.make("ReadStudyAddress", {}, () =>
  Effect.sync(() => {
    const [, first, last] = /^#m(\d+)(?:-(\d+))?$/.exec(location.hash) ?? [];

    return first === undefined
      ? Component.noop
      : TabPlayerMessage.ReadStudyAddress({
          from: Number(first) - 1,
          to: Number(last ?? first) - 1,
        });
  }),
);

/** Puts the study view's measures in the address, or takes them out for an empty one, without a new history entry. */
export const WriteStudyAddress = Command.make(
  "WriteStudyAddress",
  { args: { hash: Schema.String } },
  ({ hash }) =>
    Effect.sync(() =>
      history.replaceState(null, "", `${location.pathname}${location.search}${hash}`),
    ).pipe(Effect.as(Component.noop)),
);

// ---------------------------------------------------------------------------
// Keys
// ---------------------------------------------------------------------------

// The fretboard's key is the toggle's own, which hears it in its own handler, so the page leaves it alone.
const single = new Set([
  ...Object.values(bindings.keys).filter((each) => each !== bindings.keys.fretboard),
  bindings.keys.loopSelection.toUpperCase(),
  bindings.keys.practice.toUpperCase(),
  bindings.keys.vamp.toUpperCase(),
]);

/**
 * The keys the page answers to anywhere: the History panel and the command bar always; the rest unless typing or
 * already taken. Undo and redo are the page's too, but only outside a field, so ⌘Z there takes back typing instead of
 * the piece's last edit. Backspace only while a take is auditioned, and Enter while one is or a passage is selected
 * (it opens the study view), so they keep their usual jobs.
 */
export const keyMessage =
  (auditioning: boolean, selecting: boolean) =>
  (press: KeyPress & { readonly editable: boolean; readonly defaultPrevented: boolean }) => {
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

    if (bindings.history(press) || bindings.commandBar(press)) {
      return message;
    }
    if (bindings.undo(press) || bindings.redo(press)) {
      return press.editable ? undefined : message;
    }
    if (press.editable || press.ctrl || press.meta || press.alt) {
      return undefined;
    }
    // P opens the drills, which are in the Practice tab: the page shows it first.
    if (bindings.practicePanel(press)) {
      return message;
    }
    const takeKey =
      (press.key === bindings.keys.keepTake && !selecting) ||
      press.key === bindings.keys.discardTake;

    return (single.has(press.key) && (!takeKey || auditioning)) ||
      bindings.tools.some((tool) => tool.match(press))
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

/**
 * What the page shows: the piece, or with a take auditioned, the piece with the take in place and where it sits.
 * Nothing until the piece arrives.
 */
const shownOf = (model: TabPlayerModel) => {
  const { piece } = model;
  const take =
    model.audition === null ? undefined : model.takes.find((t) => t.id === model.audition);
  const audition = piece && take ? Result.getOrUndefined(auditionOf(piece, take)) : undefined;

  return piece ? { piece: audition?.piece ?? piece, audition: audition?.span } : undefined;
};

/** The passage's takes: those whose span shares a measure with the selection. */
const takesFor = (model: TabPlayerModel) => {
  const { piece, selected } = model;

  return piece && selected
    ? model.takes.filter((take) => overlaps(piece, take.span, selected))
    : [];
};

// ---------------------------------------------------------------------------
// The component
// ---------------------------------------------------------------------------

/** Seconds past a measure's start that the study view seeks to, so rounding never leaves the cursor in the measure before. */
const ENTER = 0.01;

/** The sidebar folded to its rail is this wide. */
const RAIL = 44;

const TabPlayerDef = Html.component({
  name: "TabPlayer",
  props: Schema.Struct({
    /** The piece in the address. */
    pieceId: Schema.String,
  }),
  model: TabPlayerModel,
  message: TabPlayerMessage,
  slots: ["lead", "tail"],
  queries: {
    /** The study view's measures, drawn on their own and larger. */
    study: {
      query: DrawTab,
      args: ({ model }) => {
        const shown = shownOf(model);
        const drawn = shown && model.width > 0 && drawnOf(shown.piece);
        const resolved = drawn && model.study && resolveSpan(drawn.line, model.study);
        const parsed = drawn && Result.try(() => parse(drawn.score));

        if (!drawn || !resolved || resolved === "orphaned" || !parsed || Result.isFailure(parsed)) {
          return undefined;
        }
        const { from, to } = resolved.measures;

        return {
          score: format({ measures: parsed.success.measures.slice(from, to + 1) }),
          tuning: drawn.tuning,
          bpm: drawn.bpm,
          size: (globalThis.innerHeight ?? 900) <= 800 ? STUDY_SIZE_SHORT : STUDY_SIZE,
          width: STUDY_WIDTH,
          look: model.look,
          layers: [],
          fill: true,
          firstMeasure: from,
          roomBelow: roomOf(
            momentsOf(parsed.success, drawn.tuning).filter(
              ({ measure }) => measure >= from && measure <= to,
            ),
          ),
          roomAbove: bracketRoomOf(
            shapesOf(
              momentsOf(parsed.success, drawn.tuning)
                .filter(({ measure }) => measure >= from && measure <= to)
                .flatMap(({ notes }) => notes),
            ),
          ),
        };
      },
    },
    drawing: {
      query: DrawTab,
      args: ({ model }) => {
        const shown = shownOf(model);

        if (!shown || model.width <= 0) {
          return undefined;
        }
        const drawn = drawnOf(shown.piece);

        return {
          score: drawn.score,
          tuning: drawn.tuning,
          bpm: drawn.bpm,
          size: model.size,
          width: model.width,
          look: model.look,
          fill: false,
          firstMeasure: 0,
          roomBelow: 0,
          roomAbove: positionsRoomOf(model.layers),
          layers: model.layers.flatMap(({ id, span }) => {
            const range = span === "all" ? ("all" as const) : beatsOfSpan(shown.piece, span);

            return range ? [{ id, range }] : [];
          }),
        };
      },
    },
  },
});

const closedMenu: Pick<ContextMenuState, "open" | "query"> = {
  open: false,
  query: "",
};

/**
 * The player: the piece drawn, played and edited, with its passage (the selection), takes, drills, history and the
 * thread with agents. The piece and everything kept next to it come from the server through `Connection`.
 */
export const TabPlayer = TabPlayerDef.make({
  init: ($) =>
    $.set(initialModel($.props.pieceId))
      .run(LoadFonts.make())
      .run(RestoreSound.make())
      .run(RestoreSidebar.make()),
  update: ($, message) => {
    const { model } = $;
    const { piece, selected } = model;
    const shown = shownOf(model);
    const range = piece && selected ? (beatsOfSpan(piece, selected) ?? null) : null;
    const toast = (title: string, error = false) => $.send(ToastProvider, notice(title, error));
    // A gesture's ops go to the server, and show at once; a take on audition is looked at, not edited.
    const submit = (label: string, ops: ReadonlyArray<Op>) =>
      model.audition !== null
        ? toast("Keep the take or press Esc, then edit")
        : ops.length === 0
          ? toast("No change")
          : $.run(SubmitOps.make({ label, ops }));
    const attempt = (
      gesture: Result.Result<{ label: string; ops: ReadonlyArray<Op> }, EditRefused>,
    ) =>
      Result.match(gesture, {
        onSuccess: ({ label, ops }) => submit(label, ops),
        onFailure: ({ message: why }) => toast(why, true),
      });
    // What only the server can do waits for it.
    const send = (outgoing: ClientMessage) =>
      model.online
        ? $.run(SendMessage.make({ message: outgoing }))
        : toast("Offline: that needs the server", true);
    const runTool = (id: string) => {
      const tool = tools.find((each) => each.id === id);

      return !piece || !selected
        ? $
        : !tool
          ? toast(`No tool "${id}"`, true)
          : attempt(toolGesture(piece, selected, tool));
    };
    const look = (next: Look) =>
      $.set({ ...model, look: next, config: JSON.stringify(next, null, 2), configError: null });
    const loopOver = (span: Span | null) => {
      const seconds = shown && span ? secondsOfSpan(shown.piece, span) : undefined;

      return seconds
        ? $.evolve({ loop: span }).run(
            ControlPlayer.make({ control: Control.SetLoop({ loop: seconds }) }),
          )
        : $;
    };
    const playFrom = (span: Span | null) => {
      const seconds = shown && span ? secondsOfSpan(shown.piece, span) : undefined;

      return seconds
        ? $.run(ControlPlayer.make({ control: Control.PlayFrom({ time: seconds[0] }) }))
        : $;
    };
    const copy = (span: Span | null) => {
      const text = piece && formatText(piece, span ?? undefined);

      return text === undefined || text === null ? $ : $.run(CopyText.make({ text }));
    };
    // Auditioning a take: it shows and loops in place of its span, from its start.
    const audition = (id: TakeId | null, patch: Partial<TabPlayerModel> = {}) => {
      const take = id === null ? undefined : model.takes.find((each) => each.id === id);
      const placed = piece && take ? auditionOf(piece, take) : undefined;

      if (!take || !placed) {
        return $;
      }
      if (Result.isFailure(placed)) {
        return toast(placed.failure.message, true);
      }
      const seconds = secondsOfSpan(placed.success.piece, placed.success.span);

      return $.evolve({ ...patch, audition: take.id })
        .run(ControlPlayer.make({ control: Control.SetLoop({ loop: seconds ?? null }) }))
        .run(ControlPlayer.make({ control: Control.PlayFrom({ time: seconds?.[0] ?? 0 }) }));
    };
    // Back to the piece: the loop is the page's again.
    const endAudition = () => {
      const seconds = piece && model.loop ? secondsOfSpan(piece, model.loop) : undefined;

      return $.evolve({ audition: null }).run(
        ControlPlayer.make({ control: Control.SetLoop({ loop: seconds ?? null }) }),
      );
    };
    const cycle = (by: number) => {
      const takes = takesFor(model);
      const at = takes.findIndex((take) => take.id === model.audition);
      const next = takes[(at + by + takes.length + (at === -1 && by < 0 ? 1 : 0)) % takes.length];

      return next ? audition(next.id) : $;
    };
    const keep = () =>
      model.audition === null
        ? model
        : send({
            _tag: "KeepTake",
            opId: crypto.randomUUID(),
            group: crypto.randomUUID(),
            take: model.audition,
          }).evolve({
            audition: null,
          });
    const discard = (take: TakeId) => {
      const sent = send({ _tag: "DiscardTake", take });

      return model.audition === take ? sent.evolve({ audition: null }) : sent;
    };
    // With no agent connected, the thread opens on how to connect one, with what was said under it.
    const say = (text: string) =>
      send({
        _tag: "Say",
        id: crypto.randomUUID(),
        text,
        ...(selected && { span: selected }),
      }).evolve({
        askText: "",
        side: { ...model.side, open: true, tab: "agent" },
      });
    const retune = (notes: string) => {
      const tuning = Result.try(() => tuningPitches(words(notes)));

      if (!piece || Result.isFailure(tuning)) {
        return toast(`"${notes}" is not a tuning: write note names, highest string first`, true);
      }
      const ops: ReadonlyArray<Op> = [{ _tag: "SetProps", tuning: tuning.success }];

      return submit(describe(piece, ops), ops).evolve({ popup: null, tuningDraft: "" });
    };
    // The chord in effect at beat `beat` is looped by the band; the same chord again stops it, another takes over.
    const bpm = shown ? drawnOf(shown.piece).bpm : 100;
    const stopVamp = () => $.evolve({ vamp: null }).run(PlayVamp.make({ symbol: null, bpm }));
    const vampAt = (beat: number) => {
      const score = shown && Result.try(() => parse(drawnOf(shown.piece).score));
      const found =
        score && Result.isSuccess(score)
          ? chordAt(
              score.success.measures.flatMap((measure) => measure.beats),
              beat,
            )
          : undefined;

      if (!found) {
        return toast("No chord here");
      }
      const next = vampAfter(model.vamp, found);
      const played = $.evolve({ vamp: next }).run(
        PlayVamp.make({ symbol: next?.symbol ?? null, bpm }),
      );

      // The tab's own notes stop: the band is what is heard.
      return next ? played.run(ControlPlayer.make({ control: Control.Pause() })) : played;
    };
    const hear = (sound: SoundSettings) => $.evolve({ sound }).run(ApplySound.make({ sound }));
    // A new passage is what the Harmony tab explains now, not the note picked before it.
    const select = (span: Span | null) =>
      $.evolve({ selected: span, studyNote: span ? null : model.studyNote });
    // The study view loops the measures it shows: playback jumps into them and stays, and what was looped comes back on close.
    const measuresOf = (span: Span) => {
      const resolved = piece && resolveSpan(drawnOf(piece).line, span);

      return resolved && resolved !== "orphaned" ? resolved.measures : undefined;
    };
    const openStudy = (span: Span) => {
      const seconds = shown && secondsOfSpan(shown.piece, span);
      const measures = measuresOf(span);

      if (!seconds || !measures) {
        return toast("No such measure", true);
      }
      const address =
        measures.from === measures.to
          ? `#m${measures.from + 1}`
          : `#m${measures.from + 1}-${measures.to + 1}`;

      return (model.vamp ? stopVamp() : $)
        .evolve({
          study: span,
          studyLoop: model.study ? model.studyLoop : model.loop,
          studyNote: null,
          studyLook: {
            ...PLAIN_STUDY,
            beat: model.studyLook.beat,
            dots: model.studyLook.dots,
            view: model.studyLook.view,
          },
          loop: span,
          popup: null,
        })
        .run(ControlPlayer.make({ control: Control.SetLoop({ loop: seconds }) }))
        .run(ControlPlayer.make({ control: Control.Seek({ time: seconds[0] + ENTER }) }))
        .run(WriteStudyAddress.make({ hash: address }));
    };
    const studyHere = () => {
      const read = shown && analysed(drawnOf(shown.piece).score, drawnOf(shown.piece).tuning);
      const measure = shown && read && harmonyMeasure(model, shown.piece, read.moments);
      const span = shown && measure !== undefined && spanOfMeasures(shown.piece, measure, measure);

      return span ? openStudy(span) : $;
    };
    const closeStudy = () => {
      const seconds = piece && model.studyLoop ? secondsOfSpan(piece, model.studyLoop) : undefined;

      return $.evolve({
        study: null,
        studyLoop: null,
        studyNote: null,
        studyLook: { ...PLAIN_STUDY, dots: model.studyLook.dots, view: model.studyLook.view },
        loop: model.studyLoop,
      })
        .run(ControlPlayer.make({ control: Control.SetLoop({ loop: seconds ?? null }) }))
        .run(WriteStudyAddress.make({ hash: "" }));
    };
    const stepStudy = (by: number) => {
      const measures = model.study ? measuresOf(model.study) : undefined;
      const next = piece && measures && spanOfMeasures(piece, measures.from + by, measures.to + by);

      return next ? openStudy(next) : $;
    };
    const perform = (intent: Intent, target: BeatRange | null) => {
      const span = piece && target ? (spanOfBeats(piece, target) ?? null) : selected;

      switch (intent._tag) {
        case "PlayFromHere":
          return playFrom(span);
        case "LoopSelection":
          return loopOver(span);
        case "Vamp":
          return target ? vampAt(target.from) : $;
        case "RunTool":
          return runTool(intent.id);
        case "Copy":
          return copy(span);
        case "Undo":
          return send({ _tag: "Undo", opId: crypto.randomUUID() });
        case "Redo":
          return send({ _tag: "Redo", opId: crypto.randomUUID() });
        case "Clear":
          return select(null);
      }
    };

    return TabPlayerMessage.match(message, {
      CompletedLoadFonts: () => $.evolve({ fonts: true }),
      Synced: ({ view }) => {
        const next = view.piece;
        // A selection or loop whose measures are gone goes too, and so does a take discarded.
        const alive = (span: Span | null) =>
          span && next && beatsOfSpan(next, span) ? span : null;

        const synced = $.evolve({
          ...view,
          selected: alive(selected),
          loop: alive(model.loop),
          study: alive(model.study),
          studyLoop: alive(model.studyLoop),
          studyNote: alive(model.study) ? model.studyNote : null,
          audition: view.takes.some((take) => take.id === model.audition) ? model.audition : null,
        });

        // The first look at the piece reopens the study view the address names.
        return model.piece === null && next ? synced.run(ReadStudyAddress.make()) : synced;
      },
      Noticed: ({ text }) => toast(text, true),
      ResizedFrame: ({ width }) => $.evolve({ width }),
      // A new drawing carries the loop to where its span is now.
      DrewTab: () => {
        const drew = $.evolve({ drawn: true });
        const span = shown?.audition ?? model.loop;
        const seconds = shown && span ? secondsOfSpan(shown.piece, span) : undefined;

        const looped = seconds
          ? drew.run(ControlPlayer.make({ control: Control.SetLoop({ loop: seconds }) }))
          : drew;

        // A reload on the study view's address opens it before the player exists, so the first drawing seeks into it.
        return seconds && !model.drawn && model.study !== null
          ? looped.run(ControlPlayer.make({ control: Control.Seek({ time: seconds[0] + ENTER }) }))
          : looped;
      },
      DraggedSelection: ({ range: dragged }) =>
        piece ? select(spanOfBeats(piece, dragged) ?? null) : model,
      ClickedTab: () => $.evolve({ selected: null, studyNote: null }),
      HoveredScoreNote: ({ note }) => $.evolve({ scoreHover: note }),
      ClickedScoreNote: ({ beat, string }) => $.evolve({ studyNote: { beat, string } }),
      ClickedChord: ({ beat }) => vampAt(beat),
      // The measure's `mark`th chord symbol (from 0), as a beat of the tab.
      ClickedMapChord: ({ measure, mark }) => {
        const score = shown && Result.try(() => parse(drawnOf(shown.piece).score));
        const measures = score && Result.isSuccess(score) ? score.success.measures : [];
        const before = measures.slice(0, measure).reduce((sum, m) => sum + m.beats.length, 0);
        // The map counts every chord mark, "N.C." too, so the same beats the marks sit on answer to `mark`.
        const beats = measures[measure]?.beats ?? [];
        const written = beats.flatMap((each, at) => (each.chord !== undefined ? [at] : []));
        const at = written[mark] ?? written[0];
        const chord = at === undefined ? undefined : beats[at]?.chord;

        return at === undefined || chord === undefined || chord === "-"
          ? toast("No chord here")
          : vampAt(before + at);
      },
      ClickedStopVamp: () => stopVamp(),
      StartedPlayer: () => (model.vamp ? stopVamp() : model),
      ContextClickedTab: ({ range: target }) =>
        target && piece
          ? $.evolve({
              selected: spanOfBeats(piece, target) ?? null,
              menu: { ...model.menu, target },
            })
          : $.evolve({ menu: { ...model.menu, ...closedMenu } }),
      ChangedTempo: ({ rate }) => $.evolve({ rate }),
      RestoredSound: ({ sound }) => (sound ? hear(sound) : model),
      MovedRateSlider: ({ rate }) =>
        $.run(ControlPlayer.make({ control: Control.SetRate({ rate }) })),
      // The three highlights a label stands for replace one another; any other layer stays.
      ChoseNoteLabels: ({ labels }) =>
        $.evolve({
          layers: [
            ...model.layers.filter(({ id }) => !NOTE_LABELS.some((each) => each === id)),
            ...(labels === "frets" ? [] : [{ id: labels, span: "all" as const }]),
          ],
        }),
      AppliedDrill: ({ sound }) => hear(sound),
      ClickedSoundPreset: ({ preset }) => hear(withPreset(model.sound, preset)),
      ChangedBand: ({ band }) => hear({ ...model.sound, band }),
      ToggledSoundSource: ({ source }) =>
        hear(withSource(model.sound, source, { on: !model.sound[source].on })),
      MovedSoundVolume: ({ source, volume }) => hear(withSource(model.sound, source, { volume })),
      ToggledSoundMute: () => hear({ ...model.sound, muted: !model.sound.muted }),
      PressedKey: (press) => {
        if (bindings.commandBar(press)) {
          return $.evolve({ asking: true, side: { ...model.side, open: true, tab: "agent" } });
        }
        if (bindings.practicePanel(press)) {
          return model.side.open && model.side.tab === "practice"
            ? model
            : $.evolve({ side: { ...model.side, open: true, tab: "practice" } });
        }
        if (bindings.history(press)) {
          // The history opens beside the sidebar's Practice tab, which has its row.
          return model.popup === "history"
            ? $.evolve({ popup: null })
            : $.evolve({ popup: "history", side: { ...model.side, open: true, tab: "practice" } });
        }
        if (bindings.undo(press) || bindings.redo(press)) {
          return send({ _tag: bindings.undo(press) ? "Undo" : "Redo", opId: crypto.randomUUID() });
        }
        const shortcut = bindings.tools.find((tool) => tool.match(press));

        if (shortcut) {
          return runTool(shortcut.id);
        }
        const { keys } = bindings;
        const takes = takesFor(model).length > 0;

        switch (press.key.toLowerCase()) {
          case keys.togglePlay:
            return model.vamp
              ? stopVamp()
              : $.run(ControlPlayer.make({ control: Control.Toggle() }));
          case keys.stepForward.toLowerCase():
            return model.study
              ? stepStudy(1)
              : takes
                ? cycle(1)
                : $.run(ControlPlayer.make({ control: Control.Step({ by: 1 }) }));
          case keys.stepBack.toLowerCase():
            return model.study
              ? stepStudy(-1)
              : takes
                ? cycle(-1)
                : $.run(ControlPlayer.make({ control: Control.Step({ by: -1 }) }));
          // Enter keeps the take on audition; else it opens the study view on the selection.
          case keys.keepTake.toLowerCase():
            return model.audition !== null ? keep() : selected ? openStudy(selected) : model;
          case keys.discardTake.toLowerCase():
            return model.audition === null ? model : discard(model.audition);
          case keys.clearSelection.toLowerCase():
            return model.study
              ? closeStudy()
              : model.side.open && isNarrow()
                ? $.evolve({ side: { ...model.side, open: false } })
                : model.audition !== null
                  ? endAudition()
                  : model.vamp
                    ? stopVamp()
                    : select(null);
          case keys.vamp:
            return range ? vampAt(range.from) : $.run(VampAtCursor.make({}));
          case keys.loopSelection:
            return loopOver(selected);
          // S opens the study view on the measure the Harmony tab is on; again, closes it.
          case keys.study:
            return model.study ? closeStudy() : studyHere();
          // The loop's ends at the cursor: the player's own, until a span is looped again.
          case keys.loopStart:
            return $.evolve({ loop: null }).run(
              ControlPlayer.make({ control: Control.LoopFromHere() }),
            );
          case keys.loopEnd:
            return $.evolve({ loop: null }).run(
              ControlPlayer.make({ control: Control.LoopToHere() }),
            );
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
      ClickedLoopSelection: () => loopOver(selected),
      ClickedPlaySelection: () => playFrom(selected),
      ClickedCopySelection: () => copy(selected),
      ClickedClearSelection: () => select(null),
      ToggledLoop: ({ measure }) => {
        if (model.loop !== null) {
          return $.evolve({ loop: null }).run(
            ControlPlayer.make({ control: Control.SetLoop({ loop: null }) }),
          );
        }
        const whole =
          piece && measure !== null ? spanOfMeasures(piece, measure, measure) : undefined;

        return loopOver(selected ?? whole ?? null);
      },
      DraggedChartMeasures: ({ from, to }) =>
        piece ? select(spanOfMeasures(piece, from, to) ?? null) : model,
      ClearedLoop: () =>
        $.evolve({ loop: null }).run(
          ControlPlayer.make({ control: Control.SetLoop({ loop: null }) }),
        ),
      ClickedStudyMeasure: ({ measure }) => {
        const span = piece && spanOfMeasures(piece, measure, measure);

        return span ? openStudy(span) : model;
      },
      ReadStudyAddress: ({ from, to }) => {
        const span = piece && spanOfMeasures(piece, from, to);

        return span ? openStudy(span) : model;
      },
      SteppedStudy: ({ by }) => stepStudy(by),
      ClosedStudy: () => closeStudy(),
      ClickedStudyNote: ({ beat, string }) =>
        $.evolve({
          studyNote:
            model.studyNote?.beat === beat && model.studyNote.string === string
              ? null
              : { beat, string },
          studyLook: { ...model.studyLook, chord: null },
        }),
      HoveredStudyDegree: ({ degree }) =>
        $.evolve({ studyLook: { ...model.studyLook, hover: degree } }),
      ClickedStudyDegree: ({ degree }) =>
        $.evolve({
          studyLook: {
            ...model.studyLook,
            degrees: model.studyLook.degrees.includes(degree)
              ? model.studyLook.degrees.filter((each) => each !== degree)
              : [...model.studyLook.degrees, degree],
          },
        }),
      ClickedStudyScale: ({ name }) => $.evolve({ studyLook: { ...model.studyLook, scale: name } }),
      // Another chord has its own scales, degrees and guide tones.
      ClickedStudyChord: ({ index }) =>
        $.evolve({
          studyLook: { ...model.studyLook, chord: index, scale: null, degrees: [], guide: null },
        }),
      HoveredStudyShape: ({ shape }) => $.evolve({ studyLook: { ...model.studyLook, shape } }),
      ClickedStudyShape: ({ shape }) =>
        $.evolve({
          studyLook: {
            ...model.studyLook,
            pinned: model.studyLook.pinned === shape ? null : shape,
          },
        }),
      ChangedStudyView: ({ view }) => $.evolve({ studyLook: { ...model.studyLook, view } }),
      ChangedStudyDots: ({ dots }) => $.evolve({ studyLook: { ...model.studyLook, dots } }),
      HoveredStudySpot: ({ spot }) => $.evolve({ studyLook: { ...model.studyLook, spot } }),
      HoveredStudyGuide: ({ tone }) => $.evolve({ studyLook: { ...model.studyLook, guide: tone } }),
      ClickedStudyListen: ({ phrase }) =>
        (model.vamp ? stopVamp() : $)
          .run(PlayPhrase.make({ phrase, bpm }))
          .run(ControlPlayer.make({ control: Control.Pause() })),
      MovedStudyBeat: ({ beat, cursor }) =>
        $.evolve({ studyLook: { ...model.studyLook, beat }, cursor }),
      ClickedTake: ({ take }) => audition(take ?? takesFor(model)[0]?.id ?? null),
      ClickedTakeLink: ({ take }) => {
        const found = model.takes.find((each) => each.id === take);

        return found ? audition(take, { selected: found.span }) : model;
      },
      ClickedKeepTake: () => keep(),
      ClickedDiscardTake: ({ take }) => discard(take),
      ClickedStopAudition: () => endAudition(),
      RequestedOpenHistory: () => $.evolve({ popup: "history" }),
      RequestedCloseHistory: () => (model.popup === "history" ? $.evolve({ popup: null }) : model),
      ClickedLogEntry: ({ seq }) =>
        seq === model.seq
          ? model
          : send({ _tag: "JumpTo", opId: crypto.randomUUID(), group: crypto.randomUUID(), seq }),
      ClickedAsk: () =>
        $.evolve({ asking: true, side: { ...model.side, open: true, tab: "agent" } }),
      UpdatedAskText: ({ text: typed }) => $.evolve({ askText: typed }),
      PressedAskKey: ({ key }) =>
        key === "Escape"
          ? $.evolve({ asking: false })
          : model.askText.trim() === ""
            ? model
            : say(model.askText.trim()),
      BlurredAskField: () => $.evolve({ asking: false }),
      ClickedSideTab: ({ tab }) => $.evolve({ side: { ...model.side, open: true, tab } }),
      ClickedCollapseSide: () => $.evolve({ side: { ...model.side, open: false } }),
      ToggledSideShapes: () => $.evolve({ side: { ...model.side, shapes: !model.side.shapes } }),
      // A narrow window starts with the sheet closed, whatever the last visit left.
      RestoredSidebar: ({ side }) =>
        $.evolve({
          side: { ...(side ?? model.side), open: (side ?? model.side).open && !isNarrow() },
          restored: true,
        }),
      DraggedSideEdge: ({ width }) =>
        $.evolve({
          side: {
            ...model.side,
            width: Math.round(Math.min(SIDEBAR_WIDTH.max, Math.max(SIDEBAR_WIDTH.min, width))),
          },
        }),
      ClickedCopyConnect: () => $.run(CopyConnect.make()),
      AdjustedSize: ({ value }) => $.evolve({ size: value }),
      ClickedTuningPreset: ({ notes }) => retune(notes),
      UpdatedCustomTuning: ({ text: typed }) => $.evolve({ tuningDraft: typed }),
      PressedCustomTuningKey: () =>
        model.tuningDraft.trim() === "" ? $.evolve({ popup: null }) : retune(model.tuningDraft),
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
        $.evolve({ layers: [...model.layers, { id, span: selected ?? "all" }] }),
      ClickedRemoveLayer: ({ index }) =>
        $.evolve({ layers: model.layers.filter((_, i) => i !== index) }),
      ClickedConfigFold: () => $.evolve({ configOpen: !model.configOpen }),
      UpdatedConfig: ({ text: typed }) =>
        Result.match(parseLook(typed), {
          onSuccess: (next) => $.evolve({ config: typed, look: next, configError: null }),
          onFailure: ({ message: why }) => $.evolve({ config: typed, configError: why }),
        }),
      // The text of the passage, or of the whole piece, as it is now.
      RequestedOpenTextPopover: () =>
        piece
          ? $.evolve({
              popup: "text",
              text: {
                span: selected,
                text: formatText(piece, selected ?? undefined) ?? "",
                error: null,
              },
            })
          : model,
      RequestedCloseTextPopover: () => (model.popup === "text" ? $.evolve({ popup: null }) : model),
      UpdatedText: ({ text: typed }) => $.evolve({ text: { ...model.text, text: typed } }),
      ClickedApplyText: () => {
        if (!piece) {
          return model;
        }
        const { span, text } = model.text;
        const gesture = textGesture(
          piece,
          span,
          text,
          `Edited ${span ? spanLabel(piece, span) : "the piece"} as text`,
        );

        return Result.isFailure(gesture)
          ? $.evolve({ text: { ...model.text, error: gesture.failure.message } })
          : submit(gesture.success.label, gesture.success.ops).evolve({ popup: null });
      },
      RequestedOpenContextMenu: () => $.evolve({ menu: { ...model.menu, open: true, query: "" } }),
      RequestedCloseContextMenu: () => $.evolve({ menu: { ...model.menu, ...closedMenu } }),
      PickedContextMenuItem: ({ value }) => {
        const target = model.menu.target ?? range;
        const query = model.menu.query.trim();
        const intent = menuActions(model).find((action) => action.id === value)?.intent;
        const step =
          value === ASK_TYPED && query !== "" ? say(query) : intent ? perform(intent, target) : $;

        return step.evolve({ menu: { ...model.menu, ...closedMenu } });
      },
      RequestedContextMenuQuery: ({ query }) => $.evolve({ menu: { ...model.menu, query } }),
      SucceededCopyText: () => toast("Copied"),
      FailedCopyText: () => toast("Could not copy", true),
    });
  },
  subscriptions: ({ model, props }) => [
    HtmlSubscription.onDocument(
      "keydown",
      keyMessage(model.audition !== null, model.selected !== null),
      {
        preventDefault: true,
      },
    ),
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
      "playing",
      Stream.unwrap(Effect.map(Effect.service(Playback), (playback) => playback.changes)).pipe(
        Stream.map(({ playing }) => playing),
        Stream.changes,
        Stream.filter(Boolean),
        Stream.map(() => TabPlayerMessage.StartedPlayer()),
      ),
    ),
    // The study view and the Harmony tab follow the beat: playing, and where the cursor rests.
    Subscription.make(
      "studyBeat",
      model.study !== null || (model.side.open && model.side.tab === "harmony"),
      (open) =>
        open
          ? Stream.unwrap(
              Effect.map(Effect.service(Playback), (playback) => playback.changes),
            ).pipe(
              Stream.map(({ playing, beat }) => ({
                beat: playing ? (beat?.index ?? null) : null,
                cursor: beat?.index ?? null,
              })),
              Stream.changesWith((a, b) => a.beat === b.beat && a.cursor === b.cursor),
              Stream.map((moved) => TabPlayerMessage.MovedStudyBeat(moved)),
            )
          : Stream.empty,
    ),
    Subscription.make(
      "tempo",
      Stream.unwrap(Effect.map(Effect.service(Playback), (playback) => playback.changes)).pipe(
        Stream.map(({ rate }) => rate),
        Stream.changes,
        Stream.map((rate) => TabPlayerMessage.ChangedTempo({ rate })),
      ),
    ),
    Subscription.make("piece", props.pieceId, (id) =>
      Stream.unwrap(
        Effect.map(Effect.service(Connection), (connection) => connection.open(id)),
      ).pipe(
        Stream.map((update) =>
          update._tag === "View"
            ? TabPlayerMessage.Synced({ view: update.view })
            : TabPlayerMessage.Noticed({ text: update.text }),
        ),
      ),
    ),
    // The sidebar is kept as it changes, once the last visit's has been read.
    model.restored &&
      Subscription.make("keepSidebar", Hash.string(JSON.stringify(model.side)), () =>
        Stream.fromEffectDrain(keepSidebar(model.side)),
      ),
    // Agents see the person's passage: sent on every change, and again once back online.
    model.online &&
      Subscription.make("focus", Hash.string(JSON.stringify(model.selected)), () =>
        Stream.fromEffectDrain(
          Effect.flatMap(Effect.service(Connection), (connection) =>
            connection.send({ _tag: "Focus", span: model.selected }),
          ),
        ),
      ),
  ],
  view: (h, model) => {
    const shown = shownOf(model);
    const drawing = Option.getOrUndefined(AsyncResult.value(h.queries.drawing));
    const { piece, selected } = model;
    const drawn = shown && drawnOf(shown.piece);
    const span = shown?.audition ?? selected;
    const range = shown && span ? (beatsOfSpan(shown.piece, span) ?? null) : null;
    const label = piece && selected ? spanLabel(piece, selected) : undefined;
    const takes = takesFor(model);
    const error = AsyncResult.isFailure(h.queries.drawing)
      ? Option.getOrUndefined(AsyncResult.error(h.queries.drawing))?.message
      : undefined;
    const places =
      piece === null
        ? []
        : model.drills.map((drill) => {
            const seconds = drill.span ? secondsOfSpan(piece, drill.span) : undefined;

            return {
              id: drill.id,
              loop: seconds ? ([seconds[0], seconds[1]] as const) : null,
              label: drill.span ? spanLabel(piece, drill.span) : "Whole piece",
              gone: drill.span !== null && seconds === undefined,
            };
          });

    // The Harmony tab's reading, which the score lights notes for while the tab is on view.
    const sideHarmony =
      model.side.open && model.side.tab === "harmony" && model.study === null && piece && drawn
        ? harmonyOf(model, shown?.piece ?? piece, drawn.score, drawn.tuning)
        : undefined;
    const sideMarks = (sideHarmony?.study.marks ?? []).flatMap((mark) =>
      mark.kind === "picked"
        ? []
        : [mark.kind === "shape" ? { ...mark, color: "var(--select)" } : mark],
    );
    const sidePractice = Practice(h, {
      model,
      passage: label,
      loop: piece && model.loop ? spanLabel(piece, model.loop) : undefined,
      textLabel: label ?? "the piece",
      drills:
        piece &&
        Drills(h, {
          key: "drills",
          props: {
            drills: model.drills,
            places,
            passage: selected,
            passageLabel: label ?? "the piece",
            bpm: piece.tempo,
            sound: model.sound,
            shown: model.side.open && model.side.tab === "practice",
          },
          onEmit: { Applied: ({ sound }) => TabPlayerMessage.AppliedDrill({ sound }) },
        }),
    });
    const sideBody =
      model.side.tab === "harmony"
        ? piece && drawn
          ? Harmony(h, {
              model,
              tuning: drawn.tuning,
              harmony: sideHarmony,
            })
          : h.div.class("side-section")
        : model.side.tab === "display"
          ? Display(h, { model, tuning: piece ? tuningNames(piece.tuning) : [] })
          : model.side.tab === "agent"
            ? Agent(h, model, label)
            : null;

    return h.div
      .class(
        "app",
        drawing && model.drawn && model.fonts ? "ready" : "loading",
        !piece && "waiting",
      )
      .attr("style", `--side-w: ${model.side.open ? model.side.width : RAIL}px`)
      .children(
        TransportBar(h, {
          props: {
            measures: drawing
              ? drawing.timeline.measures.map(({ index, start, end }) => ({ index, start, end }))
              : [],
            harmony: shown
              ? shown.piece.measures.map((m) => {
                  const { n, d } = lengthOfMeasure(m);

                  return m.harmony.map(({ at, chord }) => ({
                    at: n > 0 ? (at.n / at.d) * (d / n) : 0,
                    chord,
                  }));
                })
              : [],
            selected:
              piece && selected
                ? {
                    from: piece.measures.findIndex((m) => m.id === selected.from.measure),
                    to: piece.measures.findIndex((m) => m.id === selected.to.measure),
                  }
                : null,
            passage: selected !== null,
            bpm: piece?.tempo ?? 100,
          },
          slots: {
            context: [
              selected !== null &&
                label !== undefined &&
                SelectionBar(h, { label, takes: takes.length }),
              model.vamp !== null && VampChip(h, model.vamp.symbol),
            ],
          },
          onEmit: {
            ToggledLoop: ({ measure }) => TabPlayerMessage.ToggledLoop({ measure }),
            ClearedLoop: () => TabPlayerMessage.ClearedLoop(),
            PickedChord: ({ measure, mark }) => TabPlayerMessage.ClickedMapChord({ measure, mark }),
            SelectedMeasures: ({ from, to }) => TabPlayerMessage.DraggedChartMeasures({ from, to }),
          },
        }),
        h.main
          .onMount(
            MeasureFrame().pipe(Mount.map((width) => TabPlayerMessage.ResizedFrame({ width }))),
          )
          .children(
            piece && Chart(h, piece, drawing?.timeline.lines[0]?.left),
            TabMenu(h, {
              model,
              drawing,
              range,
              score: drawn?.score ?? "",
              tuning: drawn?.tuning ?? [],
              marks: sideMarks,
            }),
          ),
        Sidebar(h, {
          model,
          title: piece?.title || "Untitled",
          lead: h.slots.lead,
          tail: h.slots.tail,
          status: SyncIndicator(h, model),
          problem: error ?? model.configError ?? undefined,
          body: sideBody,
          practice: sidePractice,
        }),
        model.study !== null &&
          shown &&
          drawn &&
          Study(h, {
            model,
            piece: shown.piece,
            score: drawn.score,
            tuning: drawn.tuning,
            main: drawing,
            staff: Option.getOrUndefined(AsyncResult.value(h.queries.study)),
          }),
        label !== undefined && Takes(h, { label, takes, audition: model.audition }),
        AgentConnect(h, {
          props: { agents: model.agents.map((agent) => agent.name) },
          onEmit: { Copied: () => TabPlayerMessage.ClickedCopyConnect() },
        }),
      );
  },
});
