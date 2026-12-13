<script lang="ts">
  import { openScene } from "../session.svelte";
  import Code from "../Code.svelte";
  import Transport from "../Transport.svelte";
  import "../sj.css";
  import text from "./lanterns.ts?raw";
  import first from "./lanterns.ts?svjeez&inline";

  const FILE = "lanterns.ts";

  const editor = openScene(FILE, text, { svg: first.svg, duration: 4 });
</script>

<main class="editor">
  <div class="side">
    <div class="sj-picture" bind:this={editor.picture}>
      {@html editor.svg}
    </div>
    <Transport {editor} />
  </div>
  <Code {editor} file={FILE} />
</main>

<style>
  .editor {
    display: grid;
    gap: 1.25rem;
    inline-size: min(100% - 2 * var(--gutter), 76rem);
    margin-inline: auto;
    padding-block: 1rem 3rem;
  }

  .side {
    display: grid;
    gap: 1rem;
    align-content: start;
  }

  @media (width >= 60rem) {
    .editor {
      grid-template-columns: minmax(0, 2fr) minmax(0, 3fr);
      align-items: start;
    }

    .side {
      position: sticky;
      inset-block-start: 1rem;
    }
  }

</style>
