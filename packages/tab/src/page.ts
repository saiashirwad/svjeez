import type { Vec } from "svjeez";
import { mount } from "svjeez/page";
import { beatAt, pointAt, timeAt } from "./timeline.ts";
import type { Area, Timeline, TimelineBeat } from "./timeline.ts";
import type { PlayMarks } from "./types.ts";

export interface PlayerState {
  /** Seconds from the first beat, at the tab's own tempo. */
  readonly time: number;
  readonly duration: number;
  readonly playing: boolean;
  /** Speed against the tab's tempo: 0.5 plays at half speed. */
  readonly rate: number;
  /** A stretch that playback repeats, in seconds, when set. */
  readonly loop: readonly [start: number, end: number] | undefined;
  /** The beat at `time`. */
  readonly beat: TimelineBeat | undefined;
}

export interface PlayerOptions {
  /** Where to start, in seconds. Default 0. */
  readonly time?: number;
  readonly rate?: number;
  readonly loop?: readonly [number, number];
  /** Called each time the beat under the cursor changes, playing or seeking. */
  readonly onBeat?: (beat: TimelineBeat) => void;
  /** Called when playback reaches the end without a loop. */
  readonly onEnd?: () => void;
}

export interface PlaybackOptions extends PlayerOptions {
  /** What advances playback; animation frames by default. */
  readonly frames?: Frames;
}

export interface MountOptions extends PlayerOptions {
  /** The `play.clock` the tab was drawn with. */
  readonly clock: string;
}

export interface TabPlayer {
  readonly state: PlayerState;
  play(): void;
  pause(): void;
  toggle(): void;
  /** Show the tab at `time` seconds, playing on from there if it was playing. */
  seek(time: number): void;
  /** Move to the start of a beat `by` beats away: -1 back, 1 forward. */
  step(by: number): void;
  setRate(rate: number): void;
  setLoop(loop: readonly [number, number] | undefined): void;
  /** Seek to the time under a point in the tab's scene coordinates, as a click or drag on it would. */
  scrub(point: Vec): void;
  /** Hears every change of state; returns the function that stops listening. */
  subscribe(listener: (state: PlayerState) => void): () => void;
  /** Stops playback and every listener. */
  destroy(): void;
}

/** What advances playback: a function called once a frame with the time in milliseconds, until stopped. */
export type Frames = (tick: (now: number) => void) => () => void;

const animationFrames: Frames = (tick) => {
  let id = requestAnimationFrame(function loop(now) {
    tick(now);
    id = requestAnimationFrame(loop);
  });

  return () => cancelAnimationFrame(id);
};

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

/**
 * Plays a tab timeline through `show`, which draws the tab at a time. The pure core of `player()`: use it to drive
 * something other than a mounted SVG, or to test playback with your own frames.
 */
export const playback = (
  timeline: Timeline,
  show: (time: number) => void,
  options: PlaybackOptions = {},
): TabPlayer => {
  const { duration } = timeline;
  const frames = options.frames ?? animationFrames;
  const listeners = new Set<(state: PlayerState) => void>();
  let state: PlayerState = {
    time: clamp(options.time ?? 0, 0, duration),
    duration,
    playing: false,
    rate: options.rate ?? 1,
    loop: options.loop,
    beat: beatAt(timeline, options.time ?? 0),
  };
  let stop: (() => void) | undefined;
  let last: number | undefined;

  const update = (next: Partial<PlayerState>) => {
    const time = next.time ?? state.time;
    const beat = beatAt(timeline, time);
    const moved = beat?.index !== state.beat?.index;
    state = { ...state, ...next, time, beat };

    if (next.time !== undefined) {
      show(time);
    }
    if (moved && beat) {
      options.onBeat?.(beat);
    }
    for (const listener of listeners) {
      listener(state);
    }
  };

  const halt = () => {
    stop?.();
    stop = undefined;
    last = undefined;
  };

  const tick = (now: number) => {
    const elapsed = last === undefined ? 0 : ((now - last) / 1000) * state.rate;
    last = now;
    let time = state.time + elapsed;
    const loop = state.loop;

    if (loop && time >= loop[1]) {
      time = loop[0] + ((time - loop[0]) % Math.max(1e-6, loop[1] - loop[0]));
    } else if (time >= duration) {
      halt();
      update({ time: duration, playing: false });
      options.onEnd?.();

      return;
    }
    update({ time });
  };

  const player: TabPlayer = {
    get state() {
      return state;
    },
    play() {
      if (state.playing || duration <= 0) {
        return;
      }
      const restart = state.time >= duration ? 0 : state.time;
      update({ time: restart, playing: true });
      stop = frames(tick);
    },
    pause() {
      if (!state.playing) {
        return;
      }
      halt();
      update({ playing: false });
    },
    toggle() {
      if (state.playing) {
        player.pause();
      } else {
        player.play();
      }
    },
    seek(time) {
      last = undefined;
      update({ time: clamp(time, 0, duration) });
    },
    step(by) {
      const here = state.beat?.index ?? 0;
      const to = timeline.beats[clamp(here + by, 0, timeline.beats.length - 1)];

      if (to) {
        player.seek(to.start);
      }
    },
    setRate(rate) {
      update({ rate: clamp(rate, 0.05, 4) });
    },
    setLoop(loop) {
      const ordered =
        loop &&
        ([clamp(Math.min(...loop), 0, duration), clamp(Math.max(...loop), 0, duration)] as const);
      update({ loop: ordered && ordered[1] - ordered[0] > 1e-3 ? ordered : undefined });
    },
    scrub(point) {
      player.seek(timeAt(timeline, point));
    },
    subscribe(listener) {
      listeners.add(listener);

      return () => listeners.delete(listener);
    },
    destroy() {
      halt();
      listeners.clear();
    },
  };

  show(state.time);

  return player;
};

/**
 * Takes over the cursor of a tab drawn with `play.clock` set, in an SVG mounted inline on the page. The timeline must
 * come from the same props, so its beats line up with what the SVG shows.
 */
export const player = (svg: Element, timeline: Timeline, options: MountOptions): TabPlayer => {
  const mounted = mount(svg);
  const cursor = mounted.clock(options.clock);
  const tab = playback(timeline, (time) => cursor.seek(time), options);

  return {
    ...tab,
    get state() {
      return tab.state;
    },
    destroy() {
      tab.destroy();
      mounted.unmount();
    },
  };
};

export interface RowPlayerOptions extends PlaybackOptions {
  /** `marks` from the same `tabRows()` the rows were drawn by. */
  readonly marks: PlayMarks;
}

const SVG = "http://www.w3.org/2000/svg";

/**
 * Plays a tab drawn as rows (`tabRows()`), mounted inline one after another inside `rows`, each row the child at its
 * index. The cursor and the measure playing are drawn into `layer`, an SVG laid over (or under) the rows in the
 * tab's coordinates, and the notes sounding are lit in their row. Rows can come and go while it plays: a row drawn
 * later lights from the next beat.
 */
export const rowPlayer = (
  layer: SVGSVGElement,
  rows: Element,
  timeline: Timeline,
  options: RowPlayerOptions,
): TabPlayer => {
  const { cursor, measure, playing } = options.marks;
  const marks = document.createElementNS(SVG, "g");
  marks.setAttribute("pointer-events", "none");
  const band = document.createElementNS(SVG, "rect");
  const bar = document.createElementNS(SVG, "rect");

  if (measure) {
    band.setAttribute("rx", "2");
    band.style.fill = measure.fill;
    band.style.fillOpacity = String(measure.opacity);
    marks.append(band);
  }
  if (cursor) {
    bar.setAttribute("width", String(cursor.width));
    bar.setAttribute("height", String(cursor.height));
    bar.setAttribute("rx", String(cursor.width / 2));
    bar.style.fill = cursor.fill;
    bar.style.fillOpacity = String(cursor.opacity);
    marks.append(bar);
  }
  layer.append(marks);
  // A beat's fret numbers are named by its measure and its place in it, as `tab()` keys them.
  const firsts = new Map<number, number>();

  for (const beat of timeline.beats) {
    if (!firsts.has(beat.measure)) {
      firsts.set(beat.measure, beat.index);
    }
  }
  let lit: ReadonlyArray<SVGElement> = [];
  let litBeat: TimelineBeat | undefined;

  const light = (beat: TimelineBeat | undefined) => {
    if (beat === litBeat) {
      return;
    }
    for (const note of lit) {
      note.style.removeProperty("fill");
    }
    litBeat = beat;
    const row = beat && rows.children[beat.line];
    const id = beat && `fret.${beat.measure}.${beat.index - (firsts.get(beat.measure) ?? 0)}`;
    lit =
      playing && row && beat
        ? beat.notes.flatMap((note) => {
            const found = row.querySelector<SVGElement>(`[data-svz-id="${id}.${note.string}"]`);

            return found ? [found] : [];
          })
        : [];

    for (const note of lit) {
      note.style.fill = playing?.fill ?? "";
    }
  };

  const show = (time: number) => {
    const beat = beatAt(timeline, time);
    const shown = beat !== undefined && time < timeline.duration;
    const line = beat && timeline.lines[beat.line];
    const bars = beat && timeline.measures[beat.measure];
    marks.style.display = shown ? "" : "none";

    if (cursor && line) {
      bar.setAttribute("x", String(pointAt(timeline, time).x - cursor.width / 2));
      bar.setAttribute("y", String(line.top - cursor.above));
    }
    if (measure && line && bars) {
      band.setAttribute("x", String(bars.left + 1));
      band.setAttribute("y", String(line.top - measure.pad));
      band.setAttribute("width", String(Math.max(0, bars.right - bars.left - 1)));
      band.setAttribute("height", String(line.bottom - line.top + 2 * measure.pad));
    }
    // A beat lights while it sounds, not through the silence after it.
    light(shown && time < beat.end ? beat : undefined);
  };
  const tab = playback(timeline, show, options);

  return {
    ...tab,
    get state() {
      return tab.state;
    },
    destroy() {
      tab.destroy();
      light(undefined);
      marks.remove();
    },
  };
};

/** A pointer position in an SVG's own coordinates, for `scrub()`. */
export const pointIn = (svg: SVGGraphicsElement, clientX: number, clientY: number): Vec => {
  const matrix = svg.getScreenCTM()?.inverse();

  if (!matrix) {
    return [0, 0];
  }
  const point = new DOMPoint(clientX, clientY).matrixTransform(matrix);

  return [point.x, point.y];
};

export interface OverlayStyle {
  /** Any CSS color, including `var(--accent)`. */
  readonly fill: string;
  readonly opacity?: number;
  /** Corner radius in pixels. */
  readonly radius?: number;
  /** An edge around each area: any CSS color. */
  readonly stroke?: string;
  readonly strokeWidth?: number;
  readonly strokeOpacity?: number;
}

export interface Overlay {
  /** Replaces what the overlay shows with these areas. */
  draw(areas: ReadonlyArray<Area>, style: OverlayStyle): void;
  clear(): void;
  /** Removes the overlay from the SVG. */
  destroy(): void;
}

/**
 * A layer over a mounted tab for marking areas of it, such as a selection. It draws above the tab and never takes
 * the pointer, so dragging on the tab still reaches the page.
 */
export const overlay = (svg: SVGSVGElement): Overlay => {
  const layer = document.createElementNS(SVG, "g");
  layer.setAttribute("pointer-events", "none");
  svg.append(layer);

  return {
    draw(areas, { fill, opacity = 1, radius = 0, stroke, strokeWidth = 1, strokeOpacity = 1 }) {
      layer.replaceChildren(
        ...areas.map(({ left, right, top, bottom }) => {
          const rect = document.createElementNS(SVG, "rect");
          rect.setAttribute("x", String(left));
          rect.setAttribute("y", String(top));
          rect.setAttribute("width", String(Math.max(0, right - left)));
          rect.setAttribute("height", String(Math.max(0, bottom - top)));
          rect.setAttribute("rx", String(radius));
          // Fill and edge fade apart, so a faint tint can still have a crisp edge.
          rect.style.fill = fill;
          rect.style.fillOpacity = String(opacity);

          if (stroke !== undefined) {
            rect.style.stroke = stroke;
            rect.style.strokeWidth = String(strokeWidth);
            rect.style.strokeOpacity = String(strokeOpacity);
          }

          return rect;
        }),
      );
    },
    clear() {
      layer.replaceChildren();
    },
    destroy() {
      layer.remove();
    },
  };
};
