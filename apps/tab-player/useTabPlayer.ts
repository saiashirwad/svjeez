import { player as createPlayer } from "@svjeez/tab/page";
import type { PlayerState, TabPlayer } from "@svjeez/tab/page";
import type { Timeline } from "@svjeez/tab";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { RefObject } from "react";
import { CLOCK, render } from "./render.ts";
import type { RenderInput } from "./render.ts";

export interface Loaded {
  readonly player: TabPlayer;
  readonly timeline: Timeline;
  readonly svg: SVGSVGElement;
}

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

/**
 * Renders `input` into `host` and keeps one player on it. A re-render swaps the player but carries over time, playing,
 * rate and loop; a render that fails keeps the last good one and reports the error.
 */
export const useTabPlayer = (host: RefObject<HTMLDivElement | null>, input: RenderInput) => {
  const [loaded, setLoaded] = useState<Loaded>();
  const [error, setError] = useState<string>();
  const current = useRef<TabPlayer>(undefined);
  const { score, tuning, size, width, look, notes } = input;
  const tuningKey = tuning.join(" ");

  useEffect(() => {
    let stale = false;

    if (width <= 0) {
      return;
    }

    render({ score, tuning: tuningKey.split(" "), size, width, look, notes }).then(
      ({ svg: markup, timeline }) => {
        const element = host.current;

        if (stale || !element) {
          return;
        }
        const before = current.current?.state;
        current.current?.destroy();
        element.innerHTML = markup;
        const svg = element.querySelector("svg");

        if (!svg) {
          setError("The drawing has no SVG.");

          return;
        }
        const player = createPlayer(svg, timeline, {
          clock: CLOCK,
          time: Math.min(before?.time ?? 0, timeline.duration),
          rate: before?.rate,
          loop: before?.loop && before.loop[1] <= timeline.duration ? before.loop : undefined,
        });

        if (before?.playing) {
          player.play();
        }
        current.current = player;
        setError(undefined);
        setLoaded({ player, timeline, svg });
      },
      (error_: unknown) => {
        if (!stale) {
          setError(message(error_));
        }
      },
    );

    return () => {
      stale = true;
    };
  }, [host, score, tuningKey, size, width, look, notes]);

  useEffect(
    () => () => {
      current.current?.destroy();
    },
    [],
  );

  return { loaded, error };
};

const IDLE: PlayerState = {
  time: 0,
  duration: 0,
  playing: false,
  rate: 1,
  loop: undefined,
  beat: undefined,
};

const never = () => () => {};

/** The player's state, live. */
export const usePlayerState = (player: TabPlayer | undefined): PlayerState =>
  useSyncExternalStore(
    player ? (listener) => player.subscribe(listener) : never,
    () => player?.state ?? IDLE,
  );
