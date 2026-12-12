import { required } from "./required.ts";
import { getScene } from "@svjeez/astro/scene";
import type { SceneImage, SceneSource } from "@svjeez/astro/scene";
import pollinate from "@examples/pollinate/index.ts";
import lilypads from "@examples/lilypads/index.ts";
import rainfall from "@examples/rainfall/index.ts";
import checkout from "@examples/checkout/index.ts";
import cache from "@examples/cache/index.ts";
import waterfall from "@examples/waterfall/index.ts";
import eviction from "@examples/eviction/index.ts";
import charts from "@examples/charts/index.ts";
import clips from "@examples/clips/index.ts";
import code from "@examples/code/index.ts";
import count from "@examples/count/index.ts";
import derived from "@examples/derived/index.ts";
import epicycles from "@examples/epicycles/index.ts";
import escapement from "@examples/escapement/index.ts";
import flowchart from "@examples/flowchart/index.ts";
import geometry from "@examples/geometry/index.ts";
import globe from "@examples/globe/index.ts";
import icons from "@examples/icons/index.ts";
import lanes from "@examples/lanes/index.ts";
import layout from "@examples/layout/index.ts";
import math from "@examples/math/index.ts";
import morph from "@examples/morph/index.ts";
import paint from "@examples/paint/index.ts";
import sequence from "@examples/sequence/index.ts";
import snailmail from "@examples/snailmail/index.ts";
import skywhale from "@examples/skywhale/index.ts";
import starfishing from "@examples/starfishing/index.ts";
import springs from "@examples/springs/index.ts";
import state from "@examples/state/index.ts";
import type from "@examples/type/index.ts";

export const REPO = "https://github.com/saiashirwad/svjeez";

export const SOURCES = `${REPO}/tree/main/examples`;

/** The posters' widths in device pixels. A card is at most about 606px wide, so most screens take the small one; the big one is for 2x screens and the example's own page. */
export const POSTER_WIDTHS = [600, 1200] as const;

/** How many of the gallery's twelve columns a card takes. */
export type Span = 4 | 5 | 6 | 7;

/** Every example on the site, by its folder name in `examples/`: the id its page, card and source link go by. */
const SCENES = {
  pollinate,
  lilypads,
  rainfall,
  checkout,
  cache,
  waterfall,
  eviction,
  charts,
  clips,
  code,
  count,
  derived,
  epicycles,
  escapement,
  flowchart,
  geometry,
  globe,
  icons,
  lanes,
  layout,
  math,
  morph,
  paint,
  sequence,
  snailmail,
  skywhale,
  starfishing,
  springs,
  state,
  type,
} satisfies Record<string, SceneSource>;

export type ExampleName = keyof typeof SCENES;

type Row = ReadonlyArray<readonly [ExampleName, Span]>;
const ROWS: ReadonlyArray<{ heading: string; items: Row }> = [
  {
    heading: "Garden algorithms",
    items: [
      ["pollinate", 4],
      ["lilypads", 4],
      ["rainfall", 4],
    ],
  },
  {
    heading: "Follow a route",
    items: [
      ["checkout", 7],
      ["globe", 5],
    ],
  },
  {
    heading: "One request, three views",
    items: [
      ["cache", 4],
      ["eviction", 4],
      ["waterfall", 4],
    ],
  },
  {
    heading: "Bedtime stories",
    items: [
      ["snailmail", 4],
      ["skywhale", 4],
      ["starfishing", 4],
    ],
  },
];
// Keep original studies accessible by their existing URLs and out of the featured rotation.
const STUDIES: ReadonlyArray<Row> = [
  [
    ["code", 5],
    ["charts", 7],
    ["sequence", 4],
    ["math", 4],
    ["state", 4],
    ["flowchart", 5],
    ["lanes", 7],
  ],
  [
    ["epicycles", 6],
    ["paint", 6],
  ],
  [
    ["type", 4],
    ["morph", 4],
    ["springs", 4],
  ],
  [
    ["clips", 7],
    ["count", 5],
  ],
  [
    ["derived", 4],
    ["escapement", 4],
    ["geometry", 4],
  ],
  [
    ["layout", 6],
    ["icons", 6],
  ],
];

/**
 * When a card takes its picture, for an example whose still moment does not show what it is about: epicycles holds the
 * finished pi, so its card catches the circles still tracing it.
 */
const MOMENTS: Partial<Record<ExampleName, number>> = { epicycles: 9.5 };

export interface Example {
  readonly name: ExampleName;
  readonly span: Span;
  readonly scene: SceneImage;
  /** When its link-preview card takes its picture, in seconds. The scene's still moment if not set. */
  readonly moment?: number;
}

const cards = (row: Row): ReadonlyArray<Example> =>
  row.map(([name, span]) => ({
    name,
    span,
    scene: getScene(SCENES[name], { posters: { widths: POSTER_WIDTHS, quality: 0.85 } }),
    moment: MOMENTS[name],
  }));

export const shelves = ROWS.map(({ heading, items }) => ({ heading, examples: cards(items) }));
const gallery = shelves.flatMap((row) => row.examples);
const studies = STUDIES.flatMap(cards);
export const examples = [...gallery, ...studies];

/** The example with this name, and its neighbors in the gallery's order (wrapping around). */
export const example = (name: string) => {
  const collection = gallery.some((item) => item.name === name) ? gallery : studies;
  const i = collection.findIndex((example) => example.name === name);

  if (i < 0) {
    throw new Error(`No example is called ${name}.`);
  }

  const at = (j: number) => required(collection[(j + collection.length) % collection.length]);

  return { ...at(i), prev: at(i - 1), next: at(i + 1) };
};
