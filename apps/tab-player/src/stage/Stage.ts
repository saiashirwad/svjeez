import { Mount } from "@effect/ui";
import type { Html } from "@effect/ui/html";
import { areasOf, beatNear, parse, rangeOf } from "@svjeez/tab";
import type { BeatRange as Range, Timeline } from "@svjeez/tab";
import { overlay, pointIn, rowPlayer } from "@svjeez/tab/page";
import type { Overlay, TabPlayer } from "@svjeez/tab/page";
import { Effect, Queue, Result, Schema, Stream } from "effect";
import { Drawing } from "../queries/DrawTab.ts";
import type { Row } from "../doc/render.ts";
import { BeatRange } from "../doc/layers.ts";
import { drawMarks, noteNear, NoteMark } from "./notes.ts";
import type { NoteAt } from "./notes.ts";
import { Playback } from "./playback.ts";
import { Sound } from "../audio/Sound.ts";
import { songOf } from "../audio/song.ts";
import { chordAt } from "../audio/vamp.ts";
import { targetAt } from "../menu/targets.ts";
import type { Bracket } from "../study/StudyShapes.ts";

/**
 * What happened on the tab: a drawing went in, a drag selected beats, a click put the cursor somewhere (and let go of
 * the selection), or a right click picked what a menu acts on.
 */
export type TabFact =
  | { readonly _tag: "Drew" }
  | { readonly _tag: "Selected"; readonly range: Range }
  | { readonly _tag: "Clicked" }
  | { readonly _tag: "ChordClicked"; readonly beat: number }
  /** A measure's expand icon or a double click on it asks for the study view; `measure` counts from 0. */
  | { readonly _tag: "StudyAsked"; readonly measure: number }
  /** The pointer is over a note, or has left them; the beat counts across the piece from 0. */
  | { readonly _tag: "NoteHovered"; readonly note: NoteAt | null }
  /** A click landed on a note. */
  | { readonly _tag: "NoteClicked"; readonly note: NoteAt }
  | { readonly _tag: "ContextClicked"; readonly range: Range | null };

const TabArgs = {
  drawing: Drawing,
  /** The score and tuning the page holds, which the sound is made from. */
  score: Schema.String,
  tuning: Schema.Array(Schema.String),
  selection: Schema.NullOr(BeatRange),
  /** The beat of the chord symbol being vamped on, which is drawn lit. */
  vamp: Schema.NullOr(Schema.Finite),
  /** Notes lit over the tab by the sidebar's Harmony tab. */
  marks: Schema.Array(NoteMark),
  /** The brackets of the Positions layer, over the staff, in the drawing's coordinates. */
  brackets: Schema.Array(
    Schema.Struct({
      index: Schema.Int,
      row: Schema.Int,
      numeral: Schema.String,
      left: Schema.Finite,
      right: Schema.Finite,
      top: Schema.Finite,
    }),
  ),
  color: Schema.String,
  opacity: Schema.Finite,
};

type TabArgs = Schema.Struct.Type<typeof TabArgs>;

/** A press waits to see whether it is a click (the cursor goes there) or a drag (it selects from its beat). */
type Gesture = { kind: "press"; anchor: number } | { kind: "select"; anchor: number };

/**
 * Scrolls the window so line `line` of the tab sits in the middle of what the fretboard and the footer leave visible.
 * A line taller than that space starts at its top.
 */
const follow = (svg: SVGSVGElement, timeline: Timeline, line: number) => {
  const extent = timeline.lines[line];

  if (!extent) {
    return;
  }
  const box = svg.getBoundingClientRect();
  const scale = box.height / svg.viewBox.baseVal.height;
  const covered = Math.max(
    0,
    ...[...document.querySelectorAll(".fretboard:not([hidden])")].map(
      (sticky) => sticky.getBoundingClientRect().bottom,
    ),
  );
  const floor =
    document.querySelector(".bar-map")?.getBoundingClientRect().top ?? window.innerHeight;
  const top = box.top + extent.top * scale;
  const height = (extent.bottom - extent.top) * scale;
  const room = floor - covered;
  const target = height > room ? covered + 16 : covered + (room - height) / 2;

  window.scrollBy({ top: top - target, behavior: "smooth" });
};

interface Shown {
  readonly args: TabArgs;
  /** The layer over the rows, in the drawing's coordinates: where pointer positions are read. */
  readonly svg: SVGSVGElement;
  readonly player: TabPlayer;
  readonly marks: Overlay;
  readonly unfollow: () => void;
}

const SVG = "http://www.w3.org/2000/svg";

/**
 * The tab as a stack: a layer for the cursor and the measure playing, the rows over it, and a layer for the selection
 * over them. `show` puts a drawing in, keeping every row whose key it still has and drawing only the new ones: at once
 * when they are on screen or near it, otherwise when they scroll near or the page is idle. Off-screen rows skip layout
 * and paint.
 */
export const stackIn = (node: HTMLElement) => {
  const stack = document.createElement("div");
  const under = document.createElementNS(SVG, "svg");
  const rows = document.createElement("div");
  const over = document.createElementNS(SVG, "svg");
  stack.className = "stack";
  under.classList.add("under");
  rows.className = "rows";
  over.classList.add("over");
  stack.append(under, rows, over);
  node.replaceChildren(stack);
  const rowOf = new Map<Element, Row>();
  const byKey = new Map<string, HTMLElement>();
  let waiting: Array<HTMLElement> = [];
  let idle: ReturnType<typeof setTimeout> | undefined;

  const fill = (element: Element) => {
    const row = rowOf.get(element);

    if (row && element.childElementCount === 0) {
      element.innerHTML = row.svg();
    }
    seen.unobserve(element);
  };
  const seen = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          fill(entry.target);
        }
      }
    },
    { rootMargin: "100% 0px" },
  );
  // Fills the rest a few at a time, nearest the screen first, so no task runs long.
  const fillIdle = () => {
    const end = performance.now() + 12;

    while (waiting.length > 0 && performance.now() < end) {
      const next = waiting.shift();

      if (next?.isConnected) {
        fill(next);
      }
    }
    idle = waiting.length > 0 ? setTimeout(fillIdle, 0) : undefined;
  };

  return {
    under,
    rows,
    over,
    show: (drawing: Drawing) => {
      const { width, height } = drawing;
      // Where the screen is, in the drawing's coordinates, measured before anything changes.
      const box = stack.getBoundingClientRect();
      const from = -box.top - innerHeight;
      const to = -box.top + 2 * innerHeight;
      const unused = new Map(byKey);
      byKey.clear();
      rowOf.clear();
      let place = rows.firstElementChild;
      const fresh: Array<HTMLElement> = [];

      for (const row of drawing.rows) {
        const kept = unused.get(row.key);
        unused.delete(row.key);
        const element = kept ?? document.createElement("div");

        if (!kept) {
          element.className = "row";
          element.style.height = `${row.height}px`;
          element.style.containIntrinsicSize = `${width}px ${row.height}px`;
          fresh.push(element);
        }
        byKey.set(row.key, element);
        rowOf.set(element, row);

        if (element === place) {
          place = place.nextElementSibling;
        } else {
          rows.insertBefore(element, place);
        }
      }
      for (const element of unused.values()) {
        seen.unobserve(element);
        element.remove();
      }
      for (const layer of [under, over]) {
        layer.setAttribute("viewBox", `0 0 ${width} ${height}`);
      }
      const near = fresh.filter((element) => {
        const row = rowOf.get(element);

        return row !== undefined && row.top + row.height > from && row.top < to;
      });
      near.forEach(fill);
      const later = new Set(near);
      const middle = (from + to) / 2;
      waiting = [...byKey.values()]
        .filter((element) => element.childElementCount === 0 && !later.has(element))
        .sort(
          (a, b) =>
            Math.abs((rowOf.get(a)?.top ?? 0) - middle) -
            Math.abs((rowOf.get(b)?.top ?? 0) - middle),
        );
      waiting.forEach((element) => seen.observe(element));
      clearTimeout(idle);
      idle = waiting.length > 0 ? setTimeout(fillIdle, 0) : undefined;
    },
    stop: () => {
      clearTimeout(idle);
      seen.disconnect();
    },
  };
};

/** Puts a player on a drawing in `stack` that carries on from `before`: time, playing, rate and loop. */
const playDrawing = (
  stack: ReturnType<typeof stackIn>,
  args: TabArgs,
  before: TabPlayer | undefined,
) => {
  const state = before?.state;
  before?.destroy();
  const { timeline, marks } = args.drawing;
  const player = rowPlayer(stack.under, stack.rows, timeline, {
    marks,
    time: Math.min(state?.time ?? 0, timeline.duration),
    ...(state && { rate: state.rate }),
    ...(state?.loop && state.loop[1] <= timeline.duration && { loop: state.loop }),
  });

  if (state?.playing) {
    player.play();
  }
  let followed = "";
  // While it plays, the chord symbol in effect is lit; one on a row not drawn yet lights from the next beat.
  const written = Result.getOrElse(
    Result.try(() => parse(args.score).measures.flatMap((measure) => measure.beats)),
    () => [],
  );
  let lit: Element | undefined;
  let measure: number | undefined;
  const stop = player.subscribe(({ playing, beat }) => {
    const key = `${playing}:${beat?.line}`;

    if (key !== followed && playing && beat) {
      follow(stack.over, timeline, beat.line);
    }
    followed = key;
    const chord = playing && beat ? chordAt(written, beat.index) : undefined;
    const id = chord && chordIdOf(timeline, chord.beat);
    const symbol = (id && stack.rows.querySelector(`[data-svz-id="${id}"]`)) || undefined;

    // The shade moves to a new measure by fading in there.
    if (beat && beat.measure !== measure) {
      stack.under.querySelector("rect")?.animate([{ opacity: 0 }, { opacity: 1 }], {
        duration: 160,
        easing: "ease-out",
      });
    }
    measure = beat?.measure;

    if (symbol !== lit) {
      lit?.classList.remove("playing");
      symbol?.classList.add("playing");
      lit = symbol;
    }
  });
  const unfollow = () => {
    stop();
    lit?.classList.remove("playing");
  };

  return { svg: stack.over, player, unfollow };
};

/** The id a beat's chord symbol is drawn with: its measure, and its place among the measure's beats. */
const chordIdOf = (timeline: Timeline, beat: number) => {
  const at = timeline.beats[beat];
  const first = at && timeline.beats.find((candidate) => candidate.measure === at.measure);

  return at && first ? `chord.${at.measure}.${beat - first.index}` : undefined;
};

/** Where the tab's measure icon sits over a measure: above its staff, at its right end. */
const ICON = 22;

/** The measure under a point of the drawing, a little above and below its staff too, where chord symbols sit. */
const measureAt = (timeline: Timeline, [x, y]: readonly [number, number]) =>
  timeline.measures.find((measure) => {
    const line = timeline.lines[measure.line];

    return (
      line !== undefined &&
      x >= measure.left &&
      x <= measure.right &&
      y >= line.top - 2 * ICON &&
      y <= line.bottom + ICON
    );
  });

/** A press on a chord symbol vamps on it, a drag selects beats, a click puts the cursor there, and a right click says what the menu acts on. */
const listen = (
  node: HTMLElement,
  latest: () => Shown | undefined,
  report: (fact: TabFact) => void,
) => {
  let gesture: Gesture | undefined;
  const pointOf = (event: MouseEvent) => {
    const shown = latest();

    return shown && { shown, at: pointIn(shown.svg, event.clientX, event.clientY) };
  };
  const context = (event: MouseEvent) => {
    const hit = pointOf(event);

    if (hit) {
      const { drawing, selection } = hit.shown.args;
      report({
        _tag: "ContextClicked",
        range: targetAt(drawing.timeline, hit.at, selection ?? undefined, event.shiftKey) ?? null,
      });
    }
  };
  const down = (event: PointerEvent) => {
    // A right click, or a control click on a Mac, opens the menu instead.
    const hit = event.button !== 0 || event.ctrlKey ? undefined : pointOf(event);
    const symbol =
      hit &&
      document
        .elementsFromPoint(event.clientX, event.clientY)
        .map((element) => element.closest("[data-svz-id^='chord.']"))
        .find((found) => found !== null)
        ?.getAttribute("data-svz-id");

    if (hit && symbol) {
      const { timeline } = hit.shown.args.drawing;
      const [, measure, at] = symbol.split(".").map(Number);
      const beat = timeline.beats.filter((candidate) => candidate.measure === measure)[at ?? 0];

      if (beat) {
        report({ _tag: "ChordClicked", beat: beat.index });
      }

      return;
    }
    const beat = hit && beatNear(hit.shown.args.drawing.timeline, hit.at);

    if (!hit || !beat) {
      return;
    }
    node.setPointerCapture(event.pointerId);
    const current = hit.shown.args.selection;

    // Shift grows the selection to the beat; otherwise a drag from here selects.
    if (event.shiftKey && current) {
      gesture = { kind: "select", anchor: current.from };
      report({ _tag: "Selected", range: rangeOf(current.from, beat.index) });
    } else {
      gesture = { kind: "press", anchor: beat.index };
    }
  };
  const move = (event: PointerEvent) => {
    const hit = gesture && pointOf(event);
    const near = hit && beatNear(hit.shown.args.drawing.timeline, hit.at);

    if (!gesture || !near || (gesture.kind === "press" && near.index === gesture.anchor)) {
      return;
    }
    gesture = { kind: "select", anchor: gesture.anchor };
    report({ _tag: "Selected", range: rangeOf(gesture.anchor, near.index) });
  };
  const up = (event: PointerEvent) => {
    const hit = gesture?.kind === "press" ? pointOf(event) : undefined;

    if (hit) {
      hit.shown.player.scrub(hit.at);
      report({ _tag: "Clicked" });
      const note = noteNear(hit.shown.args.drawing.timeline, hit.shown.args.tuning.length, hit.at);

      if (note) {
        report({ _tag: "NoteClicked", note });
      }
    }
    gesture = undefined;
  };
  const cancel = () => {
    gesture = undefined;
  };
  // The measure under the pointer shows an expand icon at its top right; it and a double click open the study view.
  const stack = node.querySelector(".stack");
  const study = document.createElement("button");
  let hovered: number | undefined;
  study.className = "study-open";
  study.hidden = true;
  study.type = "button";
  study.title = "Study this measure";
  study.setAttribute("aria-label", "Study this measure");
  study.innerHTML =
    '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M9.5 2.5h4v4M6.5 13.5h-4v-4M13.5 2.5L9 7M2.5 13.5L7 9"/></svg>';
  stack?.append(study);
  let over: NoteAt | undefined;
  const hover = (event: PointerEvent) => {
    const hit = pointOf(event);
    const note =
      hit && noteNear(hit.shown.args.drawing.timeline, hit.shown.args.tuning.length, hit.at);

    if (note?.beat !== over?.beat || note?.string !== over?.string) {
      over = note;
      report({ _tag: "NoteHovered", note: note ?? null });
    }
    const { drawing } = hit?.shown.args ?? {};
    const measure = hit && drawing && measureAt(drawing.timeline, hit.at);
    const line = measure && drawing?.timeline.lines[measure.line];
    hovered = measure?.index;

    if (!measure || !line || !drawing || !stack) {
      study.hidden = true;

      return;
    }
    const scale = stack.getBoundingClientRect().width / drawing.width;
    study.style.left = `${(measure.right - ICON - 2) * scale}px`;
    study.style.top = `${(line.top - ICON) * scale}px`;
    study.hidden = false;
  };
  const leave = () => {
    study.hidden = true;

    if (over) {
      over = undefined;
      report({ _tag: "NoteHovered", note: null });
    }
  };
  const ask = () => {
    if (hovered !== undefined) {
      report({ _tag: "StudyAsked", measure: hovered });
    }
  };
  const doubleClick = (event: MouseEvent) => {
    const hit = pointOf(event);
    const measure = hit && measureAt(hit.shown.args.drawing.timeline, hit.at);

    if (measure) {
      report({ _tag: "StudyAsked", measure: measure.index });
    }
  };
  // A press on the icon is not a press on the tab.
  study.addEventListener("pointerdown", (event) => event.stopPropagation());
  study.addEventListener("pointerup", (event) => event.stopPropagation());
  study.addEventListener("click", ask);
  node.addEventListener("pointermove", hover);
  node.addEventListener("pointerleave", leave);
  node.addEventListener("dblclick", doubleClick);
  node.addEventListener("contextmenu", context);
  node.addEventListener("pointerdown", down);
  node.addEventListener("pointermove", move);
  node.addEventListener("pointerup", up);
  node.addEventListener("pointercancel", cancel);

  return () => {
    study.remove();
    node.removeEventListener("pointermove", hover);
    node.removeEventListener("pointerleave", leave);
    node.removeEventListener("dblclick", doubleClick);
    node.removeEventListener("contextmenu", context);
    node.removeEventListener("pointerdown", down);
    node.removeEventListener("pointermove", move);
    node.removeEventListener("pointerup", up);
    node.removeEventListener("pointercancel", cancel);
  };
};

/**
 * Hosts the drawn tab: writes the SVG, puts a player on it for `Playback`, marks the selection, follows the playing
 * line, and reports gestures. A new drawing swaps the player and keeps where playback was.
 */
export const AttachTab = Mount.makeStream(
  "AttachTab",
  { args: TabArgs },
  (node: HTMLElement, _args, changes) =>
    Stream.unwrap(
      Effect.gen(function* () {
        const playback = yield* Playback;
        const sound = yield* Sound;

        return Stream.callback<TabFact>((queue) =>
          Effect.gen(function* () {
            let shown: Shown | undefined;
            let heard = "";
            const stack = stackIn(node);
            // The chord being vamped on is lit by a rule on its id, so it holds on rows drawn later.
            const lit = document.createElement("style");
            node.append(lit);
            const marks = overlay(stack.over);
            // The Positions layer's brackets: "V ———┐" over each shape's notes, in the room above the staff.
            const positions = document.createElementNS(SVG, "g");
            positions.classList.add("positions");
            positions.setAttribute("pointer-events", "none");
            stack.over.append(positions);
            // Notes the Harmony tab lights, as rings; the pointer goes through them.
            const lighted = document.createElementNS(SVG, "g");
            lighted.setAttribute("pointer-events", "none");
            stack.over.append(lighted);
            const stop = listen(
              node,
              () => shown,
              (fact) => Queue.offerUnsafe(queue, fact),
            );
            yield* Effect.addFinalizer(() =>
              Effect.gen(function* () {
                stop();
                stack.stop();

                if (shown) {
                  shown.unfollow();
                  yield* playback.detach(shown.player);
                  shown.player.destroy();
                }
              }),
            );
            yield* Stream.runForEach(changes, (args) =>
              Effect.gen(function* () {
                if (shown?.args.drawing !== args.drawing) {
                  shown?.unfollow();
                  stack.show(args.drawing);
                  shown = { args, marks, ...playDrawing(stack, args, shown?.player) };
                  yield* playback.attach(shown.player);
                  // The sound follows the score: a new look or width of the same tab doesn't restart it, and a
                  // score the drawing hasn't caught up with is left for the drawing that does.
                  const key = JSON.stringify([args.score, args.tuning]);
                  const song = yield* Effect.try(() =>
                    songOf(args.drawing.timeline, parse(args.score), args.tuning),
                  ).pipe(Effect.orElseSucceed(() => undefined));

                  if (song && key !== heard) {
                    heard = key;
                    yield* sound.load(song);
                  }
                  Queue.offerUnsafe(queue, { _tag: "Drew" });
                } else {
                  shown = { ...shown, args };
                }
                positions.replaceChildren(
                  ...args.brackets.map(({ numeral, left, right, top }) => {
                    const bracket = document.createElementNS(SVG, "g");
                    const label = document.createElementNS(SVG, "text");
                    const line = document.createElementNS(SVG, "path");
                    const y = top - 15;
                    const end = Math.max(right, left + numeral.length * 8 + 12);
                    label.textContent = numeral;
                    label.setAttribute("x", String(left));
                    label.setAttribute("y", String(y));
                    label.setAttribute("dominant-baseline", "central");
                    line.setAttribute(
                      "d",
                      `M${left + numeral.length * 8 + 4} ${y}H${end}V${y + 6}`,
                    );
                    bracket.append(label, line);

                    return bracket;
                  }),
                );
                drawMarks(lighted, args.drawing.timeline, args.tuning.length, args.marks);
                const vamped =
                  args.vamp === null ? undefined : chordIdOf(args.drawing.timeline, args.vamp);
                lit.textContent = vamped
                  ? `[data-svz-id="${vamped}"] > * { fill: var(--accent); opacity: 1; }`
                  : "";
                if (args.selection) {
                  shown.marks.draw(areasOf(args.drawing.timeline, args.selection, 10), {
                    fill: args.color,
                    opacity: args.opacity,
                    radius: 3,
                    stroke: args.color,
                    strokeWidth: 1,
                    strokeOpacity: 0.6,
                  });
                } else {
                  shown.marks.clear();
                }
              }),
            ).pipe(Effect.forkScoped);
          }),
        );
      }),
    ),
);

/** The width to draw the tab at, measured before it shows and again, settled, when the window resizes. */
export const MeasureFrame = Mount.makeStream("MeasureFrame", {}, (node: HTMLElement) =>
  Stream.callback<number>((queue) =>
    Effect.acquireRelease(
      Effect.sync(() => {
        let id: ReturnType<typeof setTimeout> | undefined;
        const measure = () => Queue.offerUnsafe(queue, Math.max(360, Math.floor(node.clientWidth)));
        measure();
        const observer = new ResizeObserver(() => {
          clearTimeout(id);
          id = setTimeout(measure, 150);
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

/** The tab itself. Without a drawing it is an empty host, sized by the page, waiting for one. */
export const Stage = <M>(
  h: Html.H<M>,
  options: {
    readonly drawing: Drawing | undefined;
    readonly score: string;
    readonly tuning: ReadonlyArray<string>;
    readonly selection: Range | null;
    readonly vamp: number | null;
    readonly marks: ReadonlyArray<NoteMark>;
    readonly brackets: ReadonlyArray<Bracket>;
    readonly color: string;
    readonly opacity: number;
    readonly onFact: (fact: TabFact) => M;
  },
) => {
  const host = h.div.class("tab");
  const { drawing } = options;

  return drawing
    ? host.onMount(
        AttachTab({
          drawing,
          score: options.score,
          tuning: options.tuning,
          selection: options.selection,
          vamp: options.vamp,
          marks: options.marks,
          brackets: options.brackets,
          color: options.color,
          opacity: options.opacity,
        }).pipe(Mount.map(options.onFact)),
      )
    : host;
};
