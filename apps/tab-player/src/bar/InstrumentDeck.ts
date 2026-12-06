import { Mount, Subscription, UiSchema } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { Effect, Number as Num, Queue, Schema, Stream } from "effect";
import { BASE_BPM } from "../doc/score.ts";
import { acousticEnergy } from "../stage/audio.ts";
import { renderAudioWaveSvg } from "../stage/loomCanvas.ts";
import { Control, ControlPlayer, IDLE, Playback, Transport } from "../stage/playback.ts";
import { stepOf } from "../ui/keys.ts";

const BPM_MIN = 55;
const BPM_MAX = 145;
const VERNIER_W = 176;
const VERNIER_PAD = 10;
const VERNIER_SPAN = VERNIER_W - VERNIER_PAD * 2;

const Span = Schema.Tuple([Schema.Finite, Schema.Finite]);

const ChapterSpan = Schema.Struct({
  name: Schema.String,
  measure: Schema.Finite,
  start: Schema.Finite,
  end: Schema.Finite,
});

const MeasureSpan = Schema.Struct({
  index: Schema.Finite,
  start: Schema.Finite,
  end: Schema.Finite,
});

const InkModeSchema = Schema.Literals(["harmonic", "scale", "clean"]);

const renderVernierSvg = (bpm: number): string => {
  const frac = (bpm - BPM_MIN) / (BPM_MAX - BPM_MIN);
  const nx = VERNIER_PAD + frac * VERNIER_SPAN;
  const out: Array<string> = [
    `<line x1="${VERNIER_PAD}" y1="18" x2="${VERNIER_W - VERNIER_PAD}" y2="18" stroke="var(--s-ink-3)" stroke-width="1"/>`,
    `<line x1="${VERNIER_PAD}" y1="18" x2="${nx.toFixed(1)}" y2="18" stroke="var(--s-root)" stroke-width="1.4" stroke-opacity="0.75"/>`,
  ];

  for (let v = BPM_MIN; v <= BPM_MAX; v += 5) {
    const tx = VERNIER_PAD + ((v - BPM_MIN) / (BPM_MAX - BPM_MIN)) * VERNIER_SPAN;
    const major = v % 20 === 0;
    const mid = v % 10 === 0;
    const h = major ? 7 : mid ? 4.5 : 2.6;
    out.push(
      `<line x1="${tx.toFixed(1)}" y1="${(18 - h).toFixed(1)}" x2="${tx.toFixed(1)}" y2="18" stroke="${v <= bpm ? "var(--s-root)" : "var(--s-ink-2)"}" stroke-opacity="${major ? 0.65 : 0.3}" stroke-width="${major ? 1.1 : 0.8}"/>`,
    );
    if (v === 60 || v === 100 || v === 140) {
      out.push(
        `<text x="${tx.toFixed(1)}" y="27.5" text-anchor="middle" font-size="7.5" font-family="var(--mono)" fill="var(--s-ink-2)" opacity="0.6">${v}</text>`,
      );
    }
  }
  out.push(
    `<line x1="${nx.toFixed(1)}" y1="5" x2="${nx.toFixed(1)}" y2="21" stroke="var(--s-root)" stroke-width="1.8"/>`,
    `<polygon points="${(nx - 3.5).toFixed(1)},3 ${(nx + 3.5).toFixed(1)},3 ${nx.toFixed(1)},8" fill="var(--s-root)"/>`,
  );

  return out.join("");
};

/** Draws and tracks pointer & wheel gestures on the Engraved Vernier Tempo Ruler. */
const MountVernier = Mount.makeStream(
  "MountVernier",
  { args: { bpm: Schema.Finite } },
  (node: SVGSVGElement, initial, changes) =>
    Stream.callback<number>((queue) =>
      Effect.gen(function* () {
        let currentBpm = initial.bpm;
        let dragging = false;
        node.innerHTML = renderVernierSvg(currentBpm);

        const bpmFromClientX = (clientX: number): number => {
          const rect = node.getBoundingClientRect();
          const x = rect.width > 0 ? ((clientX - rect.left) / rect.width) * VERNIER_W : VERNIER_PAD;
          const frac = Num.clamp((x - VERNIER_PAD) / VERNIER_SPAN, { minimum: 0, maximum: 1 });

          return Math.round(BPM_MIN + frac * (BPM_MAX - BPM_MIN));
        };

        const onDown = (event: PointerEvent) => {
          if (event.button !== 0) {
            return;
          }
          dragging = true;
          node.setPointerCapture(event.pointerId);
          Queue.offerUnsafe(queue, bpmFromClientX(event.clientX));
        };

        const onMove = (event: PointerEvent) => {
          if (dragging) {
            Queue.offerUnsafe(queue, bpmFromClientX(event.clientX));
          }
        };

        const onUp = () => {
          dragging = false;
        };

        const onWheel = (event: WheelEvent) => {
          event.preventDefault();
          const delta = event.deltaY < 0 ? 2 : -2;
          Queue.offerUnsafe(
            queue,
            Num.clamp(currentBpm + delta, { minimum: BPM_MIN, maximum: BPM_MAX }),
          );
        };

        node.addEventListener("pointerdown", onDown);
        node.addEventListener("pointermove", onMove);
        node.addEventListener("pointerup", onUp);
        node.addEventListener("pointercancel", onUp);
        node.addEventListener("wheel", onWheel, { passive: false });

        yield* Effect.addFinalizer(() =>
          Effect.sync(() => {
            node.removeEventListener("pointerdown", onDown);
            node.removeEventListener("pointermove", onMove);
            node.removeEventListener("pointerup", onUp);
            node.removeEventListener("pointercancel", onUp);
            node.removeEventListener("wheel", onWheel);
          }),
        );

        yield* Stream.runForEach(changes, (next) =>
          Effect.sync(() => {
            currentBpm = next.bpm;
            node.innerHTML = renderVernierSvg(currentBpm);
          }),
        ).pipe(Effect.forkScoped);
      }),
    ),
);

/** Animates the living acoustic wave SVG string at 60fps in sympathy with live playback energy. */
const AnimateAudioWave = Mount.makeStream(
  "AnimateAudioWave",
  { args: { muted: Schema.Boolean } },
  (node: SVGSVGElement, initial, changes) =>
    Stream.callback<never>(() =>
      Effect.gen(function* () {
        let muted = initial.muted;
        let rafId: number | undefined;

        const tick = (nowMs: number) => {
          node.innerHTML = renderAudioWaveSvg(muted, acousticEnergy.value, nowMs);

          if (!muted) {
            rafId = requestAnimationFrame(tick);
          } else {
            rafId = undefined;
          }
        };

        const start = () => {
          if (rafId !== undefined) {
            cancelAnimationFrame(rafId);
            rafId = undefined;
          }
          tick(performance.now());
        };

        start();

        yield* Effect.addFinalizer(() =>
          Effect.sync(() => {
            if (rafId !== undefined) {
              cancelAnimationFrame(rafId);
            }
          }),
        );

        yield* Stream.runForEach(changes, (next) =>
          Effect.sync(() => {
            muted = next.muted;
            start();
          }),
        ).pipe(Effect.forkScoped);
      }),
    ),
);

export const InstrumentDeckMessage = UiSchema.TaggedEnum({
  ChangedPlayer: { transport: Transport },
  ClickedPlay: {},
  ClickedClamp: {},
  ClickedAudio: {},
  ChangedBpm: { bpm: Schema.Finite },
  PressedVernierKey: { key: Schema.String, shift: Schema.Boolean },
  ClickedInkKey: {},
});

export const InstrumentDeckEvents = UiSchema.TaggedEnum({
  ToggledMute: {},
  CycledInkMode: {},
});

const formatLoopRange = (
  loop: readonly [number, number],
  measures: ReadonlyArray<typeof MeasureSpan.Type>,
): string => {
  const first = measures.find((m) => m.end > loop[0] + 1e-3);
  const last = measures.findLast((m) => m.start < loop[1] - 1e-3);

  if (!first || !last) {
    return "CLAMPED";
  }

  return first.index === last.index ? `${first.index + 1}` : `${first.index + 1}–${last.index + 1}`;
};

/**
 * Engraved Precision Instrument Deck beneath the Reed Loom:
 * Mechanical transport latch (`RUN` / `HOLD`), barline loop clamp (`CLAMP`), living vibrating acoustic audio string
 * (`MUTE` / `LIVE`), engraved Vernier tempo ruler (`55–145 bpm`), and clickable borderless Harmonic Plume key.
 */
export const InstrumentDeck = Html.component({
  name: "InstrumentDeck",
  props: Schema.Struct({
    chapters: Schema.Array(ChapterSpan),
    measures: Schema.Array(MeasureSpan),
    selection: Schema.NullOr(Span),
    mode: InkModeSchema,
    muted: Schema.Boolean,
  }),
  model: Schema.Struct({ transport: Transport }),
  message: InstrumentDeckMessage,
  events: InstrumentDeckEvents,
}).make({
  init: () => ({ transport: IDLE }),
  update: {
    ChangedPlayer: ($, { transport }) => $.evolve({ transport }),
    ClickedPlay: ($) => $.run(ControlPlayer.make({ control: Control.Toggle() })),
    ClickedClamp: ($) => {
      const { loop, time } = $.model.transport;

      if (loop) {
        return $.run(ControlPlayer.make({ control: Control.SetLoop({ loop: null }) }));
      }
      if ($.props.selection) {
        return $.run(ControlPlayer.make({ control: Control.SetLoop({ loop: $.props.selection }) }));
      }
      const chapter =
        $.props.chapters.find((c) => time >= c.start && time < c.end) ?? $.props.chapters[0];
      const fallbackMeasure = $.props.measures[0];
      const span: readonly [number, number] | undefined = chapter
        ? [chapter.start, chapter.end]
        : fallbackMeasure
          ? [fallbackMeasure.start, fallbackMeasure.end]
          : undefined;

      return span
        ? $.run(ControlPlayer.make({ control: Control.SetLoop({ loop: span }) }))
        : $.model;
    },
    ClickedAudio: ($) => $.emit(InstrumentDeckEvents.ToggledMute()),
    ChangedBpm: ($, { bpm }) => {
      const clamped = Num.clamp(Math.round(bpm), { minimum: BPM_MIN, maximum: BPM_MAX });

      return $.run(ControlPlayer.make({ control: Control.SetRate({ rate: clamped / BASE_BPM }) }));
    },
    PressedVernierKey: ($, { key, shift }) => {
      const current = Math.round(BASE_BPM * $.model.transport.rate);
      const step = stepOf(key) * (shift ? 10 : 2);

      if (step === 0) {
        return $.model;
      }
      const next = Num.clamp(current + step, { minimum: BPM_MIN, maximum: BPM_MAX });

      return $.run(ControlPlayer.make({ control: Control.SetRate({ rate: next / BASE_BPM }) }));
    },
    ClickedInkKey: ($) => $.emit(InstrumentDeckEvents.CycledInkMode()),
  },
  subscriptions: () => [
    Subscription.make(
      "deck-player",
      Stream.unwrap(Effect.map(Effect.service(Playback), (playback) => playback.changes)).pipe(
        Stream.map((transport) => InstrumentDeckMessage.ChangedPlayer({ transport })),
      ),
    ),
  ],
  view: (h, { transport }) => {
    const { playing, rate, loop } = transport;
    const { measures, mode, muted } = h.props;
    const bpm = Num.clamp(Math.round(BASE_BPM * rate), { minimum: BPM_MIN, maximum: BPM_MAX });

    return h.div.class("deck").children(
      h.div.class("deck-left").children(
        h.button
          .class("inst-trigger")
          .attrs({
            type: "button",
            "data-active": String(playing),
            title: "Play / Arrest (Space)",
          })
          .on("click", InstrumentDeckMessage.ClickedPlay())
          .children(
            h.svg
              .attrs({ width: "14", height: "14", viewBox: "0 0 14 14", "aria-hidden": "true" })
              .children(
                playing
                  ? [
                      h.line.attrs({
                        x1: "4.5",
                        y1: "2.5",
                        x2: "4.5",
                        y2: "11.5",
                        stroke: "currentColor",
                        "stroke-width": "1.8",
                        "stroke-linecap": "round",
                      }),
                      h.line.attrs({
                        x1: "9.5",
                        y1: "2.5",
                        x2: "9.5",
                        y2: "11.5",
                        stroke: "currentColor",
                        "stroke-width": "1.8",
                        "stroke-linecap": "round",
                      }),
                    ]
                  : [
                      h.polygon.attrs({
                        points: "3.5,2.2 11.5,7 3.5,11.8",
                        fill: "none",
                        stroke: "currentColor",
                        "stroke-width": "1.45",
                        "stroke-linejoin": "round",
                      }),
                    ],
              ),
            h.span.children(playing ? "RUN" : "HOLD"),
          ),
        h.span.class("deck-sep"),
        h.button
          .class("inst-trigger")
          .attrs({
            type: "button",
            "data-active": String(loop !== null),
            title: loop
              ? "Release barline loop clamp"
              : h.props.selection
                ? "Clamp loop on selection (L)"
                : "Clamp loop on current section",
          })
          .on("click", InstrumentDeckMessage.ClickedClamp())
          .children(
            h.svg
              .attrs({
                width: "16",
                height: "12",
                viewBox: "0 0 16 12",
                fill: "none",
                stroke: "currentColor",
                "stroke-width": "1.35",
                "aria-hidden": "true",
              })
              .children(
                h.path.attr("d", "M4.5 1.5H2v9h2.5M11.5 1.5H14v9h-2.5"),
                h.line.attrs({
                  x1: "5",
                  y1: "6",
                  x2: "11",
                  y2: "6",
                  "stroke-dasharray": "2 1.5",
                }),
              ),
            h.span.children(loop ? formatLoopRange(loop, measures) : "CLAMP"),
          ),
        h.span.class("deck-sep"),
        h.button
          .class("inst-trigger")
          .attrs({
            type: "button",
            "data-active": String(!muted),
            title: "Pluck audio on / off",
          })
          .on("click", InstrumentDeckMessage.ClickedAudio())
          .children(
            h.svg
              .attrs({ width: "24", height: "14", viewBox: "0 0 24 14", "aria-hidden": "true" })
              .onMount(AnimateAudioWave({ muted })),
            h.span.children(muted ? "MUTE" : "LIVE"),
          ),
      ),
      h.div
        .class("vernier-wrap")
        .attr("title", `Drag or scroll to bend tempo (${BPM_MIN}–${BPM_MAX} bpm)`)
        .children(
          h.svg
            .class("vernier-svg")
            .attrs({
              viewBox: `0 0 ${VERNIER_W} 30`,
              role: "slider",
              tabindex: "0",
              "aria-label": "Tempo",
              "aria-valuemin": String(BPM_MIN),
              "aria-valuemax": String(BPM_MAX),
              "aria-valuenow": String(bpm),
              "aria-valuetext": `${bpm} bpm`,
            })
            .on(
              "keydown",
              ({ key, shift }) =>
                stepOf(key) === 0
                  ? undefined
                  : InstrumentDeckMessage.PressedVernierKey({ key, shift }),
              { preventDefault: true },
            )
            .onMount(
              MountVernier({ bpm }).pipe(
                Mount.map((nextBpm) => InstrumentDeckMessage.ChangedBpm({ bpm: nextBpm })),
              ),
            ),
          h.span
            .class("vernier-readout")
            .children(String(bpm), " ", h.span.class("vernier-unit").children("bpm")),
        ),
      h.div.class("deck-right").children(
        h.button
          .class("ink-key")
          .attrs({
            type: "button",
            title: "Click to cycle Harmonic Ink mode",
            style: mode === "clean" ? "opacity: 0.38" : "opacity: 1",
          })
          .on("click", InstrumentDeckMessage.ClickedInkKey())
          .children(
            h.span.children(
              h.span
                .class("plume-swatch")
                .attr("style", "background:linear-gradient(90deg,var(--s-root),transparent)"),
              h.span.attr("style", "color:var(--s-root)").children("R"),
            ),
            h.span.children(
              h.span
                .class("plume-swatch")
                .attr("style", "background:linear-gradient(90deg,var(--s-third),transparent)"),
              h.span.attr("style", "color:var(--s-third)").children("3"),
            ),
            h.span.children(
              h.span
                .class("plume-swatch")
                .attr("style", "background:linear-gradient(90deg,var(--s-ext),transparent)"),
              h.span.attr("style", "color:var(--s-ext)").children("7"),
            ),
          ),
      ),
    );
  },
});
