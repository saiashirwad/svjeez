<script lang="ts">
  import type { openScene } from "./session.svelte";

  let { editor }: { editor: ReturnType<typeof openScene> } = $props();
</script>

<div class="sj-transport">
  <button
    class="sj-play"
    type="button"
    aria-label={editor.paused ? "Play" : "Pause"}
    onclick={() => (editor.paused = !editor.paused)}
  >
    <svg viewBox="0 0 16 16" aria-hidden="true">
      {#if editor.paused}
        <path d="M4 2l10 6-10 6z" />
      {:else}
        <path d="M3.5 2h3v12h-3zM9.5 2h3v12h-3z" />
      {/if}
    </svg>
  </button>
  <input
    class="sj-scrub"
    type="range"
    min="0"
    max={editor.duration}
    step="any"
    aria-label="Time"
    style:--sj-p="{100 * editor.time / editor.duration}%"
    value={editor.time}
    oninput={(event) => {
      editor.paused = true;
      editor.time = event.currentTarget.valueAsNumber;
    }}
  />
  <output class="sj-time">{editor.time.toFixed(2)} / {editor.duration.toFixed(2)}s</output>
</div>
