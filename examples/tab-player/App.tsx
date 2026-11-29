import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { BeatRange } from "@svjeez/tab";
import { bindings } from "./bindings.ts";
import {
  Appearance,
  Config,
  Loop,
  Scrubber,
  Selection,
  Size,
  Tempo,
  Time,
  Transport,
  Tuning,
} from "./controls.tsx";
import { DocIcon, SlidersIcon } from "./icons.tsx";
import { IconButton, Popover } from "./ui.tsx";
import { DEFAULT_LOOK, parseLook } from "./look.ts";
import type { Look } from "./look.ts";
import { Stage } from "./Stage.tsx";
import { spanOf } from "@svjeez/tab";
import { SONG, TUNINGS, words } from "./score.ts";
import { useTabPlayer } from "./useTabPlayer.ts";

/** A value that follows `value` after it has held still for `ms`. */
const useDebounced = <T,>(value: T, ms: number): T => {
  const [held, setHeld] = useState(value);

  useEffect(() => {
    const id = setTimeout(() => setHeld(value), ms);

    return () => clearTimeout(id);
  }, [value, ms]);

  return held;
};

/** The element's width, read before the first paint so the first render is already the right size; 0 until then. */
const useWidth = (ref: React.RefObject<HTMLElement | null>): number => {
  const [width, setWidth] = useState(0);

  useLayoutEffect(() => {
    const element = ref.current;
    let id: ReturnType<typeof setTimeout> | undefined;

    if (!element) {
      return;
    }
    const measure = () => setWidth(Math.max(360, Math.floor(element.clientWidth)));
    measure();
    const observer = new ResizeObserver(() => {
      clearTimeout(id);
      id = setTimeout(measure, 150);
    });
    observer.observe(element);

    return () => {
      clearTimeout(id);
      observer.disconnect();
    };
  }, [ref]);

  return width;
};

const tagOf = (target: EventTarget | null): string | undefined =>
  target && "tagName" in target && typeof target.tagName === "string" ? target.tagName : undefined;

const typing = (target: EventTarget | null) => {
  const tag = tagOf(target);

  return (
    tag === "TEXTAREA" ||
    tag === "SELECT" ||
    (tag === "INPUT" && !(target && "type" in target && target.type === "range"))
  );
};

export const App = () => {
  const host = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLElement>(null);
  const [score, setScore] = useState(SONG);
  const [look, setLook] = useState<Look>(DEFAULT_LOOK);
  const [config, setConfig] = useState(() => JSON.stringify(DEFAULT_LOOK, null, 2));
  const [configError, setConfigError] = useState<string>();
  const [selected, setSelected] = useState<BeatRange>();
  const changeLook = (next: Look) => {
    setLook(next);
    setConfig(JSON.stringify(next, null, 2));
    setConfigError(undefined);
  };
  const editConfig = (text: string) => {
    setConfig(text);
    try {
      setLook(parseLook(text));
      setConfigError(undefined);
    } catch (error_) {
      setConfigError(error_ instanceof Error ? error_.message : String(error_));
    }
  };
  const [tuningText, setTuningText] = useState(TUNINGS[0]?.notes ?? "");
  const [size, setSize] = useState(12);
  const [fonts, setFonts] = useState(false);
  const width = useWidth(frame);

  useEffect(() => {
    document.fonts.load("13px Geist").then(
      () => setFonts(true),
      () => setFonts(true),
    );
  }, []);
  const input = {
    score: useDebounced(score, 250),
    tuning: words(useDebounced(tuningText, 250)),
    size,
    width,
    look: useDebounced(look, 120),
  };
  const { loaded, error } = useTabPlayer(host, input);
  const player = loaded?.player;
  const timeline = loaded?.timeline;
  // A selection survives a re-render while its beats still exist.
  const range = timeline && selected && selected.to < timeline.beats.length ? selected : undefined;

  useEffect(() => {
    if (selected && !range) {
      setSelected(undefined);
    }
  }, [selected, range]);

  useEffect(() => {
    const { keys } = bindings;
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || typing(event.target) || !player || !timeline) {
        return;
      }
      const act = (run: () => void) => {
        event.preventDefault();
        run();
      };

      switch (event.key) {
        case keys.togglePlay:
          act(() => player.toggle());
          break;
        case keys.stepForward:
          act(() => player.step(1));
          break;
        case keys.stepBack:
          act(() => player.step(-1));
          break;
        case keys.clearSelection:
          setSelected(undefined);
          break;
        case keys.loopSelection:
          if (range) {
            player.setLoop(spanOf(timeline, range));
          }
          break;
        case keys.loopStart:
          player.setLoop([player.state.time, player.state.loop?.[1] ?? player.state.duration]);
          break;
        case keys.loopEnd:
          player.setLoop([player.state.loop?.[0] ?? 0, player.state.time]);
          break;
        default:
      }
    };
    // Space also clicks a focused button on keyup; the player takes it instead.
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.key === bindings.keys.togglePlay && !typing(event.target)) {
        event.preventDefault();
      }
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("keyup", onKeyUp);

    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onKeyUp);
    };
  }, [player, timeline, range]);

  const problem = error ?? configError;

  return (
    // Hidden, but laid out, until the first drawing is in: the page appears whole instead of growing into place.
    <div className={loaded && fonts ? "app ready" : "app loading"}>
      <div className="bar" role="toolbar">
        <Transport player={player} timeline={timeline} />
        <span className="divider" />
        <Time player={player} timeline={timeline} />
        {player && timeline && range && (
          <Selection
            player={player}
            timeline={timeline}
            range={range}
            score={input.score}
            onClear={() => setSelected(undefined)}
          />
        )}
        <Scrubber player={player} timeline={timeline} />
        <Tempo player={player} />
        <Size value={size} onChange={setSize} />
        <span className="divider" />
        <Loop player={player} timeline={timeline} range={range} />
        <Tuning value={tuningText} onChange={setTuningText} />
        <span className="divider" />
        <Popover
          width={340}
          trigger={(open, toggle) => (
            <IconButton label="Look" active={open} onClick={toggle}>
              <SlidersIcon />
            </IconButton>
          )}
        >
          <Appearance look={look} onChange={changeLook} />
          <Config value={config} error={configError} onChange={editConfig} />
        </Popover>
        <Popover
          width={560}
          trigger={(open, toggle) => (
            <IconButton label="Score" active={open} onClick={toggle}>
              <DocIcon />
            </IconButton>
          )}
        >
          <textarea
            aria-label="Score"
            spellCheck={false}
            rows={16}
            value={score}
            onChange={(event) => setScore(event.target.value)}
          />
          {error && <p className="problem">{error}</p>}
        </Popover>
        {problem && (
          <span className="alert" role="alert" title={problem}>
            <i />
            {problem}
          </span>
        )}
      </div>
      <main ref={frame}>
        <Stage host={host} loaded={loaded} selection={range} look={look} onSelect={setSelected} />
      </main>
    </div>
  );
};
