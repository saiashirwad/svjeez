<script lang="ts">
  import Code from "../Code.svelte";
  import Transport from "../Transport.svelte";
  import { openScene } from "../session.svelte";
  import "../sj.css";
  import text from "./wave.ts?raw";
  import first from "./wave.ts?svjeez&inline";

  const FILE = "wave.ts";
  const editor = openScene(FILE, text, { svg: first.svg, duration: 1.2 });
</script>

<div class="editor">
  <div class="side">
    <div class="sj-picture" bind:this={editor.picture}>
      {@html editor.svg}
    </div>
    <Transport {editor} />
  </div>
  <Code {editor} file={FILE} />
</div>

<style>
  .editor {
    display: grid;
    gap: 1.25rem;
  }

  .side {
    display: grid;
    gap: 0.875rem;
    align-content: start;
    min-inline-size: 0;
  }

  /* The scene has no background of its own, so it sits on the same panel as the code. */
  .sj-picture {
    background: var(--win-bg);
  }

  @media (width >= 56rem) {
    .editor {
      grid-template-columns: minmax(0, 5fr) minmax(0, 6fr);
      align-items: start;
      gap: var(--gap);
    }

    .side {
      position: sticky;
      inset-block-start: 1rem;
    }
  }
</style>
