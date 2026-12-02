import { Subscription } from "@effect/ui";
import { Html } from "@effect/ui/html";
import { UiSchema } from "@effect/ui";
import { parse } from "@svjeez/tab";
import type { Score } from "@svjeez/tab";
import { Effect, Schema, Stream } from "effect";
import { readChord } from "../audio/song.ts";
import { Playback } from "../stage/playback.ts";
import { dots, FRETS, harmonyOf, MODES, scaleOf } from "./dots.ts";
import {
  ChangeFretboard,
  Fretboard as FretboardService,
  FretboardChange,
  FretboardState,
  INITIAL,
} from "./mode.ts";
import { classOf, nameOf, tuningPitches } from "@svjeez/tab";

const CELL = 56;
const NUT = 48;
const TOP = 16;
const GAP = 26;
const fix = (value: number) => String(Math.round(value * 10) / 10);
const MARKS = [3, 5, 7, 9, 15];

export const FretboardMessage = UiSchema.TaggedEnum({
  ChangedFretboard: { state: FretboardState },
  ChangedPlayer: { beat: Schema.NullOr(Schema.Finite), playing: Schema.Boolean },
  PickedMode: { change: FretboardChange },
});

/**
 * The neck docked at the top of the page: the strings of the tuning, frets 0 to 15, the beat's notes as filled dots and, by mode,
 * the chord's tones or the scale across the neck. It follows the beat playing, or the selection's first beat when
 * stopped, and hears the player and its mode itself, so playing re-renders the neck and not the page.
 */
export const Fretboard = Html.component({
  name: "Fretboard",
  props: Schema.Struct({
    score: Schema.String,
    /** Open strings, highest first. */
    tuning: Schema.Array(Schema.String),
    /** The selection's first beat, when there is one. */
    selected: Schema.NullOr(Schema.Finite),
    /** The chord being vamped on, which the neck shows in place of the beat's. */
    vamp: Schema.NullOr(Schema.String),
  }),
  model: Schema.Struct({
    state: FretboardState,
    beat: Schema.NullOr(Schema.Finite),
    playing: Schema.Boolean,
  }),
  message: FretboardMessage,
}).make({
  init: () => ({ state: INITIAL, beat: null, playing: false }),
  update: {
    ChangedFretboard: ($, { state }) => $.evolve({ state }),
    ChangedPlayer: ($, { beat, playing }) => $.evolve({ beat, playing }),
    PickedMode: ($, { change }) => $.run(ChangeFretboard.make({ change })),
  },
  subscriptions: () => [
    Subscription.make(
      "fretboard",
      Stream.unwrap(
        Effect.map(Effect.service(FretboardService), (service) => service.changes),
      ).pipe(Stream.map((state) => FretboardMessage.ChangedFretboard({ state }))),
    ),
    Subscription.make(
      "player",
      Stream.unwrap(Effect.map(Effect.service(Playback), (playback) => playback.changes)).pipe(
        Stream.map(({ beat, playing }) =>
          FretboardMessage.ChangedPlayer({ beat: beat?.index ?? null, playing }),
        ),
        Stream.changes,
      ),
    ),
  ],
  view: (h, { state, beat, playing }) => {
    const { mode } = state;

    if (mode === "off") {
      return h.div.class("fretboard").attr("hidden", "");
    }
    const { score, tuning, selected, vamp } = h.props;
    const index = playing ? (beat ?? 0) : (selected ?? beat ?? 0);
    let parsed: Score | undefined;

    try {
      parsed = parse(score);
    } catch {
      // Mid-edit text that doesn't read yet: the neck shows no notes until it does.
    }
    const here = parsed ? harmonyOf(parsed, index) : { chord: undefined, key: undefined };
    const vamped = vamp === null ? undefined : readChord(vamp);
    const notes = vamped
      ? []
      : (parsed?.measures.flatMap((measure) => measure.beats)[index]?.notes ?? []);
    const chord = vamped ?? here.chord;
    const { key } = here;
    const scale = mode === "scale" ? scaleOf(chord, key) : undefined;
    const list = dots({ tuning, notes, chord, key, mode });
    const open = tuningPitches(tuning);
    const bottom = TOP + (open.length - 1) * GAP;
    const width = NUT + FRETS * CELL + 8;
    const x = (fret: number) => (fret === 0 ? NUT - 18 : NUT + (fret - 0.5) * CELL);
    const y = (string: number) => TOP + (string - 1) * GAP;
    const middle = (TOP + bottom) / 2;
    const span = bottom - TOP;

    return h.div.class("fretboard").children(
      h.div.class("fb-head").children(
        h.span
          .class("fb-chord")
          .children(
            chord?.name ?? (key ? key.name : "No chord"),
            scale &&
              h.span
                .class("muted")
                .children(` · ${nameOf(scale.root, { octave: false })} ${scale.name}`),
          ),
        h.div
          .class("fb-modes")
          .attr("role", "group")
          .attr("aria-label", "Fretboard shows")
          .children(
            MODES.map(({ mode: option, label }) =>
              h.button
                .class("fb-mode")
                .key(option)
                .attrs({ type: "button", "aria-pressed": String(option === mode) })
                .on(
                  "click",
                  FretboardMessage.PickedMode({ change: FretboardChange.Set({ mode: option }) }),
                )
                .children(label),
            ),
          ),
      ),
      h.svg
        .attrs({
          viewBox: `0 0 ${width} ${bottom + TOP + 22}`,
          role: "img",
          "aria-label": `Fretboard, ${open.length} strings`,
        })
        .children(
          MARKS.map((fret) =>
            h.circle
              .class("fb-inlay")
              .key(`i${fret}`)
              .attrs({ cx: fix(x(fret)), cy: fix(middle), r: "5" }),
          ),
          [0.3, 0.7].map((share) =>
            h.circle
              .class("fb-inlay")
              .key(`d${share}`)
              .attrs({ cx: fix(x(12)), cy: fix(TOP + span * share), r: "5" }),
          ),
          Array.from({ length: FRETS + 1 }, (_, fret) =>
            h.line
              .class(fret === 0 ? "fb-nut" : "fb-fret")
              .key(`f${fret}`)
              .attrs({
                x1: String(NUT + fret * CELL),
                x2: String(NUT + fret * CELL),
                y1: String(TOP),
                y2: String(bottom),
              }),
          ),
          open.map((pitch, at) =>
            h.g.key(`s${at}`).children(
              h.line.class("fb-string").attrs({
                x1: String(NUT),
                x2: String(NUT + FRETS * CELL),
                y1: String(y(at + 1)),
                y2: String(y(at + 1)),
                "stroke-width": fix(0.8 + (at * 1.2) / Math.max(1, open.length - 1)),
              }),
              h.svgText
                .class("fb-label")
                .attrs({
                  x: "10",
                  y: String(y(at + 1)),
                  "text-anchor": "middle",
                  "dominant-baseline": "central",
                })
                .children(nameOf(classOf(pitch), { octave: false })),
            ),
          ),
          Array.from({ length: FRETS }, (_, at) =>
            h.svgText
              .class("fb-label")
              .key(`n${at}`)
              .attrs({ x: fix(x(at + 1)), y: String(bottom + 20), "text-anchor": "middle" })
              .children(String(at + 1)),
          ),
          list.map((dot) =>
            h.g
              .class("fb-dot", dot.kind, dot.root && "root")
              .key(`${dot.string}/${dot.fret}`)
              .children(
                h.circle.attrs({
                  cx: fix(x(dot.fret)),
                  cy: String(y(dot.string)),
                  r: dot.kind === "beat" ? "11" : "9",
                }),
                h.svgText
                  .attrs({
                    x: fix(x(dot.fret)),
                    y: String(y(dot.string)),
                    "text-anchor": "middle",
                    "dominant-baseline": "central",
                  })
                  .children(dot.label),
              ),
          ),
        ),
    );
  },
});
