<script lang="ts">
  import { getLab, PEN } from "./fourier-lab.svelte";
  import { params, PRESETS } from "./shapes";
  import Tile from "./Tile.svelte";

  const lab = getLab();
  const { min, max } = params.circles;
  // Logarithmic spacing keeps the first few circles easy to select.
  const position = $derived(Math.round(1000 * Math.log(lab.count / min) / Math.log(max / min)));
</script>

<section aria-label="Controls">
  <label class="number" style:--fill="{position / 10}%">
    <output>{lab.count}</output>
    <span class="muted">circles</span>
    <input
      type="range"
      min="0"
      max="1000"
      aria-label="circles"
      aria-valuetext={String(lab.count)}
      value={position}
      oninput={(event) => lab.setCount(Math.round(min * (max / min) ** (event.currentTarget.valueAsNumber / 1000)))}
    />
  </label>

  <div class="tiles" role="radiogroup" aria-label="Shape">
    <Tile
      label="Draw your own"
      pencil
      thumb={lab.doodleThumb}
      checked={lab.picked === PEN}
      onclick={() => lab.togglePen()}
    />
    {#each PRESETS as { name } (name)}
      <Tile
        label={name}
        thumb={lab.thumbs.get(name)}
        checked={lab.picked === name}
        onclick={() => lab.pickPreset(name)}
      />
    {/each}
  </div>
</section>

<style>
  section {
    display: grid;
    gap: 1.5rem;
    align-content: start;
  }

  .tiles {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 0.5rem;
  }

  @media (width < 60rem) {
    .tiles {
      grid-template-columns: repeat(6, minmax(0, 1fr));
    }
  }
  .muted {
    color: var(--muted);
  }

  .number {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 0.25rem 0.6rem;
  }

  output {
    font: 600 clamp(2.5rem, 2rem + 2vw, 3.5rem) / 1 var(--mono);
    font-variant-numeric: tabular-nums;
    letter-spacing: -0.04em;
  }

  input[type="range"] {
    flex-basis: 100%;
    appearance: none;
    inline-size: 100%;
    block-size: 2.75rem;
    margin: 0;
    background: transparent;
    cursor: grab;
  }

  input[type="range"]:active {
    cursor: grabbing;
  }

  input[type="range"]::-webkit-slider-runnable-track {
    block-size: 0.75rem;
    border-radius: 1rem;
    background:
      linear-gradient(
        to right,
        transparent var(--fill, 50%),
        color-mix(in oklch, var(--bg) 84%, transparent) 0
      ),
      linear-gradient(to right in oklch longer hue, oklch(72% 0.17 25), oklch(72% 0.17 340));
    box-shadow: inset 0 0 0 1px var(--ring);
  }

  input[type="range"]::-moz-range-track {
    block-size: 0.75rem;
    border-radius: 1rem;
    background:
      linear-gradient(
        to right,
        transparent var(--fill, 50%),
        color-mix(in oklch, var(--bg) 84%, transparent) 0
      ),
      linear-gradient(to right in oklch longer hue, oklch(72% 0.17 25), oklch(72% 0.17 340));
    box-shadow: inset 0 0 0 1px var(--ring);
  }

  input[type="range"]::-webkit-slider-thumb {
    appearance: none;
    inline-size: 1.75rem;
    block-size: 1.75rem;
    margin-block-start: -0.5rem;
    border-radius: 50%;
    background: var(--ink);
    box-shadow:
      0 0 0 4px var(--bg),
      0 2px 10px var(--shadow);
  }

  input[type="range"]::-moz-range-thumb {
    inline-size: 1.75rem;
    block-size: 1.75rem;
    border: 0;
    border-radius: 50%;
    background: var(--ink);
    box-shadow:
      0 0 0 4px var(--bg),
      0 2px 10px var(--shadow);
  }

  input[type="range"]:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 4px;
    border-radius: 1rem;
  }
</style>
