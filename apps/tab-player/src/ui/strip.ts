import { Mount } from "@effect/ui";
import { Effect, Number as Num, Queue, Schema, Stream } from "effect";

/** What the pointer did on a strip, as times in seconds; `x` is the pointer's place on the page, for a tip. */
export type StripFact =
  | { readonly _tag: "Pressed"; readonly time: number }
  | { readonly _tag: "Moved"; readonly time: number; readonly x: number; readonly held: boolean }
  | { readonly _tag: "Left" };

/**
 * The time under `clientX`, read through the segment there: each carries `data-start` and `data-end` in seconds, so
 * segments of any width, scrolled anywhere, map right.
 */
const timeAt = (track: HTMLElement, clientX: number) => {
  const segments = [...track.querySelectorAll<HTMLElement>("[data-start]")];
  const found =
    segments.find((segment) => segment.getBoundingClientRect().right >= clientX) ?? segments.at(-1);

  if (!found) {
    return 0;
  }
  const box = found.getBoundingClientRect();
  const start = Number(found.dataset.start);
  const end = Number(found.dataset.end);
  const share =
    box.width > 0 ? Num.clamp((clientX - box.left) / box.width, { minimum: 0, maximum: 1 }) : 0;

  return start + share * (end - start);
};

/**
 * A strip of segments wider than its room, scrolled sideways: by a swipe, Shift and the wheel, or the plain wheel over
 * it. It keeps the segment marked `.now` in the middle while it follows; scrolling by hand stops following until
 * playing starts, the time moves while paused, or `resume` changes (a seek or a click on the strip). The ends fade
 * where there is more that way (`more-left`, `more-right` on the node). The pointer reports times, read through the
 * segments under it.
 */
export const ScrollStrip = Mount.makeStream(
  "ScrollStrip",
  {
    args: {
      /** Which segment is now: a new one is scrolled to. */
      current: Schema.Finite,
      playing: Schema.Boolean,
      time: Schema.Finite,
      resume: Schema.Finite,
    },
  },
  (node: HTMLElement, first, changes) =>
    Stream.callback<StripFact>((queue) =>
      Effect.gen(function* () {
        const scroller = node.querySelector<HTMLElement>(".map-scroll");
        const track = node.querySelector<HTMLElement>(".map-track");

        if (!scroller || !track) {
          return;
        }
        let following = true;
        let held = false;
        let last: typeof first | undefined;
        const edges = () => {
          node.classList.toggle("more-left", scroller.scrollLeft > 1);
          node.classList.toggle(
            "more-right",
            scroller.scrollLeft + scroller.clientWidth < scroller.scrollWidth - 1,
          );
        };
        const centre = (smooth: boolean) => {
          const now = track.querySelector<HTMLElement>(".now");

          if (now && scroller.scrollWidth > scroller.clientWidth) {
            scroller.scrollTo({
              left: now.offsetLeft + now.offsetWidth / 2 - scroller.clientWidth / 2,
              behavior: smooth ? "smooth" : "auto",
            });
          }
          edges();
        };
        const apply = (args: typeof first) => {
          const resumed =
            last === undefined ||
            args.resume !== last.resume ||
            (args.playing && !last.playing) ||
            (!args.playing && args.time !== last.time);
          const smooth = last !== undefined;

          if (resumed) {
            following = true;
          }
          if (following && (resumed || args.current !== last?.current)) {
            // After the render that moved `.now`.
            requestAnimationFrame(() => centre(smooth));
          }
          last = args;
        };
        // A hand on the strip stops following. A plain vertical wheel scrolls it sideways.
        const wheel = (event: WheelEvent) => {
          if (scroller.scrollWidth <= scroller.clientWidth) {
            return;
          }
          following = false;

          if (!event.shiftKey && Math.abs(event.deltaY) > Math.abs(event.deltaX)) {
            scroller.scrollLeft += event.deltaY;
            event.preventDefault();
          }
        };
        const touch = () => {
          following = false;
        };
        const down = (event: PointerEvent) => {
          const button = document.elementFromPoint(event.clientX, event.clientY)?.closest("button");

          // A press on a button inside the strip is the button's own.
          if (event.button !== 0 || (button && track.contains(button))) {
            return;
          }
          track.setPointerCapture(event.pointerId);
          held = true;
          Queue.offerUnsafe(queue, { _tag: "Pressed", time: timeAt(track, event.clientX) });
        };
        const move = (event: PointerEvent) =>
          Queue.offerUnsafe(queue, {
            _tag: "Moved",
            time: timeAt(track, event.clientX),
            x: event.clientX,
            held,
          });
        const up = () => {
          held = false;
        };
        const leave = () => {
          if (!held) {
            Queue.offerUnsafe(queue, { _tag: "Left" });
          }
        };
        const resized = new ResizeObserver(() => (following ? centre(false) : edges()));
        scroller.addEventListener("wheel", wheel, { passive: false });
        scroller.addEventListener("touchstart", touch, { passive: true });
        scroller.addEventListener("scroll", edges, { passive: true });
        track.addEventListener("pointerdown", down);
        track.addEventListener("pointermove", move);
        track.addEventListener("pointerup", up);
        track.addEventListener("pointercancel", up);
        track.addEventListener("pointerleave", leave);
        resized.observe(scroller);
        resized.observe(track);
        apply(first);
        yield* Effect.addFinalizer(() =>
          Effect.sync(() => {
            resized.disconnect();
            scroller.removeEventListener("wheel", wheel);
            scroller.removeEventListener("touchstart", touch);
            scroller.removeEventListener("scroll", edges);
            track.removeEventListener("pointerdown", down);
            track.removeEventListener("pointermove", move);
            track.removeEventListener("pointerup", up);
            track.removeEventListener("pointercancel", up);
            track.removeEventListener("pointerleave", leave);
          }),
        );
        yield* Stream.runForEach(changes, (args) => Effect.sync(() => apply(args))).pipe(
          Effect.forkScoped,
        );
      }),
    ),
);
