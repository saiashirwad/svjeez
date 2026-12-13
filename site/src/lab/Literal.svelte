<script lang="ts">
  import { curvePath, easeText, pointsOf } from "./a/curves";
  import type { Piece } from "./a/source";
  import type { openScene } from "./session.svelte";
  import { clamp } from "./util";

  let { editor, piece }: {
    editor: ReturnType<typeof openScene>;
    piece: Exclude<Piece, { kind: "text" }>;
  } = $props();

  const signal = $derived(piece.signal);
  const range = $derived("range" in signal ? signal.range : undefined);
  let drag = $state<{ x: number; value: number }>();
  let pop = $state<HTMLSpanElement>();
  let handle: number | undefined;
  const points = $derived(pointsOf(piece.text));

  function change(value: number) {
    if (!range) {return;}
    const next = Number(clamp(Math.round(value / range.step) * range.step, range.min, range.max).toFixed(10));
    if (signal.kind === "number") {editor.set(signal.key, next);}
    if (signal.kind === "span") {
      editor.set(signal.key, { ...signal.value, [piece.site ? "duration" : "start"]: next });
    }
    if (signal.kind === "vec") {
      editor.set(signal.key, piece.site ? [signal.value[0], next] : [next, signal.value[1]]);
    }
  }

  function bend(index: number, x: number, y: number) {
    const next = [...points];
    next[index] = Number(clamp(x, 0, 1).toFixed(2));
    next[index + 1] = Number(clamp(y, -0.8, 2.2).toFixed(2));
    editor.set(signal.key, easeText(next));
  }
</script>

{#if piece.kind === "num" && range}
  <span
    class="sj-num"
    data-sj-key={signal.key}
    data-dragging={drag ? "" : undefined}
    role="slider"
    tabindex="0"
    aria-label={signal.label}
    aria-valuemin={range.min}
    aria-valuemax={range.max}
    aria-valuenow={Number(piece.text)}
    title="Drag sideways or use the arrow keys"
    onpointerdown={(event) => {
      if (event.button !== 0) return;
      event.preventDefault();
      event.currentTarget.focus({ preventScroll: true });
      event.currentTarget.setPointerCapture(event.pointerId);
      drag = { x: event.clientX, value: Number(piece.text) };
    }}
    onpointermove={(event) => {
      if (!drag) return;
      const delta = (event.clientX - drag.x) * (event.shiftKey ? 0.2 : 1);
      change(drag.value + delta * Math.max(range.step, (range.max - range.min) / 300));
    }}
    onlostpointercapture={() => (drag = undefined)}
    onkeydown={(event) => {
      if (!event.key.startsWith("Arrow")) return;
      event.preventDefault();
      const sign = event.key === "ArrowLeft" || event.key === "ArrowDown" ? -1 : 1;
      change(Number(piece.text) + sign * range.step * (event.shiftKey ? 10 : 1));
    }}>{piece.text}</span>
{:else if piece.kind === "color" && signal.kind === "color"}
  <span class="sj-color"><input class="sj-swatch" type="color" aria-label={signal.label}
    value={signal.value.toLowerCase()} oninput={(event) => editor.set(signal.key, event.currentTarget.value.toUpperCase())}
  /><span class="sj-string">{piece.text}</span></span>
{:else if piece.kind === "ease"}
  <span class="sj-ease"><button
    type="button"
    class="sj-glyph"
    aria-label={"Bend " + signal.label}
    aria-haspopup="dialog"
    onclick={(event) => {
      if (!pop?.togglePopover()) return;
      const box = event.currentTarget.getBoundingClientRect();
      pop.style.left = Math.max(8, Math.min(box.left, innerWidth - pop.offsetWidth - 8)) + "px";
      pop.style.top = (box.bottom + pop.offsetHeight + 12 < innerHeight ? box.bottom + 6 : Math.max(8, box.top - pop.offsetHeight - 6)) + "px";
      pop.querySelector<SVGElement>(".sj-handle")?.focus({ preventScroll: true });
    }}
    ><svg viewBox="-2 -8 28 28" aria-hidden="true"><rect class="sj-box" width="24" height="18" rx="2" /><path class="sj-path" d={curvePath(points, x => x * 24, y => 18 - y * 18)} /></svg></button
  ><span class="sj-ease-text">{piece.text}</span
  ><span bind:this={pop} popover="auto" class="sj-pop" data-curve={piece.text} role="dialog" aria-label="Ease curve">
    <svg class="sj-curve" viewBox="0 0 200 240" role="presentation"
      onpointermove={(event) => {
        if (handle === undefined) return;
        const box = event.currentTarget.getBoundingClientRect();
        bend(handle, ((event.clientX - box.left) * 200 / box.width - 20) / 140, (195 - (event.clientY - box.top) * 240 / box.height) / 85);
      }}
      onlostpointercapture={() => (handle = undefined)}
    >
      <rect class="sj-box" x="20" y="110" width="140" height="85" />
      <path class="sj-path" d={curvePath(points, x => 20 + x * 140, y => 195 - y * 85)} />
      {#each [0, 2] as index (index)}
        {@const x = points[index] ?? 0}
        {@const y = points[index + 1] ?? 0}
        <line class="sj-arm" x1={index ? 160 : 20} y1={index ? 110 : 195} x2={20 + x * 140} y2={195 - y * 85} />
        <circle
          class="sj-handle" cx={20 + x * 140} cy={195 - y * 85} r="7"
          role="slider" tabindex="0" aria-label={index ? "Second control point" : "First control point"}
          aria-valuemin={-0.8} aria-valuemax={2.2} aria-valuenow={y} aria-valuetext={"x " + x + ", y " + y}
          onpointerdown={(event) => {
            handle = index;
            event.currentTarget.setPointerCapture(event.pointerId);
          }}
          onkeydown={(event) => {
            if (!event.key.startsWith("Arrow")) return;
            event.preventDefault();
            const step = event.shiftKey ? 0.1 : 0.01;
            bend(index, x + (event.key === "ArrowRight" ? step : event.key === "ArrowLeft" ? -step : 0),
              y + (event.key === "ArrowUp" ? step : event.key === "ArrowDown" ? -step : 0));
          }}
        />
      {/each}
    </svg></span></span>
{:else}
  {piece.text}
{/if}
