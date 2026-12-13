<script lang="ts">
  import { valuesOf } from "@svjeez/live";
  import { openScene } from "../session.svelte";
  import { defaults } from "svjeez/params";
  import Code from "../Code.svelte";
  import Transport from "../Transport.svelte";
  import "../sj.css";
  import { clamp } from "../util";
  import text from "./pendulum.ts?raw";
  import first from "./pendulum.ts?svjeez&inline";
  import { handles as handlePoints, params } from "./pendulum";

  const FILE = "pendulum.ts";
  const W = 480;
  const H = 320;

  const editor = openScene(FILE, text, { svg: first.svg, duration: 2 * Math.PI * Math.sqrt(params.length.value / 2000) });
  /** The param values the source currently says, or the schema's defaults before the session opens. */
  const values = $derived.by(() => {
    const fresh = defaults(params);
    const source = editor.source;

    if (source?._tag !== "Parsed") {
      return fresh;
    }

    const found = valuesOf(source.signals);

    return {
      length: typeof found["length"] === "number" ? found["length"] : fresh.length,
      swing: typeof found["swing"] === "number" ? found["swing"] : fresh.swing,
      bob: typeof found["bob"] === "number" ? found["bob"] : fresh.bob,
    };
  });

  const points = $derived(handlePoints(values));
  const handleEntries = $derived(
    Object.entries(points).flatMap(([key, point]) => (point ? [[key, point] as const] : [])),
  );

  /** The pivot, read off the length handle: it hangs straight below it by the rod's length. */
  const pivot = $derived.by(() => {
    const lengthPoint = points.length;

    return lengthPoint
      ? { x: lengthPoint.x, y: lengthPoint.y - values.length }
      : { x: 240, y: 36 };
  });

  let dragKey = $state<string>();
  const snap = (key: string, raw: number) => {
    const param = params[key as keyof typeof params];
    const stepped = Math.round(raw / param.step) * param.step;

    return Number(clamp(stepped, param.min, param.max).toFixed(10));
  };

  const dragTo = (key: string, event: PointerEvent) => {
    if (!editor.picture) {
      return;
    }

    const rect = editor.picture.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width) * W;
    const y = ((event.clientY - rect.top) / rect.height) * H;

    if (key === "length") {
      editor.set(key, snap(key, y - pivot.y));
    } else if (key === "swing") {
      const deg = (Math.atan2(x - pivot.x, y - pivot.y) * 180) / Math.PI;

      editor.set(key, snap(key, -deg));
    } else {
      editor.set(key, snap(key, Math.hypot(x - pivot.x, y - pivot.y) - values.length));
    }
  };
</script>

<main class="live">
  <div class="side">
    <div class="sj-picture" bind:this={editor.picture}>
      {@html editor.svg}
      {#each handleEntries as [key, point] (key)}
        <button
          class="sj-grip"
          type="button"
          data-text={values[key as keyof typeof values]}
          data-selected={dragKey === key || undefined}
          style:left="{(point.x / W) * 100}%"
          style:top="{(point.y / H) * 100}%"
          aria-label="{key} handle"
          onpointerdown={(e) => {
            dragKey = key;
            e.currentTarget.setPointerCapture(e.pointerId);
            dragTo(key, e);
          }}
          onpointermove={(e) => dragKey === key && dragTo(key, e)}
          onpointerup={() => {
            dragKey = undefined;
          }}
          onpointercancel={() => {
            dragKey = undefined;

          }}
          onkeydown={(e) => {
            const step = params[key as keyof typeof params].step;
            const delta =
              e.key === "ArrowUp" || e.key === "ArrowRight"
                ? -step
                : e.key === "ArrowDown" || e.key === "ArrowLeft"
                  ? step
                  : undefined;

            if (delta !== undefined) {
              e.preventDefault();
              editor.set(key, snap(key, values[key as keyof typeof values] + delta));

            }
          }}
        ></button>
      {/each}
    </div>
    <Transport {editor} />
  </div>
  <Code {editor} file={FILE} />
</main>

<style>
  .live {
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
    .live {
      grid-template-columns: minmax(0, 3fr) minmax(0, 2fr);
      align-items: start;
    }

    .side {
      position: sticky;
      inset-block-start: 1rem;
    }
  }

</style>
