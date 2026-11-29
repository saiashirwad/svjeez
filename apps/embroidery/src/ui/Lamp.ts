import { Mount } from "@effect/ui";
import { Effect, Schema, Stream } from "effect";
import { litAt, OVERHEAD } from "../work/lamp.ts";
import { BINS } from "../work/phulkari.ts";

/** Where the lamp rests, as [x, y, shine]: straight overhead, at the edge of the card, and not shining. */
const REST: readonly [number, number, number] = [Math.cos(OVERHEAD), Math.sin(OVERHEAD), 0];

/** One step of an ease toward where the lamp is aimed. */
const ease = (from: number, to: number) => from + (to - from) * 0.35;

/** The lamp while it is on: listeners and frames exist only as long as this stream runs. */
const shining = (card: HTMLElement) =>
  Stream.callback<never>(() =>
    Effect.acquireRelease(
      Effect.sync(() => {
        const glow = card.querySelector<HTMLElement>(".glow");
        if (glow === null || matchMedia("(prefers-reduced-motion: reduce)").matches) {
          return () => {};
        }
        let at = REST;
        let aim = REST;
        let frame = 0;
        let drawn = 0;
        const draw = (now: number) => {
          // Moving the light repaints every float: at most every other frame.
          if (now - drawn < 28) {
            frame = requestAnimationFrame(draw);
            return;
          }
          drawn = now;
          const settled = aim.every((v, i) => Math.abs(v - (at[i] ?? 0)) < 0.002);
          at = settled ? aim : [ease(at[0], aim[0]), ease(at[1], aim[1]), ease(at[2], aim[2])];
          const [x, y, shine] = at;
          // Read the layout before writing, so a frame lays out once.
          const place = `translate(${((x + 1) / 2) * card.clientWidth - glow.offsetWidth / 2}px,${((y + 1) / 2) * card.clientHeight - glow.offsetHeight / 2}px)`;
          // Right over the centre there is no direction, so the light evens out.
          litAt(Math.atan2(y, x), Math.min(1, Math.hypot(x, y) / 0.3)).forEach((l, bin) =>
            card.style.setProperty(`--lit-${bin}`, l.toFixed(3)),
          );
          glow.style.transform = place;
          glow.style.opacity = String(shine);
          frame = settled ? 0 : requestAnimationFrame(draw);
        };
        const aimAt = (next: readonly [number, number, number]) => {
          aim = next;
          frame ||= requestAnimationFrame(draw);
        };
        const move = (e: PointerEvent) => {
          const box = card.getBoundingClientRect();
          aimAt([
            ((e.clientX - box.left) / box.width) * 2 - 1,
            ((e.clientY - box.top) / box.height) * 2 - 1,
            1,
          ]);
        };
        const leave = () => aimAt(REST);
        card.addEventListener("pointermove", move);
        card.addEventListener("pointerleave", leave);
        return () => {
          card.removeEventListener("pointermove", move);
          card.removeEventListener("pointerleave", leave);
          cancelAnimationFrame(frame);
          // Off, the card has the page's own light.
          for (let bin = 0; bin < BINS; bin++) {
            card.style.removeProperty(`--lit-${bin}`);
          }
          glow.style.removeProperty("opacity");
          glow.style.removeProperty("transform");
        };
      }),
      (stop) => Effect.sync(stop),
    ),
  );

/**
 * Makes the cursor a lamp over the card, when `on`: the light turns with the pointer's direction from the card's
 * centre, and a soft glow follows it. The light is the card's own `--lit-<bin>` custom properties, set at most once
 * a frame and eased toward the pointer, and back to rest when it leaves. Off, or with reduced motion, nothing
 * listens and no frame runs.
 */
export const Lamp = Mount.makeStream(
  "Lamp",
  { args: { on: Schema.Boolean } },
  (card: HTMLElement, _args, changes) =>
    changes.pipe(
      Stream.map(({ on }) => on),
      Stream.changes,
      Stream.switchMap((on) => (on ? shining(card) : Stream.empty)),
    ),
);
