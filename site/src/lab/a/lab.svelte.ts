import { createContext, untrack } from "svelte";
import { seek, restyle } from "svjeez/page";
import { discover } from "@svjeez/live";
import type { Signals } from "@svjeez/live";
import { required } from "../../required";
import { clamp, gzipSize, svgUrl } from "../util";
import initial from "./meadow.ts?raw";
import meadow from "./meadow.ts?svjeez";
import { linesOf, scanElements, scannedFor, matchesId, SCENE_FILE } from "./source";
import type { Scanned } from "./source";
import { readTimeline } from "./timeline";
import type { Bar, Timeline } from "./timeline";

interface Hot {
  readonly entries: ReadonlyArray<Scanned>;
  readonly lines: ReadonlySet<number>;
  readonly step: number | null;
}

interface Hud {
  readonly left: number;
  readonly top: number;
  readonly p: number;
  readonly label: string;
}

export interface EaseEditor {
  readonly anchor: Element;
  readonly left: number;
  readonly top: number;
  readonly get: () => ReadonlyArray<number>;
  readonly set: (p: Array<number>) => void;
}

interface Stats {
  readonly gzip: number;
  readonly raw: number;
  readonly ms: number;
  readonly avg: number;
  readonly files: number;
}

interface Latency {
  compile: number;
  total: number;
}

interface Reply {
  readonly id: number;
  readonly ok: boolean;
  readonly svg?: string;
  readonly ms: number;
  readonly error?: string;
}

declare global {
  interface Window {
    __labA?: { latencies: Array<Latency>; files: () => number };
  }
}

const NO_HOT: Hot = { entries: [], lines: new Set(), step: null };

const NO_TIMELINE: Timeline = { duration: 6, rows: [] };

const strip = (svg: string) => svg.replaceAll(/ data-svz-id="[^"]*"/g, "");

const discoverSafe = (source: string): Signals => {
  try {
    return discover({ [SCENE_FILE]: source }, SCENE_FILE);
  } catch {
    return {};
  }
};

const scanSafe = (source: string): ReadonlyArray<Scanned> => {
  try {
    return scanElements(source);
  } catch {
    return [];
  }
};

export class Lab {
  source = $state.raw(initial);
  shown = $state.raw(initial);
  #signals = $derived(discoverSafe(this.shown));
  #scanned = $derived(scanSafe(this.shown));
  lines = $derived(linesOf(this.shown, this.#signals));

  compiled = $state.raw({ svg: "", source: initial });
  svg = $derived(strip(this.compiled.svg));
  #timeline = $derived(
    this.compiled.svg
      ? readTimeline(this.compiled.svg, scanSafe(this.compiled.source))
      : NO_TIMELINE,
  );
  duration = $derived(this.#timeline.duration);
  rows = $derived(this.#timeline.rows);

  error = $state<string | null>(null);
  stats = $state.raw<Stats | null>(null);
  imgSrc = $state(meadow.src);

  /** The file's clock in seconds, and the page's in milliseconds, both set once a frame. */
  t = $state(0);
  #ms = $state(0);
  paused = $state(false);
  /** Where the dots on every ease ride, 0 to 1, resting at the end for a beat before the next lap. */
  ride = $derived(clamp((((this.#ms / 1400) % 1.25) / 1.25) * 1.25, 0, 1));
  live = $derived.by(() => {
    const out = new Set<number>();

    for (const r of this.rows) {
      for (const b of r.bars) {
        if (this.t >= b.from && this.t < b.to) {
          out.add(b.line);
        }
      }
    }

    return out;
  });

  hot = $state.raw<Hot>(NO_HOT);
  hud = $state.raw<Hud | null>(null);
  ease = $state.raw<EaseEditor | null>(null);
  scrubbing = $state(false);

  ghost: ShadowRoot | undefined;
  #root: HTMLElement | undefined;
  #dragging = false;
  #seeking = false;
  #origin = 0;
  #pausedAt = 0;
  #url = "";
  #files = 0;
  #editedAt = 0;
  #latencies: Array<Latency> = [];
  #worker: Worker | undefined;
  #sent = 0;
  #pending: { readonly id: number; readonly source: string } | undefined;

  start = (root: HTMLElement) =>
    untrack(() => {
      this.#root = root;
      this.#origin = performance.now();
      const worker = (this.#worker = new Worker(new URL("./worker.ts", import.meta.url), {
        type: "module",
      }));

      worker.onmessage = ({ data }: MessageEvent<Reply>) => {
        if (!this.#pending) {
          return;
        }
        // A drag can produce many edits while one build runs. Only compile the newest one.
        if (data.id !== this.#pending.id) {
          worker.postMessage(this.#pending);
          return;
        }
        const source = this.#pending.source;

        this.#pending = undefined;

        if (!data.ok || data.svg === undefined) {
          this.error = `${data.error ?? "The scene did not build."} The picture shows the last file that compiled.`;

          return;
        }

        const t0 = this.#editedAt || performance.now();
        this.#editedAt = 0;
        this.error = null;
        this.compiled = { svg: data.svg, source };
        this.#files++;
        this.#paintImg(this.#now() % this.duration);
        this.#latencies.push({ compile: data.ms, total: performance.now() - t0 });

        if (this.#latencies.length > 400) {
          this.#latencies.shift();
        }
        this.#stats(data.ms).catch(() => {
          this.stats = null;
        });
      };

      window.__labA = { latencies: this.#latencies, files: () => this.#files };
      this.#schedule();

      const tick = (ms: number) => {
        this.#tick(ms);
        frame = requestAnimationFrame(tick);
      };

      let frame = requestAnimationFrame(tick);

      return () => {
        cancelAnimationFrame(frame);
        worker.terminate();
        URL.revokeObjectURL(this.#url);
        this.#url = "";
      };
    });

  #now = () =>
    this.paused
      ? this.#pausedAt
      : ((((performance.now() - this.#origin) / 1000) % this.duration) + this.duration) %
        this.duration;

  #tick(ms: number) {
    const t = this.#now();
    const ghost = this.ghost?.querySelector("svg");

    if (ghost) {
      seek(t, ghost);
    }
    this.t = t;
    this.#ms = ms;
  }

  edit(start: number, len: number, text: string) {
    this.source = this.source.slice(0, start) + text + this.source.slice(start + len);
    this.#schedule();
  }

  commit() {
    this.shown = this.source;
  }

  reset() {
    this.source = initial;
    this.commit();
    this.#schedule();
  }

  grab() {
    this.#dragging = true;
    this.scrubbing = true;
  }

  release() {
    this.#dragging = false;
    this.scrubbing = false;
    this.hud = null;
    this.commit();
  }

  showHud(el: Element, label: string, p: number) {
    const r = el.getBoundingClientRect();
    const host = required(this.#root).getBoundingClientRect();

    this.hud = {
      left: r.left - host.left + r.width / 2,
      top: r.top - host.top,
      p,
      label,
    };
  }

  hideHud() {
    this.hud = null;
  }

  openEase(anchor: Element, get: () => ReadonlyArray<number>, set: (p: Array<number>) => void) {
    this.closeEase();
    const W = 200;
    const r = anchor.getBoundingClientRect();
    const host = required(this.#root).getBoundingClientRect();

    this.ease = {
      anchor,
      left: clamp(r.left - host.left - W / 2, 8, Math.max(8, host.width - W - 8)),
      top: r.bottom - host.top + 8,
      get,
      set,
    };
  }

  closeEase() {
    if (!this.ease) {
      return;
    }
    this.ease = null;
    this.#dragging = false;
    this.commit();
  }

  holdEase(held: boolean) {
    this.#dragging = held;
  }

  #setHot(entries: ReadonlyArray<Scanned>, lines: ReadonlySet<number>, step: number | null = null) {
    this.hot = entries.length || lines.size ? { entries, lines, step } : NO_HOT;
  }

  clearHot() {
    this.hot = NO_HOT;
  }

  /** Whether any of these rendered ids is one of the hot calls. */
  isHot(keys: ReadonlyArray<string>): boolean {
    return this.hot.entries.some((entry) => keys.some((k) => matchesId(entry, k)));
  }

  hoverLine(n: number) {
    if (this.#dragging) {
      return;
    }
    this.#setHot(
      this.#scanned.filter((e) => e.lines.includes(n)),
      new Set([n]),
    );
  }

  leaveCode() {
    if (!this.#dragging) {
      this.clearHot();
    }
  }

  hoverStage(x: number, y: number) {
    if (this.#dragging) {
      return;
    }

    const k = this.ghost
      ?.elementFromPoint(x, y)
      ?.closest("[data-svz-id]")
      ?.getAttribute("data-svz-id");

    if (!k) {
      return this.clearHot();
    }
    const entry = scannedFor(this.#scanned, k);

    if (!entry) {
      return this.clearHot();
    }
    this.#setHot([entry], new Set(entry.lines));
  }

  hoverRow(keys: ReadonlyArray<string>, bar?: Bar) {
    if (this.#dragging || this.#seeking) {
      return;
    }
    const entries = this.#scanned.filter((e) => keys.some((k) => matchesId(e, k)));
    const lines = new Set<number>(entries.flatMap((e) => e.lines));

    if (bar) {
      lines.add(bar.line);
    }
    this.#setHot(entries, lines, bar?.at ?? null);
  }

  leaveTimeline() {
    if (!this.#seeking) {
      this.clearHot();
    }
  }

  seekStart() {
    this.#seeking = true;
    this.paused = true;
  }

  seek(at: number) {
    this.#pausedAt = clamp(at * this.duration, 0, this.duration - 0.001);
    this.#paintImg(this.#pausedAt);
  }

  seekEnd() {
    this.#seeking = false;
  }

  setPaused(p: boolean) {
    if (p === this.paused) {
      return;
    }

    if (p) {
      this.#pausedAt = this.#now();
    }
    this.paused = p;
    this.#paintImg(this.#pausedAt);
  }

  #schedule() {
    this.#editedAt = this.#editedAt || performance.now();
    const id = ++this.#sent;

    const busy = this.#pending !== undefined;
    this.#pending = { id, source: this.source };
    if (!busy) {
      this.#worker?.postMessage(this.#pending);
    }
  }

  #paintImg(t: number) {
    const previous = this.imgSrc;
    const url = svgUrl(restyle(this.svg, { at: t, paused: this.paused }));
    this.#url = url;
    const next = new Image();

    next.onload = () => {
      if (url !== this.#url) {
        URL.revokeObjectURL(url);
        return;
      }
      this.imgSrc = url;

      if (!this.paused) {
        this.#origin = performance.now() - t * 1000;
      }

      if (previous) {
        URL.revokeObjectURL(previous);
      }
    };

    next.onerror = () => URL.revokeObjectURL(url);
    next.src = url;
  }

  async #stats(ms: number) {
    const svg = this.svg;
    const recent = this.#latencies.slice(-20);

    this.stats = {
      gzip: await gzipSize(svg),
      raw: new TextEncoder().encode(svg).length,
      ms,
      avg: recent.reduce((s, l) => s + l.total, 0) / recent.length,
      files: this.#files,
    };
  }
}

export const [getLab, setLab] = createContext<Lab>();
