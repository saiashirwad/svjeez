import { measureTab, tab, tabTimeline } from "@svjeez/tab";
import type { TabProps, Timeline } from "@svjeez/tab";
import { Data, Effect } from "effect";
import { font, group, scene, shape } from "svjeez";
import { emitSvg } from "svjeez/render";
import type { SceneError } from "svjeez/render";
import { fromTab } from "./errors.ts";
import { theme } from "../theme.ts";
import type { Look } from "./look.ts";
import { BASE_BPM } from "./score.ts";

export const MARGIN = 24;
export const CLOCK = "tab";

export interface RenderInput {
  readonly score: string;
  readonly tuning: ReadonlyArray<string>;
  readonly size: number;
  /** The width of the whole drawing, in pixels. */
  readonly width: number;
  readonly look: Look;
  /** Restyles single notes; the layers' highlighters. */
  readonly notes: TabProps["notes"] | undefined;
}

export interface Rendered {
  readonly svg: string;
  readonly timeline: Timeline;
}

const geist = font.load(
  "https://cdn.jsdelivr.net/fontsource/fonts/geist@5.3.0/latin-400-normal.ttf",
);

/** The Geist font didn't load, so nothing can be drawn. */
export class FontUnavailable extends Data.TaggedError("FontUnavailable")<{
  readonly message: string;
  readonly cause: unknown;
}> {}

/** Draws the tab and its timeline from the same props. A score or tuning @svjeez/tab can't take fails with why. */
export const render = (input: RenderInput): Effect.Effect<Rendered, FontUnavailable | SceneError> =>
  Effect.tryPromise({
    try: () => geist,
    catch: (cause) => new FontUnavailable({ message: "The Geist font did not load.", cause }),
  }).pipe(
    Effect.flatMap((loadedFont) =>
      Effect.fromResult(
        fromTab((): Rendered => {
          const { ink, line, muted, accent } = input.look.colors ?? {};
          const props = {
            score: input.score,
            font: loadedFont,
            width: input.width - 2 * MARGIN,
            size: input.size,
            tuning: input.tuning,
            at: [MARGIN, MARGIN] as const,
            colors: {
              line: line ?? theme.border,
              ink: ink ?? theme.text,
              muted: muted ?? theme.muted,
              accent: accent ?? theme.orange,
            },
            ...(input.look.style && { style: input.look.style }),
            ...(input.notes && { notes: input.notes }),
            play: { start: 0, bpm: BASE_BPM, clock: CLOCK },
          };
          const {
            size: [, height],
            end = 0,
          } = measureTab(props);
          const svg = emitSvg(
            scene(
              {
                size: [input.width, height + 2 * MARGIN],
                duration: end + 0.5,
                loop: false,
                title: "Tab",
                theme,
              },
              (canvas) =>
                group([shape({ geometry: canvas.rect, fill: theme.background }), tab(props)]),
            ),
          );

          return { svg, timeline: tabTimeline(props) };
        }),
      ),
    ),
  );
