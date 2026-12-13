<script lang="ts">
  import { linesOf } from "./a/source";
  import type { openScene } from "./session.svelte";
  import Literal from "./Literal.svelte";

  let { editor, file }: { editor: ReturnType<typeof openScene>; file: string } = $props();
  let typing = $state(false);
  const lines = $derived(linesOf(editor.draft, editor.source?._tag === "Parsed" ? editor.source.signals : {}));

  function history(event: KeyboardEvent) {
    if (typing || !(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== "z") {return;}
    event.preventDefault();
    editor.history(event.shiftKey);
  }
</script>

<svelte:window onkeydown={history} />

<section class="sj-code" aria-label="Scene source">
  <header class="sj-file">
    {file}
    <button type="button" onclick={() => {
      editor.sync();
      typing = !typing;
    }}>{typing ? "Done" : "Edit source"}</button>
  </header>
  {#if editor.error}
    <p class="sj-error" role="alert">{editor.error}</p>
  {/if}
  {#if typing}
    <textarea
      value={editor.draft}
      spellcheck="false"
      aria-label={file + " source"}
      onblur={editor.sync}
      oninput={(event) => editor.edit(event.currentTarget.value)}
    ></textarea>
  {:else}
    <pre class="sj-source"><code>{#each lines as line (line.n)}<span class="sj-line">{#each line.pieces as piece, index (index)}{#if piece.kind === "text"}<span class={piece.tone ? "sj-" + piece.tone : undefined}>{piece.text}</span>{:else}<Literal {editor} {piece} />{/if}{/each}</span>{/each}</code></pre>
  {/if}
</section>
