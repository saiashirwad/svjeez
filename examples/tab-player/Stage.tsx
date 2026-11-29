import { areasOf, beatNear, rangeOf } from "@svjeez/tab";
import type { BeatRange } from "@svjeez/tab";
import { overlay, pointIn } from "@svjeez/tab/page";
import type { Overlay } from "@svjeez/tab/page";
import { useEffect, useRef } from "react";
import type { RefObject } from "react";
import type { Look } from "./look.ts";
import { bindings } from "./bindings.ts";
import { targetAt } from "./targets.ts";
import type { Loaded } from "./useTabPlayer.ts";
import { usePlayerState } from "./useTabPlayer.ts";

type Gesture = { kind: "scrub"; resume: boolean } | { kind: "select"; anchor: number };

/** Keeps the window scrolled so line `line` of the tab is on screen, under the sticky bar. */
const follow = (loaded: Loaded, line: number) => {
  const extent = loaded.timeline.lines[line];

  if (!extent) {
    return;
  }
  const box = loaded.svg.getBoundingClientRect();
  const scale = box.height / loaded.svg.viewBox.baseVal.height;
  const bar = document.querySelector(".bar")?.getBoundingClientRect().height ?? 0;
  const top = box.top + extent.top * scale - bar - 16;
  const bottom = box.top + extent.bottom * scale + 16;

  if (top < 0) {
    window.scrollBy({ top, behavior: "smooth" });
  } else if (bottom > window.innerHeight) {
    window.scrollBy({ top: bottom - window.innerHeight, behavior: "smooth" });
  }
};

/** The tab itself: drag to scrub, the select gesture to mark beats, and the page follows the playing line. */
export const Stage = ({
  host,
  loaded,
  selection,
  look,
  onSelect,
  onContext,
}: {
  host: RefObject<HTMLDivElement | null>;
  loaded: Loaded | undefined;
  selection: BeatRange | undefined;
  look: Look;
  onSelect: (range: BeatRange | undefined) => void;
  /** A right click: the beats it acts on, and where the pointer is. */
  onContext: (range: BeatRange, x: number, y: number) => void;
}) => {
  const gesture = useRef<Gesture | undefined>(undefined);
  const marks = useRef<Overlay>(undefined);
  const { playing, beat } = usePlayerState(loaded?.player);
  const line = beat?.line;

  useEffect(() => {
    if (playing && loaded && line !== undefined) {
      follow(loaded, line);
    }
  }, [line, playing, loaded]);

  // One overlay per mounted SVG.
  useEffect(() => {
    if (!loaded) {
      return;
    }
    const layer = overlay(loaded.svg);
    marks.current = layer;

    return () => {
      layer.destroy();
      marks.current = undefined;
    };
  }, [loaded]);

  useEffect(() => {
    if (!loaded) {
      return;
    }
    const color = look.selection?.color ?? "var(--select)";

    if (selection) {
      marks.current?.draw(areasOf(loaded.timeline, selection, 10), {
        fill: color,
        opacity: look.selection?.opacity ?? 0.16,
        radius: 3,
        stroke: color,
        strokeWidth: 1,
        strokeOpacity: 0.6,
      });
    } else {
      marks.current?.clear();
    }
  }, [loaded, selection, look]);

  const point = (event: { clientX: number; clientY: number }) =>
    loaded ? pointIn(loaded.svg, event.clientX, event.clientY) : undefined;

  return (
    <div
      className="tab"
      ref={host}
      onContextMenu={(event) => {
        event.preventDefault();
        const at = point(event);
        const target = loaded && at && targetAt(loaded.timeline, at, selection, event.shiftKey);

        if (target) {
          onContext(target, event.clientX, event.clientY);
        }
      }}
      onPointerDown={(event) => {
        // A right click, or a control click on a Mac, opens the menu instead.
        if (event.button !== 0 || event.ctrlKey) {
          return;
        }
        const at = point(event);

        if (!loaded || !at) {
          return;
        }
        event.currentTarget.setPointerCapture(event.pointerId);

        if (bindings.select(event)) {
          const anchor = beatNear(loaded.timeline, at);

          if (anchor) {
            gesture.current = { kind: "select", anchor: anchor.index };
            onSelect(rangeOf(anchor.index, anchor.index));
          }

          return;
        }
        gesture.current = { kind: "scrub", resume: loaded.player.state.playing };
        loaded.player.pause();
        loaded.player.scrub(at);
      }}
      onPointerMove={(event) => {
        const at = point(event);
        const active = gesture.current;

        if (!loaded || !at || !active) {
          return;
        }
        if (active.kind === "scrub") {
          loaded.player.scrub(at);
        } else {
          const near = beatNear(loaded.timeline, at);

          if (near) {
            onSelect(rangeOf(active.anchor, near.index));
          }
        }
      }}
      onPointerUp={() => {
        if (gesture.current?.kind === "scrub" && gesture.current.resume) {
          loaded?.player.play();
        }
        gesture.current = undefined;
      }}
      onPointerCancel={() => {
        gesture.current = undefined;
      }}
    />
  );
};
