import { format, parse, select, spanOf } from "@svjeez/tab";
import type { BeatRange, TabTool, Timeline } from "@svjeez/tab";
import type { TabPlayer } from "@svjeez/tab/page";
import { useEffect, useRef, useState } from "react";
import type { PointerEvent } from "react";
import {
  CheckIcon,
  ChevronDownIcon,
  CopyIcon,
  NextIcon,
  PauseIcon,
  PlayIcon,
  PrevIcon,
  RepeatIcon,
  SkipBackIcon,
  HighlightIcon,
  SparkleIcon,
  WandIcon,
  XIcon,
} from "./icons.tsx";
import { bindings } from "./bindings.ts";
import type { Highlighter } from "./registry.ts";
import { RHYTHM, withColor, withPart, withSelection } from "./look.ts";
import type { Layer } from "./layers.ts";
import type { Look } from "./look.ts";
import { BASE_BPM, TUNINGS, clock, words } from "./score.ts";
import { IconButton, Popover, Slider, ValueChip, clamp, stepKey } from "./ui.tsx";
import { usePlayerState } from "./useTabPlayer.ts";

type Props = { player: TabPlayer | undefined; timeline: Timeline | undefined };

export const Transport = ({ player }: Props) => {
  const { playing } = usePlayerState(player);

  return (
    <div className="group">
      <IconButton label="Back to start" onClick={() => player?.seek(0)}>
        <SkipBackIcon />
      </IconButton>
      <IconButton label="Previous beat (←)" onClick={() => player?.step(-1)}>
        <PrevIcon />
      </IconButton>
      <button
        type="button"
        className="play"
        title="Play / pause (Space)"
        aria-label={playing ? "Pause" : "Play"}
        onClick={() => player?.toggle()}
      >
        {playing ? <PauseIcon /> : <PlayIcon />}
      </button>
      <IconButton label="Next beat (→)" onClick={() => player?.step(1)}>
        <NextIcon />
      </IconButton>
    </div>
  );
};

export const Time = ({ player, timeline }: Props) => {
  const { time, duration, beat } = usePlayerState(player);

  return (
    <div className="time">
      <output aria-label="Time">
        <span className="now">{clock(time)}</span>{" "}
        <span className="muted">/ {clock(duration)}</span>
      </output>
      <output className="muted measure" aria-label="Measure">
        m. {beat ? beat.measure + 1 : 1} / {timeline?.measures.length ?? 0}
      </output>
    </div>
  );
};

const measureAt = (timeline: Timeline, time: number) =>
  timeline.measures.findLast((m) => m.start <= time) ?? timeline.measures[0];

/** The track: click or drag to seek, hover to read the time and measure, arrow keys to move. */
export const Scrubber = ({ player, timeline }: Props) => {
  const { time, duration, loop } = usePlayerState(player);
  const dragging = useRef(false);
  const [hover, setHover] = useState<number>();
  const share = (value: number) => (duration > 0 ? clamp(value / duration, 0, 1) : 0);
  const pct = (value: number) => `${share(value) * 100}%`;
  const at = (event: PointerEvent) => {
    const box = event.currentTarget.getBoundingClientRect();

    return clamp((event.clientX - box.left) / box.width, 0, 1) * duration;
  };
  const tipMeasure = hover === undefined || !timeline ? undefined : measureAt(timeline, hover);

  return (
    <div
      className="scrub"
      role="slider"
      tabIndex={0}
      aria-label="Position"
      aria-valuemin={0}
      aria-valuemax={duration}
      aria-valuenow={time}
      aria-valuetext={clock(time)}
      onKeyDown={(event) =>
        stepKey(event, time, 1, (next) => player?.seek(clamp(next, 0, duration)))
      }
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId);
        dragging.current = true;
        player?.seek(at(event));
      }}
      onPointerMove={(event) => {
        setHover(at(event));

        if (dragging.current) {
          player?.seek(at(event));
        }
      }}
      onPointerUp={() => {
        dragging.current = false;
      }}
      onPointerLeave={() => setHover(undefined)}
    >
      {loop && (
        <div className="band" style={{ left: pct(loop[0]), width: pct(loop[1] - loop[0]) }} />
      )}
      <div className="track">
        <div className="elapsed" style={{ width: pct(time) }} />
        {timeline?.measures.map((measure) => (
          <i key={measure.index} style={{ left: pct(measure.start) }} />
        ))}
      </div>
      <div className="head" style={{ left: pct(time) }} />
      {hover !== undefined && (
        <div className="tip" style={{ left: pct(hover) }}>
          {clock(hover)}
          {tipMeasure && <span className="muted"> m. {tipMeasure.index + 1}</span>}
        </div>
      )}
    </div>
  );
};

export const Tempo = ({ player }: { player: TabPlayer | undefined }) => {
  const { rate } = usePlayerState(player);

  return (
    <ValueChip
      label="Tempo"
      unit="bpm"
      value={Math.round(BASE_BPM * rate)}
      min={30}
      max={240}
      onChange={(bpm) => player?.setRate(bpm / BASE_BPM)}
    />
  );
};

export const Size = ({ value, onChange }: { value: number; onChange: (value: number) => void }) => (
  <ValueChip label="Size" unit="size" value={value} min={9} max={20} onChange={onChange} />
);

/** Loops the selection, or else the measure under the cursor; on again, it stops. */
export const Loop = ({ player, timeline, range }: Props & { range: BeatRange | undefined }) => {
  const { loop, beat } = usePlayerState(player);
  const toggle = () => {
    if (!player || !timeline) {
      return;
    }
    const measure = timeline.measures.find((m) => m.index === beat?.measure);

    if (loop) {
      player.setLoop(undefined);
    } else if (range) {
      player.setLoop(spanOf(timeline, range));
    } else if (measure) {
      player.setLoop([measure.start, measure.end]);
    }
  };

  return (
    <div className="group">
      <IconButton
        label={loop ? "Stop looping" : range ? "Loop the selection (L)" : "Loop this measure (L)"}
        active={loop !== undefined}
        onClick={toggle}
      >
        <RepeatIcon />
      </IconButton>
      {loop && (
        <span className="loop-range">
          {clock(loop[0])}–{clock(loop[1])}
          <button
            type="button"
            className="ib small"
            aria-label="Clear loop"
            onClick={() => player?.setLoop(undefined)}
          >
            <XIcon />
          </button>
        </span>
      )}
    </div>
  );
};

const sameTuning = (a: string, b: string) => words(a).join(" ") === words(b).join(" ");

/** The tuning as a chip that opens a menu of presets and a field for a custom one. */
export const Tuning = ({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) => {
  const preset = TUNINGS.find((t) => sameTuning(t.notes, value));

  return (
    <Popover
      width={320}
      trigger={(open, toggle) => (
        <button type="button" className="chip" aria-expanded={open} title="Tuning" onClick={toggle}>
          <span className="num">{preset?.short ?? "Custom"}</span>
          <ChevronDownIcon />
        </button>
      )}
    >
      {(close) => (
        <div className="menu" role="menu">
          {TUNINGS.map((t) => (
            <button
              type="button"
              key={t.name}
              role="menuitemradio"
              aria-checked={t === preset}
              className="row"
              onClick={() => {
                onChange(t.notes);
                close();
              }}
            >
              <span className="check">{t === preset && <CheckIcon />}</span>
              <span>{t.name}</span>
              <span className="mono muted">{t.notes}</span>
            </button>
          ))}
          <input
            type="text"
            className="field"
            aria-label="Custom tuning"
            placeholder="Custom, highest string first"
            spellCheck={false}
            value={value}
            onChange={(event) => onChange(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                close();
              }
            }}
          />
        </div>
      )}
    </Popover>
  );
};

const measuresOf = (timeline: Timeline, { from, to }: BeatRange) => {
  const a = (timeline.beats[from]?.measure ?? 0) + 1;
  const b = (timeline.beats[to]?.measure ?? 0) + 1;

  return a === b ? `m. ${a}` : `m. ${a}–${b}`;
};

const hintOf = (id: string) => bindings.tools.find((t) => t.id === id)?.hint;

/** A one-line field that sends what is typed on Enter and closes on Escape. */
const AskField = ({
  onSend,
  onCancel,
}: {
  onSend: (text: string) => void;
  onCancel: () => void;
}) => {
  const [text, setText] = useState("");
  const field = useRef<HTMLInputElement>(null);

  useEffect(() => field.current?.focus(), []);

  return (
    <input
      ref={field}
      className="ask"
      aria-label="Ask agent"
      placeholder="Ask an agent…"
      value={text}
      onChange={(event) => setText(event.target.value)}
      onBlur={() => text === "" && onCancel()}
      onKeyDown={(event) => {
        event.stopPropagation();

        if (event.key === "Enter" && text.trim() !== "") {
          onSend(text.trim());
        } else if (event.key === "Escape") {
          onCancel();
        }
      }}
    />
  );
};

/** An ask sent to an agent, as the page last heard of it. */
export interface AskState {
  readonly status: "sending" | "waiting" | "working";
}

/** What can be done with the selected beats. */
export const Selection = ({
  player,
  timeline,
  range,
  score,
  tools,
  highlighters,
  ask,
  onTool,
  onHighlight,
  onAsk,
  onClear,
}: {
  player: TabPlayer;
  timeline: Timeline;
  range: BeatRange;
  score: string;
  tools: ReadonlyArray<TabTool>;
  highlighters: ReadonlyArray<Highlighter>;
  ask: AskState | undefined;
  onTool: (tool: TabTool) => void;
  onHighlight: (id: string) => void;
  onAsk: (instruction: string) => void;
  onClear: () => void;
}) => {
  const [copied, setCopied] = useState(false);
  const [asking, setAsking] = useState(false);
  const copy = () => {
    try {
      navigator.clipboard.writeText(format(select(parse(score), range))).then(
        () => {
          setCopied(true);
          setTimeout(() => setCopied(false), 1400);
        },
        () => {},
      );
    } catch {
      // The score is mid-edit; there is nothing to copy yet.
    }
  };

  return (
    <div className="group sel" role="group" aria-label="Selection">
      <b>{measuresOf(timeline, range)}</b>
      <IconButton
        label="Loop the selection (L)"
        onClick={() => player.setLoop(spanOf(timeline, range))}
      >
        <RepeatIcon />
      </IconButton>
      <IconButton
        label="Play from the selection"
        onClick={() => {
          player.seek(spanOf(timeline, range)[0]);
          player.play();
        }}
      >
        <PlayIcon />
      </IconButton>
      <IconButton label="Copy as tab text" onClick={copy}>
        {copied ? <CheckIcon /> : <CopyIcon />}
      </IconButton>
      <Popover
        width={300}
        align="start"
        trigger={(open, toggle) => (
          <IconButton label="Tools" active={open} onClick={toggle}>
            <WandIcon />
          </IconButton>
        )}
      >
        {(close) => (
          <div className="menu" role="menu" aria-label="Tools">
            {tools.map((tool) => (
              <button
                type="button"
                key={tool.id}
                role="menuitem"
                className="tool"
                data-tool={tool.id}
                onClick={() => {
                  onTool(tool);
                  close();
                }}
              >
                <span className="title">
                  {tool.title}
                  <kbd>{hintOf(tool.id)}</kbd>
                </span>
              </button>
            ))}
          </div>
        )}
      </Popover>
      <Popover
        width={220}
        align="start"
        trigger={(open, toggle) => (
          <IconButton label="Highlight" active={open} onClick={toggle}>
            <HighlightIcon />
          </IconButton>
        )}
      >
        {(close) => (
          <div className="menu" role="menu" aria-label="Highlight">
            {highlighters.map((h) => (
              <button
                type="button"
                key={h.id}
                role="menuitem"
                className="tool"
                data-highlight={h.id}
                onClick={() => {
                  onHighlight(h.id);
                  close();
                }}
              >
                <span className="title">{h.title}</span>
              </button>
            ))}
          </div>
        )}
      </Popover>
      {ask ? (
        <span className="ask-status muted">
          {ask.status === "working" ? "Working…" : "Waiting for an agent…"}
        </span>
      ) : asking ? (
        <AskField
          onSend={(instruction) => {
            onAsk(instruction);
            setAsking(false);
          }}
          onCancel={() => setAsking(false)}
        />
      ) : (
        <IconButton label="Ask an agent" onClick={() => setAsking(true)}>
          <SparkleIcon />
        </IconButton>
      )}
      <IconButton label="Clear selection (Esc)" onClick={onClear}>
        <XIcon />
      </IconButton>
    </div>
  );
};

interface LookProps {
  readonly look: Look;
  readonly onChange: (look: Look) => void;
  readonly layers: ReadonlyArray<Layer>;
  readonly timeline: Timeline | undefined;
  readonly highlighters: ReadonlyArray<Highlighter>;
  readonly onAddLayer: (id: string) => void;
  readonly onRemoveLayer: (index: number) => void;
}

const Row = ({
  label,
  value,
  children,
}: {
  label: string;
  value: string;
  children: React.ReactNode;
}) => (
  <div className="look-row">
    <span className="muted">{label}</span>
    {children}
    <span className="val">{value}</span>
  </div>
);

const Swatch = ({
  label,
  fallback,
  value,
  onChange,
}: {
  label: string;
  fallback: string;
  value: `#${string}` | undefined;
  onChange: (value: `#${string}` | undefined) => void;
}) => (
  <span className="swatch">
    <label>
      <span className="dot" style={{ background: value ?? fallback }} />
      <input
        type="color"
        aria-label={label}
        value={value ?? "#888888"}
        onChange={(event) => onChange(`#${event.target.value.slice(1)}`)}
      />
    </label>
    <span className="muted">{label}</span>
    {value && (
      <button
        type="button"
        className="ib small"
        title="Back to the theme color"
        onClick={() => onChange(undefined)}
      >
        <XIcon />
      </button>
    )}
  </span>
);

/** Sliders and swatches over the look: each one edits a part of the `style` or `colors` config. */
export const Appearance = ({
  look,
  onChange,
  layers,
  timeline,
  highlighters,
  onAddLayer,
  onRemoveLayer,
}: LookProps) => {
  const opacity = (part: string, fallback: number) => look.style?.[part]?.opacity ?? fallback;
  const cursor = look.style?.["cursor"]?.width ?? 2;

  return (
    <>
      <Row label="Strings" value={opacity("strings", 1).toFixed(2)}>
        <Slider
          label="Strings"
          value={opacity("strings", 1)}
          min={0.1}
          max={1}
          step={0.05}
          onChange={(value) => onChange(withPart(look, ["strings"], { opacity: value }))}
        />
      </Row>
      <Row label="Barlines" value={opacity("bars", 1).toFixed(2)}>
        <Slider
          label="Barlines"
          value={opacity("bars", 1)}
          min={0.1}
          max={1}
          step={0.05}
          onChange={(value) => onChange(withPart(look, ["bars"], { opacity: value }))}
        />
      </Row>
      <Row label="Rhythm" value={opacity("stems", 1).toFixed(2)}>
        <Slider
          label="Rhythm"
          value={opacity("stems", 1)}
          min={0.1}
          max={1}
          step={0.05}
          onChange={(value) => onChange(withPart(look, RHYTHM, { opacity: value }))}
        />
      </Row>
      <Row label="Measure highlight" value={opacity("measure", 0).toFixed(2)}>
        <Slider
          label="Measure highlight"
          value={opacity("measure", 0)}
          min={0}
          max={0.3}
          step={0.01}
          onChange={(value) => onChange(withPart(look, ["measure"], { opacity: value }))}
        />
      </Row>
      <Row label="Cursor width" value={String(cursor)}>
        <Slider
          label="Cursor width"
          value={cursor}
          min={1}
          max={8}
          step={1}
          onChange={(value) => onChange(withPart(look, ["cursor"], { width: value }))}
        />
      </Row>
      <Row label="Selection" value={(look.selection?.opacity ?? 0.16).toFixed(2)}>
        <Slider
          label="Selection"
          value={look.selection?.opacity ?? 0.16}
          min={0.05}
          max={0.5}
          step={0.01}
          onChange={(value) => onChange(withSelection(look, { opacity: value }))}
        />
      </Row>
      <div className="highlights">
        <span className="muted">Highlights</span>
        {layers.map((l, i) => (
          <div className="layer" key={`${l.id}-${i}`}>
            <span>
              {highlighters.find((h) => h.id === l.id)?.title ?? l.id}
              <span className="muted">
                {" · "}
                {l.range === "all" || !timeline ? "all" : measuresOf(timeline, l.range)}
              </span>
            </span>
            <button
              type="button"
              className="ib small"
              aria-label={`Remove ${l.id}`}
              onClick={() => onRemoveLayer(i)}
            >
              <XIcon />
            </button>
          </div>
        ))}
        <div className="picks">
          {highlighters.map((h) => (
            <button type="button" key={h.id} className="pick" onClick={() => onAddLayer(h.id)}>
              + {h.title}
            </button>
          ))}
        </div>
      </div>
      <div className="swatches">
        <Swatch
          label="Notes"
          fallback="var(--text)"
          value={look.colors?.ink}
          onChange={(value) => onChange(withColor(look, "ink", value))}
        />
        <Swatch
          label="Lines"
          fallback="var(--border)"
          value={look.colors?.line}
          onChange={(value) => onChange(withColor(look, "line", value))}
        />
        <Swatch
          label="Selection"
          fallback="var(--select)"
          value={look.selection?.color}
          onChange={(value) => onChange(withSelection(look, { color: value }))}
        />
        <Swatch
          label="Accent"
          fallback="var(--accent)"
          value={look.colors?.accent}
          onChange={(value) => onChange(withColor(look, "accent", value))}
        />
      </div>
    </>
  );
};

/** The look as JSON, folded away until asked for. */
export const Config = ({
  value,
  error,
  onChange,
}: {
  value: string;
  error: string | undefined;
  onChange: (value: string) => void;
}) => {
  const [open, setOpen] = useState(false);

  return (
    <div className="config">
      <button type="button" className="fold" aria-expanded={open} onClick={() => setOpen(!open)}>
        Config
        <ChevronDownIcon />
      </button>
      {open && (
        <textarea
          aria-label="Look config"
          spellCheck={false}
          rows={10}
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
      )}
      {error && <p className="problem">{error}</p>}
    </div>
  );
};
