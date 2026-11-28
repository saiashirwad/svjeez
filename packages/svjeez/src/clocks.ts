import type { Seconds } from "./model/time";
import { runShaders } from "./shader";
import { slotOf } from "./slots";
import type { SlotControl } from "./slots";
import { RATE_ATTR } from "./svg/rate";

/** Calls `progress` with 0 to 1 whenever it likes, and returns the function that stops it. */
export type Driver = (progress: (amount: number) => void) => () => void;

export interface ClockControl {
  readonly name: string;
  /** The clock's length, in scene seconds. */
  readonly duration: Seconds;
  /** Where the clock is now, from 0 to `over`. */
  readonly time: Seconds;
  /** Show the clock at `time`, kept within 0 to `over`. Stops a to(), play() or reverse() in progress. */
  seek(time: Seconds): void;
  /** Seek to `amount` of the way through the clock, from 0 to 1. */
  progress(amount: number): void;
  /**
   * Run from where the clock is to `time` (kept within 0 to `over`) in real time, forward or back, so the scene's own
   * easing plays. Resolves true if it got there, false if something else moved the clock first. Under reduced motion it
   * jumps.
   */
  to(time: Seconds): Promise<boolean>;
  /** Run forward to `over`, as to(over) does. */
  play(): Promise<boolean>;
  /** Run back to 0, as to(0) does. */
  reverse(): Promise<boolean>;
  /** Stop where the clock is. */
  pause(): void;
  /** Let a driver move the clock. Returns the function that stops following. */
  follow(driver: Driver): () => void;
}

export interface Mounted {
  readonly clocks: ReadonlyMap<string, ClockControl>;
  /** The clock called `name`. Throws, naming the clocks the SVG has, when there is none. */
  clock(name: string): ClockControl;
  /** The slot called `name`. Throws, naming the slots the SVG has, when there is none. */
  slot(name: string): SlotControl;
  /** Stop every driver and every move of a clock, leaving the picture where it is. The SVG can be mounted again. */
  unmount(): void;
}

const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

const clamp = (amount: number, duration: number) => Math.min(duration, Math.max(0, amount));

const numberOf = (element: Element, name: string) =>
  Number.parseFloat(element.getAttribute(name) ?? "");

const NUMBER = /-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi;

const HEX = /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

const dropped = (text: string) => text.replaceAll(/[\s,]+/g, "");

const shown = (value: number) => String(Number(value.toFixed(4)));

/** The numbers of a value and the text around them, without spacing: path data with equal commands has equal text. */
const split = (value: string) => ({
  numbers: (value.match(NUMBER) ?? []).map(Number),
  around: value.split(NUMBER).map(dropped),
});

const channelsOf = (hex: string) => {
  const digits = hex.length < 6 ? hex.slice(1).replaceAll(/./g, "$&$&") : hex.slice(1);

  return [0, 2, 4, 6].map((at) =>
    at < digits.length ? Number.parseInt(digits.slice(at, at + 2), 16) : 255,
  );
};

const transparent = (hex: string) => hex.length === 5 || hex.length === 9;

const mixed = (from: string, to: string, amount: number) => {
  const [a, b] = [channelsOf(from), channelsOf(to)];

  const hex = a
    .slice(0, transparent(from) || transparent(to) ? 4 : 3)
    .map((channel, at) => {
      const other = b[at];
      if (other === undefined) {
        throw new Error("Missing color channel");
      }
      const value = Math.round(Math.min(255, Math.max(0, channel + (other - channel) * amount)));

      return value.toString(16).padStart(2, "0");
    })
    .join("");

  return `#${hex}`;
};

/**
 * The value `amount` of the way from `from` to `to`, as SMIL blends it: numbers, hex colors, and path data with the
 * same commands blend; any other pair switches at the end.
 */
const blend = (from: string, to: string, amount: number): string => {
  if (HEX.test(from) && HEX.test(to)) {
    return mixed(from, to, amount);
  }
  const [a, b] = [split(from), split(to)];

  if (!a.numbers.length || a.around.join("|") !== b.around.join("|")) {
    return amount < 1 ? from : to;
  }

  return a.around.reduce((text, between, at) => {
    const start = a.numbers[at - 1];
    const end = b.numbers[at - 1];
    const number =
      start === undefined || end === undefined ? "" : shown(start + (end - start) * amount);

    const apart = at > 1 && !a.around[at - 1] && !number.startsWith("-") ? " " : "";

    return text + apart + number + between;
  }, "");
};

const bezierAt = (a: number, b: number, u: number) =>
  3 * a * u * (1 - u) ** 2 + 3 * b * u * u * (1 - u) + u ** 3;

/** The y of a CSS cubic-bezier through (0,0) and (1,1) where the curve is at x. */
const bezier = ([x1, y1, x2, y2]: ReadonlyArray<number>, x: number) => {
  if (x1 === undefined || y1 === undefined || x2 === undefined || y2 === undefined) {
    throw new Error("A clock spline needs four control coordinates");
  }
  let [lo, hi] = [0, 1];

  for (let step = 0; step < 40; step++) {
    const mid = (lo + hi) / 2;

    if (bezierAt(x1, x2, mid) < x) {
      lo = mid;
    } else {
      hi = mid;
    }
  }

  return bezierAt(y1, y2, (lo + hi) / 2);
};

/** An attribute's value at a time in playback seconds. */
type Sample = (playback: number, end: boolean) => string;

const wholeCycles = (time: number, period: number) => {
  const cycles = Math.round(time / period);

  return cycles > 0 && Math.abs(time - cycles * period) < 1e-9 ? cycles : 0;
};

/**
 * What an `<animate>` svjeez wrote shows at a playback time. A plain one cycles over `dur` until its repeats are done,
 * then holds the last value. A windowed one, marked `data-loop`, runs once per loop from its `begin`, holding the first
 * value before and the last after; the `<set>` beside it only says the same, so it is not read.
 */
const sampled = (animate: Element): Sample => {
  const list = (name: string) =>
    (animate.getAttribute(name) ?? "").split(";").map((one) => one.trim());

  const values = list("values");
  const times = list("keyTimes").map(Number);
  const splines = list("keySplines").map((one) => one.split(/\s+/).map(Number));
  const duration = numberOf(animate, "dur");
  const loop = numberOf(animate, "data-loop");
  const begin = numberOf(animate, "begin");

  const repeats =
    animate.getAttribute("repeatCount") === "indefinite"
      ? Infinity
      : numberOf(animate, "repeatCount");

  const mode = animate.getAttribute("calcMode");
  const first = values[0];
  const last = values.at(-1);
  if (first === undefined || last === undefined) {
    throw new Error("A clock animation needs values");
  }

  const cycle = (share: number) => {
    const at = Math.min(
      times.length - 2,
      Math.max(
        0,
        times.findLastIndex((time) => time <= share),
      ),
    );

    const from = values[at];
    if (from === undefined) {
      throw new Error("Missing clock animation value");
    }
    if (mode === "discrete") {
      return from;
    }
    const start = times[at];
    const end = times[at + 1];
    const to = values[at + 1];
    if (start === undefined || end === undefined || to === undefined) {
      throw new Error("Missing clock animation interval");
    }
    const span = end - start;
    const along = span > 0 ? (share - start) / span : 1;
    const spline = splines[at];
    if (mode === "spline" && spline === undefined) {
      throw new Error("Missing clock animation spline");
    }

    return blend(
      from,
      to,
      mode === "spline" && spline !== undefined ? bezier(spline, along) : along,
    );
  };

  if (loop > 0) {
    return (playback, end) => {
      if (end && wholeCycles(playback, loop)) {
        return last;
      }

      const inside = playback % loop;
      const start = begin || 0;

      if (inside < start) {
        return first;
      }

      return inside >= start + duration ? last : cycle((inside - start) / duration);
    };
  }

  return (playback, end) =>
    playback >= repeats * duration || (end && wholeCycles(playback, duration))
      ? last
      : cycle((playback % duration) / duration);
};

interface Tween {
  readonly target: Element;
  readonly attribute: string;
  readonly sample: Sample;
  /** Where the clock starts in the scene, in scene seconds. */
  readonly at: Seconds;
}

interface Part {
  readonly animation: Animation;
  /** Where the clock starts in the scene, in scene seconds. */
  readonly at: Seconds;
}

interface Group {
  readonly duration: Seconds;
  /** Scene seconds per second of playback. */
  readonly rate: number;
  readonly parts: Array<Part>;
  readonly tweens: Array<Tween>;
}

const taken = new WeakMap<Element, Array<Tween>>();

const isKeyframeEffect = (effect: AnimationEffect): effect is KeyframeEffect => "target" in effect;

/**
 * The animations under `root`, by the clock of the nearest marked element above their target. SMIL has one clock per
 * SVG, so each `<animate>` on a clock is read into a sampler and removed, and the clock sets its attribute itself.
 */
const grouped = (root: Element): Map<string, Group> => {
  const groups = new Map<string, Group>();

  const groupOf = (marked: Element) => {
    const name = marked.getAttribute("data-clock");
    if (name === null) {
      throw new Error("A clock group needs a data-clock name");
    }
    let group = groups.get(name);

    if (!group) {
      const rate = numberOf(marked.closest("svg") ?? marked, RATE_ATTR) || 1;
      group = { duration: numberOf(marked, "data-clock-over"), rate, parts: [], tweens: [] };
      groups.set(name, group);
    }

    return group;
  };

  for (const animation of root.getAnimations({ subtree: true })) {
    const effect = animation.effect;
    const target = effect && isKeyframeEffect(effect) ? effect.target : null;
    const marked = target?.closest("[data-clock]");

    if (!("animationName" in animation) || !marked) {
      continue;
    }
    groupOf(marked).parts.push({ animation, at: numberOf(marked, "data-clock-at") });
  }

  for (const smil of root.querySelectorAll("animate, set")) {
    const marked = smil.closest("[data-clock]");
    const target = smil.parentElement;
    const attribute = smil.getAttribute("attributeName");

    if (!marked || !target) {
      continue;
    }

    if (smil.localName === "animate" && attribute) {
      const tweens = taken.get(marked) ?? [];

      tweens.push({
        target,
        attribute,
        sample: sampled(smil),
        at: numberOf(marked, "data-clock-at"),
      });
      taken.set(marked, tweens);
    }

    smil.remove();
  }

  const marked = [...root.querySelectorAll("[data-clock]")];

  if (root.matches("[data-clock]")) {
    marked.unshift(root);
  }

  for (const element of marked) {
    groupOf(element).tweens.push(...(taken.get(element) ?? []));
  }

  return groups;
};

const control = (name: string, { duration, rate, parts, tweens }: Group) => {
  let time = 0;
  let frame = 0;
  let ending: ((reached: boolean) => void) | undefined;
  const drivers = new Set<() => void>();

  const show = (at: Seconds) => {
    time = at;

    for (const { animation, at: start } of parts) {
      animation.currentTime =
        ((start + at) / rate) * 1000 + Number(animation.effect?.getTiming().delay ?? 0);
    }

    for (const { target, attribute, sample, at: start } of tweens) {
      target.setAttribute(attribute, sample((start + at) / rate, at === duration));
    }
  };

  const halt = () => {
    cancelAnimationFrame(frame);
    ending?.(false);
    ending = undefined;
  };

  const run = (end: Seconds) => {
    const to = clamp(end, duration);

    return new Promise<boolean>((resolve) => {
      halt();

      if (calm() || time === to) {
        show(to);
        resolve(true);

        return;
      }

      const from = time;
      const started = performance.now();
      const length = (Math.abs(to - from) / rate) * 1000;

      const tick = () => {
        const done = Math.min(1, (performance.now() - started) / length);
        show(from + (to - from) * done);

        if (done < 1) {
          frame = requestAnimationFrame(tick);
        } else {
          ending = undefined;
          resolve(true);
        }
      };

      ending = resolve;
      frame = requestAnimationFrame(tick);
    });
  };

  const seek = (at: Seconds) => {
    halt();
    show(clamp(at, duration));
  };

  const progress = (amount: number) => seek(clamp(amount, 1) * duration);

  const follow = (driver: Driver) => {
    const stop = driver(progress);

    const drop = () => {
      if (drivers.delete(drop)) {
        stop();
      }
    };

    drivers.add(drop);

    return drop;
  };

  for (const { animation, at: start } of parts) {
    const effect = animation.effect;
    const timing = effect?.getComputedTiming();
    const count = wholeCycles(((start + duration) / rate) * 1000, Number(timing?.duration));

    if (timing?.iterations === Infinity && count) {
      effect?.updateTiming({ iterations: count });
    }
    animation.pause();
  }

  show(0);

  const clock: ClockControl = {
    name,
    duration,
    get time() {
      return time;
    },
    seek,
    progress,
    to: run,
    play: () => run(duration),
    reverse: () => run(0),
    pause: halt,
    follow,
  };

  const release = () => {
    drivers.forEach((drop) => drop());
    halt();
  };

  return { clock, release };
};

/**
 * Takes over the clocks of an inline SVG svjeez made (or of the SVGs inside `root`): their animations pause, their SMIL
 * is replaced by attributes the controls set, and the controls move them. Animations that are not on a clock go on playing.
 *
 * Mounting the same SVG again, as a framework that remounts does (mount, unmount, mount), works the same: the clocks
 * start at 0 again.
 */

export const mount = (root: Element): Mounted => {
  const made = [...grouped(root)].map(([name, group]) => [name, control(name, group)] as const);
  const clocks = new Map(made.map(([name, { clock }]) => [name, clock]));

  const mounted: Omit<Mounted, "unmount"> = {
    clocks,
    clock: (name) => {
      const found = clocks.get(name);

      if (!found) {
        throw new Error(
          `This SVG has no clock "${name}"; it has ${clocks.size ? [...clocks.keys()].map((one) => `"${one}"`).join(", ") : "none"}`,
        );
      }

      return found;
    },
    slot: (name) => slotOf(root, name),
  };

  const stopShaders = runShaders(root, mounted);

  return {
    ...mounted,
    unmount: () => {
      stopShaders();
      made.forEach(([, { release }]) => release());
    },
  };
};

/** 0 when `target`'s top reaches the bottom of the viewport, and 1 when its bottom reaches the top. */
export const scrolled =
  (target: Element): Driver =>
  (progress) => {
    const update = () => {
      const { top, height } = target.getBoundingClientRect();

      progress((innerHeight - top) / (innerHeight + height));
    };

    addEventListener("scroll", update, { passive: true, capture: true });
    addEventListener("resize", update);
    update();

    return () => {
      removeEventListener("scroll", update, { capture: true });
      removeEventListener("resize", update);
    };
  };

/** Where the pointer is across `target`'s box, from 0 to 1, along `axis` (x by default). */
export const pointer =
  (target: Element, { axis = "x" }: { readonly axis?: "x" | "y" } = {}): Driver =>
  (progress) => {
    const move = (event: PointerEvent) => {
      const { left, top, width, height } = target.getBoundingClientRect();

      if (axis === "x") {
        progress(width ? (event.clientX - left) / width : 0);
      } else {
        progress(height ? (event.clientY - top) / height : 0);
      }
    };

    addEventListener("pointermove", move);

    return () => removeEventListener("pointermove", move);
  };
