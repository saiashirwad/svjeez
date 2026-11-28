import { group, run, sequence, shape, text, ease, enter, rect, span } from "svjeez";
import type { SceneElement, Vec } from "svjeez";
import { badge } from "./badge";
import { CACHE, CACHE_LENGTH, CACHE_SIZE, CACHE_SOURCE, cacheFlow } from "./demos";
import { SHOTS, STAGE, mono, shown, theme } from "./kit";
import { typedListing } from "./listing";
import { kb, plural } from "./measure";

/** The listing on the left, a little tighter than the other shots' so the whole file fits. */
const CODE: Vec = [STAGE.x, 100];
const TILE = { x: 720, y: 120, w: STAGE.x + STAGE.w - 720, h: 320 } as const;
const SCALE = Math.min((TILE.w - 40) / CACHE_SIZE[0], (TILE.h - 30) / CACHE_SIZE[1]);

/** When the code types in, when check runs, when the result starts playing and when the sizes come in. */
const typing = span(0.3, 2.3);
const checked = 2.9;
const plays = 3.3;
const sized = 4.1;

export const WRITE = { plays, tile: TILE } as const;

/** Shot 2, eight seconds: the scene the agent wrote types in, check passes, and what it draws plays beside it. */
export const writeShot = (): SceneElement =>
  group({ motion: shown(SHOTS.scene.duration, 0.05) }, [
    typedListing({
      name: "docs/cache-flow.ts",
      source: CACHE_SOURCE,
      size: 13,
      lineHeight: 1.35,
      at: CODE,
      typing,
    }),
    group(
      {
        offset: [TILE.x, TILE.y],
        motion: enter(span(plays - 0.4, 0.35), {
          from: { opacity: 0, offset: [0, 8] },
          curve: ease.out,
        }),
      },
      [
        shape({
          geometry: rect(TILE.w, TILE.h, { radius: 12 }),
          fill: theme.surface,
          stroke: { paint: theme.line, width: 1 },
        }),
        group(
          {
            offset: [(TILE.w - CACHE_SIZE[0] * SCALE) / 2, (TILE.h - CACHE_SIZE[1] * SCALE) / 2],
            scale: SCALE,
            origin: "own",
          },
          sequence({ when: span(plays, CACHE_LENGTH) }, cacheFlow()),
        ),
      ],
    ),
    text(
      {
        font: mono,
        size: 16,
        at: [TILE.x, TILE.y + TILE.h + 40],
        anchor: "baseline-left",
        fill: theme.text,
        motion: enter(span(checked, 0.3), { from: { opacity: 0 }, curve: ease.out }),
      },
      [
        run({ fill: theme.muted }, "$ svjeez check cache-flow.ts  "),
        run(
          { fill: CACHE.errors + CACHE.warnings === 0 ? theme.green : theme.pink },
          `${plural(CACHE.errors, "error")}, ${plural(CACHE.warnings, "warning")}`,
        ),
      ],
    ),
    badge({
      at: [TILE.x, TILE.y + TILE.h + 70],
      width: TILE.w,
      when: span(sized, 0.4),
      rows: [
        {
          name: "cache-flow.ts",
          value: `${plural(CACHE.source.lines, "line")} · ${kb(CACHE.source.bytes)}`,
        },
        {
          name: "cache-flow.svg",
          value: `${kb(CACHE.svg.bytes)}, animated, themed`,
          paint: theme.blue,
        },
      ],
    }),
  ]);
