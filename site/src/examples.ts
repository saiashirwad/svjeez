import { spawnSync } from "node:child_process";
import { required } from "./required.ts";
import { getScene } from "@svjeez/astro/scene";
import type { SceneSource } from "@svjeez/astro/scene";
import cables from "@examples/cables/index.ts";
import charts from "@examples/charts/index.ts";
import globe from "@examples/globe/index.ts";
import effects from "@examples/effects/index.ts";
import explainer from "@examples/explainer/index.ts";
import flowchart from "@examples/flowchart/index.ts";
import fonts from "@examples/fonts/index.ts";
import horizon from "@examples/horizon/index.ts";
import images from "@examples/images/index.ts";
import lanes from "@examples/lanes/index.ts";
import code from "@examples/code/index.ts";
import leaderboard from "@examples/leaderboard/index.ts";
import map from "@examples/map/index.ts";
import math from "@examples/math/index.ts";
import metrics from "@examples/metrics/index.ts";
import newspaper from "@examples/newspaper/index.ts";
import releaseCard from "@examples/release-card/index.ts";
import sequence from "@examples/sequence/index.ts";
import state from "@examples/state/index.ts";
import terminal from "@examples/terminal/index.ts";
import { REPO } from "./links";

// Keep a gallery's source links on the revision that rendered it, including branch previews.
const revision = spawnSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" });
export const SOURCES = `${REPO}/tree/${revision.status === 0 ? revision.stdout.trim() : "main"}/examples`;

/** The posters' widths in device pixels. A card is at most about 606px wide, so most screens take the small one; the big one is for 2x screens and the example's own page. */
const POSTER_WIDTHS = [600, 1200];

/** How many of the gallery's twelve columns a card takes. */
export type Span = 4 | 5 | 6 | 7;

/** The gallery in order, a row of twelve columns at a time: an example's folder in `examples/`, its scene and its span. */
const GALLERY: ReadonlyArray<readonly [name: string, scene: SceneSource, span: Span]> = [
  ["globe", globe, 7],
  ["cables", cables, 5],

  ["map", map, 4],
  ["newspaper", newspaper, 4],
  ["horizon", horizon, 4],

  ["explainer", explainer, 5],
  ["charts", charts, 7],

  ["code", code, 4],
  ["math", math, 4],
  ["terminal", terminal, 4],

  ["flowchart", flowchart, 7],
  ["state", state, 5],

  ["sequence", sequence, 4],
  ["lanes", lanes, 4],
  ["effects", effects, 4],

  ["fonts", fonts, 6],
  ["images", images, 6],

  ["metrics", metrics, 4],
  ["leaderboard", leaderboard, 4],
  ["release-card", releaseCard, 4],
];

export const examples = GALLERY.map(([name, scene, span]) => ({
  name,
  span,
  scene: getScene(scene, { posters: { widths: POSTER_WIDTHS, quality: 0.85 } }),
}));

/** The example with this name, and its neighbors in the gallery's order (wrapping around). */
export const example = (name: string) => {
  const i = examples.findIndex((example) => example.name === name);

  if (i < 0) {
    throw new Error(`No example is called ${name}.`);
  }

  const at = (j: number) => required(examples[(j + examples.length) % examples.length]);

  return { ...at(i), prev: at(i - 1), next: at(i + 1) };
};
