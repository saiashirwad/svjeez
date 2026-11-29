import { Mount } from "@effect/ui";
import type { Html } from "@effect/ui/html";
import { areasOf, beatNear, rangeOf } from "@svjeez/tab";
import type { BeatRange as Range, Timeline } from "@svjeez/tab";
import { overlay, player as createPlayer, pointIn } from "@svjeez/tab/page";
import type { Overlay, TabPlayer } from "@svjeez/tab/page";
import { Effect, Queue, Schema, Stream } from "effect";
import { bindings } from "./bindings.ts";
import { TimelineSchema } from "../queries/DrawTab.ts";
import type { Drawing } from "../queries/DrawTab.ts";
import { BeatRange } from "../doc/layers.ts";
import { Playback } from "./playback.ts";
import { CLOCK } from "../doc/render.ts";
import { targetAt } from "../menu/targets.ts";

/** What happened on the tab: a drawing went in, a drag selected beats, or a right click picked what a menu acts on. */
export type TabFact =
  | { readonly _tag: "Drew" }
  | { readonly _tag: "Selected"; readonly range: Range }
  | { readonly _tag: "ContextClicked"; readonly range: Range | null };

const TabArgs = {
  svg: Schema.String,
  timeline: TimelineSchema,
  selection: Schema.NullOr(BeatRange),
  color: Schema.String,
  opacity: Schema.Number,
};

type TabArgs = Schema.Struct.Type<typeof TabArgs>;

type Gesture = { kind: "scrub"; resume: boolean } | { kind: "select"; anchor: number };

/** Keeps the window scrolled so line `line` of the tab is on screen, under the sticky bar. */
const follow = (svg: SVGSVGElement, timeline: Timeline, line: number) => {
  const extent = timeline.lines[line];

  if (!extent) {
    return;
  }
  const box = svg.getBoundingClientRect();
  const scale = box.height / svg.viewBox.baseVal.height;
  const bar = document.querySelector(".bar")?.getBoundingClientRect().height ?? 0;
  const top = box.top + extent.top * scale - bar - 16;
  const bottom = box.top + extent.bottom * scale + 16;

  if (top < 0) {
    window.scrollBy({ top, behavior: "smooth" });
  } else if (bottom > window.innerHeight) {
    window.scrollBy({ top: bottom - window.innerHeight, behavior: "smooth" });
  }
};

interface Shown {
  readonly args: TabArgs;
  readonly svg: SVGSVGElement;
  readonly player: TabPlayer;
  readonly marks: Overlay;
  readonly unfollow: () => void;
}

/** Puts a drawing into `node` with a player on it that carries on from `before`: time, playing, rate and loop. */
const mountDrawing = (node: HTMLElement, args: TabArgs, before: TabPlayer | undefined) => {
  const state = before?.state;
  before?.destroy();
  node.innerHTML = args.svg;
  const svg = node.querySelector("svg");

  if (!svg) {
    return undefined;
  }
  const { timeline } = args;
  const player = createPlayer(svg, timeline, {
    clock: CLOCK,
    time: Math.min(state?.time ?? 0, timeline.duration),
    ...(state && { rate: state.rate }),
    ...(state?.loop && state.loop[1] <= timeline.duration && { loop: state.loop }),
  });

  if (state?.playing) {
    player.play();
  }
  let followed = "";
  const unfollow = player.subscribe(({ playing, beat }) => {
    const key = `${playing}:${beat?.line}`;

    if (key !== followed && playing && beat) {
      follow(svg, timeline, beat.line);
    }
    followed = key;
  });

  return { svg, player, marks: overlay(svg), unfollow };
};

/** Drag to scrub, the select gesture to mark beats, and a right click to say what the menu acts on. */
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
      const { timeline, selection } = hit.shown.args;
      report({
        _tag: "ContextClicked",
        range: targetAt(timeline, hit.at, selection ?? undefined, event.shiftKey) ?? null,
      });
    }
  };
  const down = (event: PointerEvent) => {
    // A right click, or a control click on a Mac, opens the menu instead.
    const hit = event.button !== 0 || event.ctrlKey ? undefined : pointOf(event);

    if (!hit) {
      return;
    }
    node.setPointerCapture(event.pointerId);

    if (bindings.select(event)) {
      const anchor = beatNear(hit.shown.args.timeline, hit.at);

      if (anchor) {
        gesture = { kind: "select", anchor: anchor.index };
        report({ _tag: "Selected", range: rangeOf(anchor.index, anchor.index) });
      }

      return;
    }
    const { player } = hit.shown;
    gesture = { kind: "scrub", resume: player.state.playing };
    player.pause();
    player.scrub(hit.at);
  };
  const move = (event: PointerEvent) => {
    const hit = gesture && pointOf(event);

    if (!gesture || !hit) {
      return;
    }
    if (gesture.kind === "scrub") {
      hit.shown.player.scrub(hit.at);
    } else {
      const near = beatNear(hit.shown.args.timeline, hit.at);

      if (near) {
        report({ _tag: "Selected", range: rangeOf(gesture.anchor, near.index) });
      }
    }
  };
  const up = () => {
    if (gesture?.kind === "scrub" && gesture.resume) {
      latest()?.player.play();
    }
    gesture = undefined;
  };
  const cancel = () => {
    gesture = undefined;
  };
  node.addEventListener("contextmenu", context);
  node.addEventListener("pointerdown", down);
  node.addEventListener("pointermove", move);
  node.addEventListener("pointerup", up);
  node.addEventListener("pointercancel", cancel);

  return () => {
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

        return Stream.callback<TabFact>((queue) =>
          Effect.gen(function* () {
            let shown: Shown | undefined;
            const stop = listen(
              node,
              () => shown,
              (fact) => Queue.offerUnsafe(queue, fact),
            );
            yield* Effect.addFinalizer(() =>
              Effect.gen(function* () {
                stop();

                if (shown) {
                  shown.unfollow();
                  yield* playback.detach(shown.player);
                  shown.player.destroy();
                }
              }),
            );
            yield* Stream.runForEach(changes, (args) =>
              Effect.gen(function* () {
                if (shown?.args.svg !== args.svg || shown.args.timeline !== args.timeline) {
                  shown?.unfollow();
                  const mounted = mountDrawing(node, args, shown?.player);

                  if (!mounted) {
                    shown = undefined;

                    return;
                  }
                  shown = { args, ...mounted };
                  yield* playback.attach(mounted.player);
                  Queue.offerUnsafe(queue, { _tag: "Drew" });
                } else {
                  shown = { ...shown, args };
                }
                if (args.selection) {
                  shown.marks.draw(areasOf(args.timeline, args.selection, 10), {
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
    readonly selection: Range | null;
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
          svg: drawing.svg,
          timeline: drawing.timeline,
          selection: options.selection,
          color: options.color,
          opacity: options.opacity,
        }).pipe(Mount.map(options.onFact)),
      )
    : host;
};
