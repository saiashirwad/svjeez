<script lang="ts">
  import { formatNumber } from "@svjeez/live";
  import { flushSync } from "svelte";
  import { clamp } from "../util";
  import { getLab } from "./lab.svelte";
  import type { NumPiece } from "./source";

  let { piece }: { piece: NumPiece } = $props();
  const lab = getLab();

  let text = $derived(piece.text);

  const signal = $derived(piece.signal);
  const range = $derived(
    signal.kind === "number" || signal.kind === "span" || signal.kind === "vec"
      ? signal.range
      : { min: 0, max: 1, step: 0.01 },
  );
  const label = $derived(
    signal.label +
      (signal.kind === "span"
        ? piece.site === 1
          ? " length"
          : " start"
        : signal.kind === "vec"
          ? piece.site === 1
            ? " y"
            : " x"
          : ""),
  );

  const decimals = (n: number) => (String(n).split(".")[1] ?? "").length;

  /** `v` clamped into the range and rounded to its step, without float dust. */
  const fit = (v: number): number => {
    const stepped =
      range.min + Math.round((clamp(v, range.min, range.max) - range.min) / range.step) * range.step;

    return Number(
      Math.min(range.max, stepped).toFixed(Math.max(decimals(range.step), decimals(range.min))),
    );
  };

  let el: HTMLSpanElement;
  let held: { v0: number; x0: number } | null = $state.raw(null);

  const set = (v: number) => {
    const next = formatNumber(fit(v), text, range.step);

    if (next === text) {return;}
    lab.edit(piece.from, text.length, next);
    // The HUD centers on the new text, so it must be on the page first.
    flushSync(() => (text = next));
    lab.showHud(el, label, (fit(v) - range.min) / (range.max - range.min || 1));
  };

  const down = (e: PointerEvent & { currentTarget: HTMLSpanElement }) => {
    if (e.button !== 0) {return;}
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    held = { v0: Number(text), x0: e.clientX };
    lab.grab();
  };

  const move = (e: PointerEvent) => {
    if (!held) {return;}
    const fine = e.shiftKey ? 0.2 : 1;
    set(held.v0 + (((e.clientX - held.x0) * (range.max - range.min)) / 260) * fine);
  };

  const up = () => {
    if (!held) {return;}
    held = null;
    lab.release();
  };

  const key = (e: KeyboardEvent) => {
    if (e.key !== "ArrowUp" && e.key !== "ArrowDown") {return;}
    e.preventDefault();
    set(Number(text) + (e.key === "ArrowUp" ? 1 : -1) * range.step);
    lab.commit();
  };
</script>

<span
  bind:this={el}
  class={["c-num", "la-scrub", { "is-dragging": held }]}
  tabindex="0"
  role="slider"
  aria-label={label || "number"}
  aria-valuemin={range.min}
  aria-valuemax={range.max}
  aria-valuenow={Number(text)}
  title={label ? `${label}: drag sideways` : "drag sideways"}
  onpointerdown={down}
  onpointermove={move}
  onpointerup={up}
  onpointercancel={up}
  onkeydown={key}
  onblur={() => lab.hideHud()}>{text}</span
>

<style>
  .la-scrub {
    cursor: ew-resize;
    border-radius: 0.25em;
    text-decoration: underline dotted 1.5px;
    text-underline-offset: 0.3em;
    touch-action: pan-y;
    user-select: none;
    -webkit-user-select: none;
  }
  .la-scrub.is-dragging {
    background: color-mix(in oklch, var(--la-num) 22%, transparent);
    box-shadow: 0 0 0 2px color-mix(in oklch, var(--la-num) 22%, transparent);
    text-decoration-style: solid;
  }
  @media (hover: hover) and (pointer: fine) {
    .la-scrub:hover {
      background: color-mix(in oklch, var(--la-num) 14%, transparent);
    }
  }
  :global(.has-error) .la-scrub.is-dragging {
    color: var(--code-tag);
    text-decoration: wavy underline 1px;
  }
</style>
