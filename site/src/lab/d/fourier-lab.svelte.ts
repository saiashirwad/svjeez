import { createContext, untrack } from "svelte";
import { restyle } from "svjeez/page";
import { required } from "../../required";
import { gzipSize, lazy, svgUrl } from "../util";
import { outlineOf, polylineD } from "./outline";
import type { Outline, Point } from "./outline";
import first from "./first.ts?svjeez";
import type { Frame } from "./scene";
import { FIRST, LOOP, PRESETS } from "./shapes";

const sweep = (to: number) => {
  const steps = [
    1, 2, 3, 4, 5, 6, 8, 10, 12, 15, 19, 24, 30, 38, 48, 60, 80, 110, 150, 200, 270, 400,
  ];

  return [...steps.filter((n) => n < to), to];
};

const thumbPath = (outline: Outline) => {
  const step = Math.max(1, Math.floor(outline.length / 128));

  return polylineD(
    outline.flatMap(([x, y], i): Outline => (i % step ? [] : [[x, -y]])),
    true,
    3,
  );
};

const strokePath = (points: ReadonlyArray<Point>, closed: boolean) => polylineD(points, closed, 1);

const kb = (n: number) => `${(n / 1024).toFixed(1)} KB gzip`;

export const PEN = "pen";

interface Shown {
  readonly outline: Outline;
  readonly n: number;
}

type CompileResult =
  | { readonly ok: true; readonly svg: string; readonly bytes: number; readonly ms: number }
  | { readonly ok: false; readonly message: string; readonly ms: number };

interface Telemetry {
  compiles: Array<{ n: number; ms: number; wall: number; gzip: number; bytes: number }>;
  shown: number;
}

declare global {
  interface Window {
    __labD?: Telemetry;
  }
}

export class Lab {
  count = $state<number>(FIRST.n);
  picked = $state<string>(FIRST.preset);
  drawing = $state(false);
  inking = $state(false);
  landing = $state(false);
  inkPath = $state("");
  src = $state(first.src);
  saveHref = $state(first.src);
  gzip = $state("");
  ms = $state("");
  error = $state("");
  outlines = $state.raw<ReadonlyMap<string, Outline>>(new Map());
  doodle = $state.raw<Outline>();

  thumbs = $derived(new Map([...this.outlines].map(([name, o]) => [name, thumbPath(o)])));
  doodleThumb = $derived(this.doodle && thumbPath(this.doodle));

  #compile = lazy(() => {
    const worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
    const pending = new Map<number, (result: CompileResult) => void>();
    let next = 0;

    worker.onmessage = ({
      data,
    }: MessageEvent<{
      id: number;
      ok: boolean;
      svg?: string;
      bytes?: number;
      message?: string;
      ms: number;
    }>) => {
      const resolve = pending.get(data.id);

      if (!resolve) {
        return;
      }
      pending.delete(data.id);
      resolve(
        data.ok && data.svg !== undefined && data.bytes !== undefined
          ? { ok: true, svg: data.svg, bytes: data.bytes, ms: data.ms }
          : { ok: false, message: data.message ?? "The compile worker failed.", ms: data.ms },
      );
    };

    worker.onerror = (event) => {
      const message = event.message || "The compile worker failed.";

      for (const resolve of pending.values()) {
        resolve({ ok: false, message, ms: 0 });
      }
      pending.clear();
    };

    return (frame: Frame): Promise<CompileResult> =>
      new Promise((resolve) => {
        const id = ++next;
        pending.set(id, resolve);
        worker.postMessage({ id, frame });
      });
  });
  #target: number = FIRST.n;
  #current: Outline | undefined;
  #shown: Shown | undefined;
  #wanted: Shown | undefined;
  #busy = false;
  #plan: Array<number> = [];
  #points: Array<Point> = [];
  #epoch = 0;
  #telemetry: Telemetry = { compiles: [], shown: 0 };

  start = () =>
    untrack(() => {
      this.#epoch = performance.now();
      window.__labD = this.#telemetry;
      this.outlines = new Map(PRESETS.map((p) => [p.name, outlineOf(p.points())]));
      this.#current = required(this.outlines.get(FIRST.preset));
      this.#shown = { outline: this.#current, n: FIRST.n };

      return () => {
        URL.revokeObjectURL(this.src);
        URL.revokeObjectURL(this.saveHref);
      };
    });

  setCount(n: number) {
    this.#target = n;
    this.#plan = [];
    this.count = this.#target;
    this.#wanted = { outline: required(this.#current), n: this.#target };
    this.#pump().catch(() => {});
  }

  pickPreset(name: string) {
    this.picked = name;
    this.drawing = false;
    this.#show(required(this.outlines.get(name)));
  }

  togglePen() {
    this.picked = PEN;
    this.drawing = !this.drawing;
  }

  beginStroke(point: Point) {
    this.#points = [point];
    this.inking = true;
    this.inkPath = strokePath(this.#points, false);
  }

  extendStroke(points: ReadonlyArray<Point>) {
    if (!this.inking) {
      return;
    }
    this.#points.push(...points);
    this.inkPath = strokePath(this.#points, false);
  }

  endStroke() {
    if (!this.inking) {
      return;
    }
    this.inking = false;
    const points = this.#points;

    const length = points.reduce(
      (s, p, i) =>
        i
          ? s + Math.hypot(p[0] - required(points[i - 1])[0], p[1] - required(points[i - 1])[1])
          : 0,
      0,
    );

    if (points.length < 8 || length < 60) {
      this.inkPath = "";

      return;
    }

    this.inkPath = strokePath(points, true);
    this.landing = true;
    setTimeout(() => {
      this.landing = false;
      this.inkPath = "";
    }, 900);
    this.doodle = outlineOf(points);
    this.picked = PEN;
    this.drawing = false;
    this.#show(this.doodle);
  }

  #show(outline: Outline) {
    this.#current = outline;
    this.#plan = sweep(this.#target);
    this.count = required(this.#plan[0]);
    this.#pump().catch(() => {});
  }

  #frameFor(next: Shown): Frame {
    const before = this.#shown ?? { outline: next.outline, n: 0 };
    const same = before.outline === next.outline;

    return {
      outline: next.outline,
      n: next.n,
      before: { outline: before.outline, n: before.n },
      freshFrom: same ? Math.min(before.n, next.n) : 0,
      loop: LOOP,
    };
  }

  #paint(svg: string) {
    return new Promise<void>((resolve) => {
      const at = ((performance.now() - this.#epoch) / 1000) % LOOP;
      const next = svgUrl(restyle(svg, { at }));
      const probe = new Image();
      probe.onload = probe.onerror = () => {
        const old = this.src;
        this.src = next;

        if (old) {
          URL.revokeObjectURL(old);
        }
        resolve();
      };

      probe.src = next;
    });
  }

  async #pump() {
    if (this.#busy) {
      return;
    }
    const fromPlan = this.#plan.length > 0;
    const next = fromPlan
      ? { outline: required(this.#current), n: required(this.#plan.shift()) }
      : this.#wanted;

    if (!fromPlan) {
      this.#wanted = undefined;
    }

    if (!next) {
      return;
    }
    const shown = this.#shown;

    if (shown && shown.outline === next.outline && shown.n === next.n) {
      return void this.#pump();
    }
    this.#busy = true;
    const begin = performance.now();
    const result = await this.#compile()(this.#frameFor(next));

    if (result.ok) {
      await this.#paint(result.svg);
      const gzip = await gzipSize(result.svg).catch(() => result.bytes);

      this.#telemetry.compiles.push({
        n: next.n,
        ms: result.ms,
        wall: performance.now() - begin,
        gzip,
        bytes: result.bytes,
      });
      this.#telemetry.shown++;
      this.#shown = next;
      this.error = "";
      this.gzip = kb(gzip);
      this.ms = `${Math.round(result.ms)} ms`;

      if (this.saveHref) {
        URL.revokeObjectURL(this.saveHref);
      }
      this.saveHref = svgUrl(result.svg);

      if (fromPlan) {
        this.count = next.n;
      }
    } else {
      this.error = result.message;
    }

    this.#busy = false;
    this.#pump().catch(() => {});
  }
}

export const [getLab, setLab] = createContext<Lab>();
