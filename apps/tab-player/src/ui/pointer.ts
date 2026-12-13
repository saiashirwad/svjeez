import { Mount } from "@effect/ui";
import { Effect, Queue, Stream, Number as Num } from "effect";

/** What a pointer did on an element. `share` is how far across the element it is, from 0 to 1; `x` is in pixels. */
export type PointerFact =
  | { readonly _tag: "Pressed"; readonly share: number; readonly x: number }
  | { readonly _tag: "Moved"; readonly share: number; readonly x: number; readonly held: boolean }
  | { readonly _tag: "Released" }
  | { readonly _tag: "Left" };

const shareOf = (node: HTMLElement, clientX: number) => {
  const box = node.getBoundingClientRect();

  return box.width > 0
    ? Num.clamp((clientX - box.left) / box.width, { minimum: 0, maximum: 1 })
    : 0;
};

/** Listens to the pointer on `node`, capturing it while pressed so a drag can leave the element. */
const listen = (node: HTMLElement, report: (fact: PointerFact) => void) => {
  let held = false;
  const down = (event: PointerEvent) => {
    const button = document.elementFromPoint(event.clientX, event.clientY)?.closest("button");

    // A press on a button inside the element is the button's own.
    if (event.button !== 0 || (button && node.contains(button))) {
      return;
    }
    node.setPointerCapture(event.pointerId);
    held = true;
    report({ _tag: "Pressed", share: shareOf(node, event.clientX), x: event.clientX });
  };
  const move = (event: PointerEvent) =>
    report({ _tag: "Moved", share: shareOf(node, event.clientX), x: event.clientX, held });
  const up = () => {
    held = false;
    report({ _tag: "Released" });
  };
  const leave = () => {
    if (!held) {
      report({ _tag: "Left" });
    }
  };
  node.addEventListener("pointerdown", down);
  node.addEventListener("pointermove", move);
  node.addEventListener("pointerup", up);
  node.addEventListener("pointercancel", up);
  node.addEventListener("pointerleave", leave);

  return () => {
    node.removeEventListener("pointerdown", down);
    node.removeEventListener("pointermove", move);
    node.removeEventListener("pointerup", up);
    node.removeEventListener("pointercancel", up);
    node.removeEventListener("pointerleave", leave);
  };
};

/** Reports presses, drags, moves and leaving on the element, for controls dragged sideways. */
export const TrackPointer = Mount.makeStream("TrackPointer", {}, (node: HTMLElement) =>
  Stream.callback<PointerFact>((queue) =>
    Effect.acquireRelease(
      Effect.sync(() => listen(node, (fact) => Queue.offerUnsafe(queue, fact))),
      (stop) => Effect.sync(stop),
    ),
  ),
);
