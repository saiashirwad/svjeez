import { createContext } from "svelte";
import { svgUrl } from "../util";
import { defaults } from "svjeez/params";
import type { NumberParam, Schema, Values } from "svjeez/params";
import { params } from "./scene";
import type { Feel } from "./scene";
import first from "./scene.ts?svjeez";

export const DEFAULT_FEEL: Feel = defaults(params);

const decimals = (n: number) => (String(n).split(".")[1] ?? "").length;

/** `v` clamped into the param's range and rounded to its step, without float dust. */
export const fit = (p: NumberParam, v: number): number => {
  const stepped =
    p.min + Math.round((Math.min(p.max, Math.max(p.min, v)) - p.min) / p.step) * p.step;

  return Number(Math.min(p.max, stepped).toFixed(Math.max(decimals(p.step), decimals(p.min))));
};

/** `patch` with every number fitted to its param, so a control can pass a raw reading and stay in range. */
const fitValues = <S extends Schema>(schema: S, patch: Partial<Values<S>>): Partial<Values<S>> =>
  // SAFETY: each entry keeps its key, and a number param's value, a number, is replaced by a fitted number.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- Object.fromEntries loses the schema keys preserved by this map.
  Object.fromEntries(
    Object.entries(patch).map(([key, value]) => {
      const p = schema[key];

      return [key, p?.kind === "number" ? fit(p, Number(value)) : value];
    }),
  ) as Partial<Values<S>>;

export class Lab {
  feel = $state.raw<Feel>(DEFAULT_FEEL);

  update(patch: Partial<Feel>) {
    this.feel = { ...this.feel, ...fitValues(params, patch) };
  }
}

export const [getLab, setLab] = createContext<Lab>();

interface Reply {
  readonly id: number;
  readonly ok: boolean;
  readonly svg?: string;
  readonly gzip?: number;
  readonly ms: number;
  readonly error?: string;
}

/** The compiled file the stage shows: the build's picture of the default feel until the first edit compiles. */
export class Stage {
  url = $state(first.src);
  files = $state(0);
  gzip = $state(0);
  ms = $state(0);
  error = $state<string>();

  #worker: Worker | undefined;
  #sent = 0;
  #pending?: Feel;

  dispose() {
    this.#worker?.terminate();
    if (this.url.startsWith("blob:")) {
      URL.revokeObjectURL(this.url);
    }
  }

  build(feel: Feel) {
    const worker = (this.#worker ??= this.#start());
    const id = ++this.#sent;

    if (!this.#pending) {
      worker.postMessage({ id, feel });
    }
    this.#pending = feel;
  }

  #start(): Worker {
    const worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });

    worker.onmessage = ({ data }: MessageEvent<Reply>) => {
      if (data.id < this.#sent) {
        worker.postMessage({ id: this.#sent, feel: this.#pending });
        return;
      }
      this.#pending = undefined;

      if (!data.ok || data.svg === undefined) {
        this.error = data.error ?? "The scene did not build.";

        return;
      }

      const old = this.url;
      this.url = svgUrl(data.svg);
      this.files++;
      this.gzip = data.gzip ?? 0;
      this.ms = Math.round(data.ms);
      this.error = undefined;

      if (old.startsWith("blob:")) {
        setTimeout(() => URL.revokeObjectURL(old), 2000);
      }
    };

    return worker;
  }
}
