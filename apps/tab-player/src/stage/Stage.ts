import { Mount } from "@effect/ui";
import type { Html } from "@effect/ui/html";
import { rangeOf } from "@svjeez/tab";
import type { BeatRange as Range } from "@svjeez/tab";
import { playback } from "@svjeez/tab/page";
import type { TabPlayer } from "@svjeez/tab/page";
import { Effect, Queue, Schema, Stream } from "effect";
import { BeatRange } from "../doc/layers.ts";
import { beatAtQuarter } from "../doc/loom.ts";
import type { HarmonicRole, InkMode, LoomScore } from "../doc/loom.ts";
import { BASE_BPM } from "../doc/score.ts";
import { Drawing } from "../queries/DrawTab.ts";
import { acousticEnergy, PluckSynth } from "./audio.ts";
import { bindings } from "./bindings.ts";
import { computeLoomMetrics, hitTestLoom, pxPerQuarterOf, renderLoomSvg } from "./loomCanvas.ts";
import type { LoomMetrics } from "./loomCanvas.ts";
import { Playback } from "./playback.ts";

/** What happened on the Reed Loom: mounted, dragged a selection, right-clicked a target, or clicked tuning. */
export type TabFact =
  | { readonly _tag: "Drew" }
  | { readonly _tag: "Selected"; readonly range: Range }
  | { readonly _tag: "ContextClicked"; readonly range: Range | null }
  | { readonly _tag: "ClickedTuning" };

const InkModeSchema = Schema.Literals(["harmonic", "scale", "clean"]);

const TabArgs = {
  drawing: Drawing,
  selection: Schema.NullOr(BeatRange),
  mode: InkModeSchema,
  muted: Schema.Boolean,
  width: Schema.Finite,
  height: Schema.Finite,
};

type TabArgs = Schema.Struct.Type<typeof TabArgs>;

const SVG_NS = "http://www.w3.org/2000/svg";
const SEISMO_SAMPLES = 72;
const noop = () => {};

const initialSeismoBuffers = (
  count: number,
  activeStrings: ReadonlyArray<number> = [],
): Array<Float32Array> => {
  const active = new Set(activeStrings);

  return Array.from({ length: count }, (_, s) => {
    const arr = new Float32Array(SEISMO_SAMPLES);

    if (active.has(s)) {
      for (let k = 0; k < SEISMO_SAMPLES; k += 1) {
        const u = k / (SEISMO_SAMPLES - 1);
        const burst = Math.exp(-Math.abs(u - (0.72 - (s % 2) * 0.28)) * 8.5);
        arr[k] = burst * Math.sin(k * (1.15 + s * 0.25)) * 0.78;
      }
    }

    return arr;
  });
};

const initialUrlQuarter = (): number | undefined => {
  if (typeof window === "undefined") {
    return undefined;
  }
  const raw = new URLSearchParams(window.location.search).get("t");

  if (raw === null || raw.trim() === "") {
    return undefined;
  }
  const n = Number(raw);

  return Number.isFinite(n) && n >= 0 ? n : undefined;
};

const initialAutoPlay = (): boolean => {
  if (typeof window === "undefined") {
    return false;
  }

  return new URLSearchParams(window.location.search).get("play") === "1";
};

type DragGesture =
  | { readonly kind: "chapter" }
  | { readonly kind: "chapterSelect"; readonly anchor: number }
  | {
      readonly kind: "scrub";
      readonly startX: number;
      readonly startQ: number;
      readonly resume: boolean;
    }
  | { readonly kind: "select"; readonly anchor: number };

interface LoomRuntime {
  args: TabArgs;
  metrics: LoomMetrics;
  player: TabPlayer;
  amp: Array<number>;
  ampRole: Array<HarmonicRole>;
  seismoBuf: Array<Float32Array>;
  lastBeatIndex: number;
  dirty: boolean;
}

const triggerBeatImpulse = (
  rt: LoomRuntime,
  beatIndex: number,
  synth: PluckSynth,
  playAudio: boolean,
) => {
  const beat = rt.args.drawing.beats[beatIndex];

  if (!beat) {
    return;
  }
  const durSec = Math.max(0.22, (beat.end - beat.start) / Math.max(0.25, rt.player.state.rate));

  for (const ln of beat.notes) {
    if (ln.note.tied) {
      continue;
    }
    const sIdx = ln.note.string - 1;

    if (sIdx >= 0 && sIdx < rt.amp.length) {
      rt.amp[sIdx] = ln.note.fret === "x" ? 0.35 : 1.0;
      rt.ampRole[sIdx] =
        rt.args.mode === "scale" ? ln.scaleRole : rt.args.mode === "clean" ? "root" : ln.chordRole;
    }
    if (playAudio && ln.pitch !== undefined) {
      synth.pluckNote(ln.pitch, ln.note, durSec);
    }
  }
};

const resizeArrays = (rt: LoomRuntime, strings: number) => {
  if (rt.amp.length === strings) {
    return;
  }
  rt.amp = Array.from({ length: strings }, () => 0);
  rt.ampRole = Array.from({ length: strings }, (): HarmonicRole => "neut");
  rt.seismoBuf = initialSeismoBuffers(strings);
};

const createPlayer = (
  drawing: LoomScore,
  before: TabPlayer | undefined,
  onTimeChange: () => void,
): TabPlayer => {
  const prev = before?.state;
  before?.destroy();
  const urlQ = prev ? undefined : initialUrlQuarter();
  const startTime =
    urlQ !== undefined
      ? Math.min(drawing.duration, urlQ * (60 / BASE_BPM))
      : Math.min(prev?.time ?? 0, drawing.duration);
  const player = playback(drawing.timeline, onTimeChange, {
    time: startTime,
    ...(prev && { rate: prev.rate }),
    ...(prev?.loop && prev.loop[1] <= drawing.duration && { loop: prev.loop }),
  });

  if (prev?.playing || (!prev && initialAutoPlay())) {
    player.play();
  }

  return player;
};

/**
 * Hosts the Harmonic Ink Seismograph Reed Loom SVG, connects it to `Playback`, drives 60fps seismograph traces
 * and opt-in Web Audio plucks, and wires direct string scrubbing, Reed Cap play/pause, Chapter Rail jump/scrub,
 * Shift+drag selection, and right-click context menu targeting.
 */
export const AttachTab = Mount.makeStream(
  "AttachTab",
  { args: TabArgs },
  (node: HTMLElement, _args, changes) =>
    Stream.unwrap(
      Effect.gen(function* () {
        const playbackService = yield* Playback;

        return Stream.callback<TabFact>((queue) =>
          Effect.gen(function* () {
            const svg = document.createElementNS(SVG_NS, "svg");
            svg.classList.add("reed-svg");
            node.replaceChildren(svg);

            const synth = new PluckSynth();
            let rt: LoomRuntime | undefined;
            let gesture: DragGesture | undefined;
            let rafId: number | undefined;
            let lastTs = performance.now();
            let unsubPlayer = noop;

            const paint = (nowMs: number, dt: number) => {
              if (!rt) {
                return;
              }
              const { player, args, metrics } = rt;
              const { time, playing, rate, loop } = player.state;
              const nowQ = time * (BASE_BPM / 60);
              const cur = beatAtQuarter(args.drawing.beats, nowQ);
              const curIdx = cur?.index ?? -1;

              if (curIdx !== rt.lastBeatIndex && curIdx >= 0) {
                const movedWhilePlaying = playing && rt.lastBeatIndex !== -1;
                rt.lastBeatIndex = curIdx;

                if (movedWhilePlaying) {
                  triggerBeatImpulse(rt, curIdx, synth, true);
                }
              }

              let maxEnergy = 0;

              if (playing) {
                for (let s = 0; s < rt.amp.length; s += 1) {
                  const decayed = (rt.amp[s] ?? 0) * Math.pow(0.045, dt);
                  const next = decayed < 0.004 ? 0 : decayed;
                  rt.amp[s] = next;

                  if (next > maxEnergy) {
                    maxEnergy = next;
                  }
                  const buf = rt.seismoBuf[s];

                  if (buf) {
                    buf.copyWithin(0, 1);
                    const carrier = Math.sin(nowMs * (0.088 + (rt.amp.length - 1 - s) * 0.022));
                    buf[buf.length - 1] = next * carrier;
                  }
                }
              } else {
                for (let s = 0; s < rt.amp.length; s += 1) {
                  const decayed = (rt.amp[s] ?? 0) * Math.pow(0.045, dt);
                  const next = decayed < 0.004 ? 0 : decayed;
                  rt.amp[s] = next;

                  if (next > maxEnergy) {
                    maxEnergy = next;
                  }
                }
              }

              acousticEnergy.value =
                rt.amp.length > 0 ? rt.amp.reduce((sum, v) => sum + v, 0) / rt.amp.length : 0;

              if (playing || maxEnergy > 0 || rt.dirty) {
                rt.dirty = false;
                svg.setAttribute("viewBox", `0 0 ${metrics.width} ${metrics.height}`);
                svg.innerHTML = renderLoomSvg({
                  score: args.drawing,
                  metrics,
                  time,
                  playing,
                  rate,
                  loop: loop ? [loop[0], loop[1]] : null,
                  selection: args.selection,
                  mode: args.mode,
                  amp: rt.amp,
                  ampRole: rt.ampRole,
                  seismoBuf: rt.seismoBuf,
                });
              }
            };

            const loopFrame = (ts: number) => {
              const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
              lastTs = ts;
              paint(ts, dt);
              rafId = requestAnimationFrame(loopFrame);
            };
            rafId = requestAnimationFrame(loopFrame);

            const onPointerDown = (event: PointerEvent) => {
              if (!rt || event.button !== 0 || event.ctrlKey) {
                return;
              }
              const { player, args, metrics } = rt;
              const hit = hitTestLoom(
                svg,
                metrics,
                args.drawing,
                player.state.time,
                player.state.rate,
                event.clientX,
                event.clientY,
              );

              if (hit.kind === "reedCap") {
                player.toggle();
                rt.dirty = true;

                return;
              }
              if (hit.kind === "tuning") {
                Queue.offerUnsafe(queue, { _tag: "ClickedTuning" });

                return;
              }
              if (hit.kind === "chapter") {
                svg.setPointerCapture(event.pointerId);

                if (bindings.select(event)) {
                  const anchor = beatAtQuarter(args.drawing.beats, hit.quarter)?.index ?? 0;
                  gesture = { kind: "chapterSelect", anchor };
                  Queue.offerUnsafe(queue, { _tag: "Selected", range: rangeOf(anchor, anchor) });

                  return;
                }
                gesture = { kind: "chapter" };
                player.seek(hit.time);
                rt.lastBeatIndex = -1;
                rt.dirty = true;

                if (player.state.loop) {
                  const ch = args.drawing.chapters.find(
                    (c) => hit.time >= c.start && hit.time < c.end,
                  );

                  if (ch) {
                    player.setLoop([ch.start, ch.end]);
                  }
                }

                return;
              }

              svg.setPointerCapture(event.pointerId);

              if (bindings.select(event)) {
                const anchor = hit.beat?.index;

                if (anchor !== undefined) {
                  gesture = { kind: "select", anchor };
                  Queue.offerUnsafe(queue, { _tag: "Selected", range: rangeOf(anchor, anchor) });
                }

                return;
              }

              const resume = player.state.playing;
              player.pause();
              gesture = {
                kind: "scrub",
                startX: hit.x,
                startQ: player.state.time * (BASE_BPM / 60),
                resume,
              };
            };

            const onPointerMove = (event: PointerEvent) => {
              if (!rt || !gesture) {
                return;
              }
              const { player, args, metrics } = rt;
              const rect = svg.getBoundingClientRect();
              const x =
                rect.width > 0 ? ((event.clientX - rect.left) / rect.width) * metrics.width : 0;

              if (gesture.kind === "chapter") {
                const frac = Math.max(
                  0,
                  Math.min(0.9999, (x - metrics.tlX) / Math.max(1, metrics.tlW)),
                );
                player.seek(frac * args.drawing.duration);
                rt.dirty = true;
              } else if (gesture.kind === "chapterSelect") {
                const frac = Math.max(
                  0,
                  Math.min(0.9999, (x - metrics.tlX) / Math.max(1, metrics.tlW)),
                );
                const near = beatAtQuarter(args.drawing.beats, frac * args.drawing.totalQ);

                if (near) {
                  Queue.offerUnsafe(queue, {
                    _tag: "Selected",
                    range: rangeOf(gesture.anchor, near.index),
                  });
                }
              } else if (gesture.kind === "scrub") {
                const pxQ = pxPerQuarterOf(metrics, player.state.rate);
                const nextQ = Math.max(
                  0,
                  Math.min(args.drawing.totalQ, gesture.startQ - (x - gesture.startX) / pxQ),
                );
                player.seek(nextQ * (60 / BASE_BPM));
                rt.dirty = true;
              } else {
                const pxQ = pxPerQuarterOf(metrics, player.state.rate);
                const nowQ = player.state.time * (BASE_BPM / 60);
                const q = Math.max(
                  0,
                  Math.min(args.drawing.totalQ, nowQ + (x - metrics.reedX) / pxQ),
                );
                const near = beatAtQuarter(args.drawing.beats, q);

                if (near) {
                  Queue.offerUnsafe(queue, {
                    _tag: "Selected",
                    range: rangeOf(gesture.anchor, near.index),
                  });
                }
              }
            };

            const onPointerUp = () => {
              if (rt && gesture?.kind === "scrub" && gesture.resume) {
                rt.player.play();
              }
              gesture = undefined;
            };

            const onContextMenu = (event: MouseEvent) => {
              if (!rt) {
                return;
              }
              const { player, args, metrics } = rt;
              const hit = hitTestLoom(
                svg,
                metrics,
                args.drawing,
                player.state.time,
                player.state.rate,
                event.clientX,
                event.clientY,
              );

              if (hit.kind !== "strings" || !hit.beat) {
                Queue.offerUnsafe(queue, { _tag: "ContextClicked", range: args.selection });

                return;
              }
              const target =
                hit.onEmptySpace && hit.measure
                  ? rangeOf(hit.measure.firstBeat, hit.measure.lastBeat)
                  : rangeOf(hit.beat.index, hit.beat.index);
              const current = args.selection;
              const resolved =
                event.shiftKey && current
                  ? rangeOf(Math.min(current.from, target.from), Math.max(current.to, target.to))
                  : current && target.from >= current.from && target.to <= current.to
                    ? current
                    : target;
              Queue.offerUnsafe(queue, { _tag: "ContextClicked", range: resolved });
            };

            svg.addEventListener("pointerdown", onPointerDown);
            svg.addEventListener("pointermove", onPointerMove);
            svg.addEventListener("pointerup", onPointerUp);
            svg.addEventListener("pointercancel", onPointerUp);
            svg.addEventListener("contextmenu", onContextMenu);

            yield* Effect.addFinalizer(() =>
              Effect.gen(function* () {
                if (rafId !== undefined) {
                  cancelAnimationFrame(rafId);
                }
                svg.removeEventListener("pointerdown", onPointerDown);
                svg.removeEventListener("pointermove", onPointerMove);
                svg.removeEventListener("pointerup", onPointerUp);
                svg.removeEventListener("pointercancel", onPointerUp);
                svg.removeEventListener("contextmenu", onContextMenu);
                unsubPlayer();
                synth.destroy();
                acousticEnergy.value = 0;

                if (rt) {
                  yield* playbackService.detach(rt.player);
                  rt.player.destroy();
                }
              }),
            );

            yield* Stream.runForEach(changes, (args) =>
              Effect.gen(function* () {
                synth.setMuted(args.muted);
                const strings = Math.max(1, args.drawing.tuning.length);
                const metrics = computeLoomMetrics(args.width, args.height, strings);

                if (!rt || rt.args.drawing !== args.drawing) {
                  unsubPlayer();
                  const player = createPlayer(args.drawing, rt?.player, () => {
                    if (rt) {
                      rt.dirty = true;
                    }
                  });
                  unsubPlayer = player.subscribe(() => {
                    if (rt) {
                      rt.dirty = true;
                    }
                  });
                  const initialBeat = beatAtQuarter(
                    args.drawing.beats,
                    player.state.time * (BASE_BPM / 60),
                  );
                  const seededStrings =
                    player.state.time > 0 && initialBeat
                      ? initialBeat.notes.map((n) => n.note.string - 1)
                      : [];
                  rt = {
                    args,
                    metrics,
                    player,
                    amp: Array.from({ length: strings }, () => 0),
                    ampRole: Array.from({ length: strings }, (): HarmonicRole => "neut"),
                    seismoBuf: initialSeismoBuffers(strings, seededStrings),
                    lastBeatIndex: -1,
                    dirty: true,
                  };
                  yield* playbackService.attach(player);
                  Queue.offerUnsafe(queue, { _tag: "Drew" });
                } else {
                  rt.args = args;
                  rt.metrics = metrics;
                  resizeArrays(rt, strings);
                  rt.dirty = true;
                }
              }),
            ).pipe(Effect.forkScoped);
          }),
        );
      }),
    ),
);

export interface FrameSize {
  readonly width: number;
  readonly height: number;
}

/** Measures the instrument canvas host on mount and after resize settles. */
export const MeasureFrame = Mount.makeStream("MeasureFrame", {}, (node: HTMLElement) =>
  Stream.callback<FrameSize>((queue) =>
    Effect.acquireRelease(
      Effect.sync(() => {
        let id: ReturnType<typeof setTimeout> | undefined;
        const measure = () =>
          Queue.offerUnsafe(queue, {
            width: Math.max(640, Math.floor(node.clientWidth)),
            height: Math.max(380, Math.floor(node.clientHeight)),
          });
        measure();
        const observer = new ResizeObserver(() => {
          clearTimeout(id);
          id = setTimeout(measure, 120);
        });
        observer.observe(node);

        return () => {
          clearTimeout(id);
          observer.disconnect();
        };
      }),
      (stop) => Effect.sync(stop),
    ),
  ),
);

/** The Seismograph Reed Loom canvas host. */
export const Stage = <M>(
  h: Html.H<M>,
  options: {
    readonly drawing: Drawing | undefined;
    readonly selection: Range | null;
    readonly mode: InkMode;
    readonly muted: boolean;
    readonly width: number;
    readonly height: number;
    readonly onFact: (fact: TabFact) => M;
  },
) => {
  const host = h.div.class("canvas-wrap");
  const { drawing } = options;

  return drawing
    ? host.onMount(
        AttachTab({
          drawing,
          selection: options.selection,
          mode: options.mode,
          muted: options.muted,
          width: options.width,
          height: options.height,
        }).pipe(Mount.map(options.onFact)),
      )
    : host;
};
