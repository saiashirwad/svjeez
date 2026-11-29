import { useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from "react";
import { format, layer, parse, select, spanOf, within } from "@svjeez/tab";
import type { TabPlayer } from "@svjeez/tab/page";
import type { BeatRange, TabTool, Timeline } from "@svjeez/tab";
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
import { ContextMenu } from "./ContextMenu.tsx";
import { actionsFor } from "./actions.ts";
import type { Action } from "./actions.ts";
import { shiftLayers } from "./layers.ts";
import type { Layer } from "./layers.ts";
import { targetLabel } from "./targets.ts";
import {
  checkRange,
  describeLayers,
  rangeOfMeasures,
  replaceSelection,
  runTool,
  snapshotOf,
} from "./edits.ts";
import type { Edit } from "./edits.ts";
import { customTools, highlighterOf, highlighters, toolOf, tools } from "./registry.ts";
import type { Look } from "./look.ts";
import { isJson, jsonObject, text, toJson } from "./json.ts";
import type { Json } from "./json.ts";
import type { AskState } from "./controls.tsx";
import { Stage } from "./Stage.tsx";
import { BASE_BPM, SONG, TUNINGS, words } from "./score.ts";
import { usePlayerState, useTabPlayer } from "./useTabPlayer.ts";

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

interface Doc {
  readonly score: string;
  readonly selected: BeatRange | undefined;
  readonly layers: ReadonlyArray<Layer>;
}

interface Command {
  readonly id: string;
  readonly type: string;
  readonly args: Json;
}

const beatTotal = (text: string) =>
  parse(text).measures.reduce((sum, measure) => sum + measure.beats.length, 0);

const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

const post = (path: string, body: Json) =>
  fetch(`/api/tab${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });

/** Posts and does not wait: the bridge is best effort. */
const tell = (path: string, body: Json) => {
  post(path, body).catch(() => {});
};

export const App = () => {
  const host = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLElement>(null);
  const [score, setScore] = useState(SONG);
  const [look, setLook] = useState<Look>(DEFAULT_LOOK);
  const [config, setConfig] = useState(() => JSON.stringify(DEFAULT_LOOK, null, 2));
  const [configError, setConfigError] = useState<string>();
  const [selected, setSelected] = useState<BeatRange>();
  const [layers, setLayers] = useState<ReadonlyArray<Layer>>([]);
  const [menu, setMenu] = useState<{
    x: number;
    y: number;
    actions: ReadonlyArray<Action>;
    header: string;
  }>();
  const [tuningText, setTuningText] = useState(TUNINGS[0]?.notes ?? "");
  const [size, setSize] = useState(12);
  const [fonts, setFonts] = useState(false);
  const [ask, setAsk] = useState<(AskState & { id: string }) | undefined>();
  const [toast, setToast] = useState<{ text: string; error: boolean }>();
  const [steps, setSteps] = useState({ undo: false, redo: false });
  const width = useWidth(frame);

  // What commands from an agent and key presses read: always the latest, even between renders.
  const live = useRef({ score, selected, layers, tuning: tuningText, look, rate: 1 });
  const history = useRef<{ past: Array<Doc>; future: Array<Doc>; mergedAt: number }>({
    past: [],
    future: [],
    mergedAt: 0,
  });

  const show = (text: string, error = false) => {
    setToast({ text, error });
    setTimeout(() => setToast(undefined), error ? 6000 : 4000);
  };
  const choose = (range: BeatRange | undefined) => {
    live.current.selected = range;
    setSelected(range);
  };
  const apply = (doc: Doc) => {
    live.current.score = doc.score;
    live.current.layers = doc.layers;
    setScore(doc.score);
    setLayers(doc.layers);
    setSteps({ undo: history.current.past.length > 0, redo: history.current.future.length > 0 });
    choose(doc.selected);
  };
  const here = (): Doc => ({
    score: live.current.score,
    selected: live.current.selected,
    layers: live.current.layers,
  });
  /** Every change to the document goes through here, so history sees it. Typing in the editor merges into one step. */
  const change = (patch: Partial<Doc>, merge = false) => {
    const h = history.current;
    const now = Date.now();

    if (!(merge && now - h.mergedAt < 800)) {
      h.past.push(here());
      h.past.splice(0, Math.max(0, h.past.length - 200));
    }
    h.mergedAt = merge ? now : 0;
    h.future = [];
    apply({ ...here(), ...patch });
  };
  const commit = (next: string, range: BeatRange | undefined, merge = false) =>
    change({ score: next, selected: range }, merge);
  /** An edit of `old`: the score, the new selection, and layers moved to follow. */
  const commitEdit = (edit: Edit, old: BeatRange) => {
    const written = old.to - old.from + 1 + beatTotal(edit.score) - beatTotal(live.current.score);
    change({
      score: edit.score,
      selected: edit.range,
      layers: shiftLayers(live.current.layers, old, written),
    });
  };
  const addLayer = (id: string, range: BeatRange | "all") =>
    change({ layers: [...live.current.layers, { id, range }] });
  const removeLayer = (index: number | "all") =>
    change({
      layers: index === "all" ? [] : live.current.layers.filter((_, i) => i !== index),
    });
  const undo = () => {
    const before = history.current.past.pop();

    if (before) {
      history.current.future.push(here());
      apply(before);
    }

    return before !== undefined;
  };
  const redo = () => {
    const after = history.current.future.pop();

    if (after) {
      history.current.past.push(here());
      apply(after);
    }

    return after !== undefined;
  };
  const changeLook = (next: Look) => {
    live.current.look = next;
    setLook(next);
    setConfig(JSON.stringify(next, null, 2));
    setConfigError(undefined);
  };
  const editConfig = (text: string) => {
    setConfig(text);
    try {
      const next = parseLook(text);
      live.current.look = next;
      setLook(next);
      setConfigError(undefined);
    } catch (error_) {
      setConfigError(messageOf(error_));
    }
  };
  const changeTuning = (next: string) => {
    live.current.tuning = next;
    setTuningText(next);
  };
  const applyTool = (tool: TabTool) => {
    const { score: text, selected: range, tuning } = live.current;

    if (!range) {
      throw new Error("Nothing is selected.");
    }
    commitEdit(runTool(text, range, words(tuning), tool), range);
  };
  const attempt = (run: () => void) => {
    try {
      run();
    } catch (error_) {
      show(messageOf(error_), true);
    }
  };

  useEffect(() => {
    document.fonts.load("13px Geist").then(
      () => setFonts(true),
      () => setFonts(true),
    );
  }, []);

  const dLook = useDebounced(look, 120);
  // Each layer is a highlighter, over everything or within a range; later layers win field by field.
  const notes = useMemo(
    () =>
      layers.length === 0
        ? undefined
        : layer(
            ...layers.map(({ id, range }) => {
              const notes = highlighterOf(id)?.notes;

              return notes && (range === "all" ? notes : within(range, notes));
            }),
          ),
    [layers],
  );
  const input = {
    score: useDebounced(score, 250),
    tuning: words(useDebounced(tuningText, 250)),
    size,
    width,
    look: dLook,
    notes,
  };
  const { loaded, error } = useTabPlayer(host, input);
  const player = loaded?.player;
  const timeline = loaded?.timeline;
  const rate = usePlayerState(player).rate;
  useEffect(() => {
    live.current.rate = rate;
  }, [rate]);
  // A selection survives a re-render while its beats still exist.
  const range = timeline && selected && selected.to < timeline.beats.length ? selected : undefined;

  /** What an agent is told about the page. */
  const snapshot = () => {
    const now = live.current;

    return {
      ...snapshotOf(now.score, words(now.tuning), now.selected, Math.round(BASE_BPM * now.rate)),
      tools: tools.map(({ id, title, description }) => ({ id, title, description })),
      highlighters: highlighters.map(({ id, title }) => ({ id, title })),
      highlights: describeLayers(now.score, now.layers, (id) => highlighterOf(id)?.title),
    };
  };

  /** A command from an agent, through the same paths as the buttons. */
  const command = (cmd: Command) => {
    const now = live.current;

    switch (cmd.type) {
      case "select": {
        const parsed = parse(now.score);
        const measures = cmd.args["measures"];
        const range =
          Array.isArray(measures) && measures.length === 2
            ? rangeOfMeasures(parsed, Number(measures[0]), Number(measures[1]))
            : { from: Number(cmd.args["from"]), to: Number(cmd.args["to"]) };
        checkRange(parsed, range);
        choose(range);
        break;
      }
      case "selection": {
        if (!now.selected) {
          throw new Error("Nothing is selected. Use select or measures first.");
        }
        commitEdit(
          replaceSelection(now.score, now.selected, text(cmd.args["text"]) ?? ""),
          now.selected,
        );
        break;
      }
      case "score": {
        const next = text(cmd.args["text"]) ?? "";
        parse(next);
        commit(next, now.selected);
        break;
      }
      case "tool": {
        const name = text(cmd.args["id"]) ?? "";
        const tool = toolOf(name);

        if (!tool) {
          throw new Error(`No tool "${name}". Tools: ${tools.map((t) => t.id).join(", ")}.`);
        }
        applyTool(tool);
        break;
      }
      case "highlight": {
        const id = text(cmd.args["id"]) ?? "";

        if (!highlighterOf(id)) {
          throw new Error(
            `No highlighter "${id}". Highlighters: ${highlighters.map((h) => h.id).join(", ")}.`,
          );
        }
        const measures = cmd.args["measures"];
        const target =
          Array.isArray(measures) && measures.length === 2
            ? rangeOfMeasures(parse(now.score), Number(measures[0]), Number(measures[1]))
            : cmd.args["range"] === "all"
              ? "all"
              : now.selected;

        if (!target) {
          throw new Error("Nothing is selected. Pass all, or measures a b.");
        }
        addLayer(id, target);
        break;
      }
      case "unhighlight": {
        const which = cmd.args["index"];
        const n = Number(which);

        if (which === "all") {
          removeLayer("all");
        } else if (Number.isInteger(n) && n >= 1 && n <= now.layers.length) {
          removeLayer(n - 1);
        } else {
          throw new Error(`No highlight ${String(which)}. There are ${now.layers.length}.`);
        }
        break;
      }
      case "undo":
        if (!undo()) {
          throw new Error("Nothing to undo.");
        }
        break;
      default:
        throw new Error(`Unknown command "${cmd.type}".`);
    }
  };

  // The bridge to an agent: commands in, state out, asks both ways. Effect events read the latest render's state.
  const publish = useEffectEvent(() => tell("/state", jsonObject(snapshot())));
  const onCommand = useEffectEvent((data: unknown) => {
    const args = toJson(data);
    const id = isJson(args) ? text(args["id"]) : undefined;
    const type = isJson(args) ? text(args["type"]) : undefined;

    const payload = isJson(args) ? args["args"] : undefined;

    if (id === undefined || type === undefined || !isJson(payload)) {
      return;
    }
    try {
      command({ id, type, args: payload });
      tell("/ack", { id, state: jsonObject(snapshot()) });
    } catch (error_) {
      tell("/ack", { id, error: messageOf(error_) });
    }
  });
  const onAsk = useEffectEvent((data: unknown) => {
    const info = toJson(data);
    const mine = ask;

    if (!isJson(info) || !mine || info["id"] !== mine.id) {
      return;
    }
    const status = text(info["status"]);
    const message = text(info["message"]);

    if (status === "working") {
      setAsk({ id: mine.id, status: "working" });
    } else if (status === "done" || status === "failed") {
      setAsk(undefined);
      show(
        message || (status === "done" ? "The agent is done." : "The agent could not do it."),
        status === "failed",
      );
    }
  });

  useEffect(() => {
    const hot = import.meta.hot;

    if (!hot) {
      return;
    }
    const commanded = (data: unknown) => onCommand(data);
    const asked = (data: unknown) => onAsk(data);
    const connected = () => publish();
    hot.on("tab:command", commanded);
    hot.on("tab:ask", asked);
    hot.on("vite:ws:connect", connected);

    return () => {
      hot.off("tab:command", commanded);
      hot.off("tab:ask", asked);
      hot.off("vite:ws:connect", connected);
    };
  }, []);

  // Keep the server's snapshot fresh.
  useEffect(() => {
    if (!import.meta.hot) {
      return;
    }
    const id = setTimeout(() => publish(), 150);

    return () => clearTimeout(id);
  }, [score, tuningText, selected, layers, rate]);

  const sendAsk = (instruction: string) => {
    setAsk({ id: "", status: "sending" });
    post("/asks", { instruction, state: jsonObject(snapshot()) }).then(
      async (res) => {
        const body = toJson(await res.json());
        const id = isJson(body) ? text(body["id"]) : undefined;
        setAsk(id ? { id, status: "waiting" } : undefined);
      },
      () => {
        setAsk(undefined);
        show("The agent bridge is not reachable.", true);
      },
    );
  };

  useEffect(() => {
    const { keys } = bindings;
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented) {
        return;
      }
      if (bindings.undo(event) || bindings.redo(event)) {
        event.preventDefault();
        (bindings.undo(event) ? undo : redo)();

        return;
      }
      if (typing(event.target) || !player || !timeline) {
        return;
      }
      const act = (run: () => void) => {
        event.preventDefault();
        run();
      };
      const shortcut = bindings.tools.find((t) => t.match(event));

      if (shortcut && range && !event.metaKey && !event.ctrlKey && !event.altKey) {
        const tool = toolOf(shortcut.id);

        if (tool) {
          act(() => attempt(() => applyTool(tool)));
        }

        return;
      }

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
          choose(undefined);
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

  const copyTarget = (target: BeatRange) => {
    try {
      navigator.clipboard.writeText(format(select(parse(live.current.score), target))).then(
        () => show("Copied"),
        () => show("Could not copy", true),
      );
    } catch (error_) {
      show(messageOf(error_), true);
    }
  };
  const doing = (target: BeatRange, at: TabPlayer, lines: Timeline) => ({
    range: target,
    tools,
    customTools,
    highlighters,
    canUndo: steps.undo,
    canRedo: steps.redo,
    playFromHere: () => {
      at.seek(spanOf(lines, target)[0]);
      at.play();
    },
    loopSelection: () => at.setLoop(spanOf(lines, target)),
    applyTool: (tool: TabTool) => attempt(() => applyTool(tool)),
    addLayer: (id: string) => addLayer(id, target),
    copy: () => copyTarget(target),
    ask: sendAsk,
    undo: () => void undo(),
    redo: () => void redo(),
    clear: () => choose(undefined),
  });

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
            tools={tools}
            highlighters={highlighters}
            ask={ask}
            onHighlight={(id) => addLayer(id, range)}
            onTool={(tool) => attempt(() => applyTool(tool))}
            onAsk={sendAsk}
            onClear={() => choose(undefined)}
          />
        )}
        <Scrubber player={player} timeline={timeline} />
        <Tempo player={player} />
        <Size value={size} onChange={setSize} />
        <span className="divider" />
        <Loop player={player} timeline={timeline} range={range} />
        <Tuning value={tuningText} onChange={changeTuning} />
        <span className="divider" />
        <Popover
          width={340}
          trigger={(open, toggle) => (
            <IconButton label="Look" active={open} onClick={toggle}>
              <SlidersIcon />
            </IconButton>
          )}
        >
          <Appearance
            look={look}
            onChange={changeLook}
            layers={layers}
            timeline={timeline}
            highlighters={highlighters}
            onAddLayer={(id) => addLayer(id, "all")}
            onRemoveLayer={removeLayer}
          />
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
            onChange={(event) => commit(event.target.value, live.current.selected, true)}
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
        <Stage
          host={host}
          loaded={loaded}
          selection={range}
          look={look}
          onSelect={choose}
          onContext={(target, x, y) => {
            choose(target);
            if (player && timeline) {
              // The menu acts on what was right-clicked, as it was when it opened.
              const actions = actionsFor(doing(target, player, timeline));
              setMenu({ x, y, actions, header: targetLabel(timeline, target) });
            }
          }}
        />
        {menu && (
          <ContextMenu
            actions={menu.actions}
            header={menu.header}
            at={menu}
            onClose={() => setMenu(undefined)}
          />
        )}
      </main>
      {toast && (
        <div className={toast.error ? "toast error" : "toast"} role="status">
          {toast.text}
        </div>
      )}
    </div>
  );
};
