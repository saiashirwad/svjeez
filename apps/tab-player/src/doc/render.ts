import { parse, tabRows, tabTimeline } from "@svjeez/tab";
import type { PlayMarks, TabProps, Timeline } from "@svjeez/tab";
import { Data, Effect } from "effect";
import { font, group, scene } from "svjeez";
import { emitSvg } from "svjeez/render";
import type { SceneError } from "svjeez/render";
import { fromTab } from "./errors.ts";
import { theme } from "../theme.ts";
import type { Look } from "./look.ts";

export const MARGIN = 24;

export interface RenderInput {
  readonly score: string;
  readonly tuning: ReadonlyArray<string>;
  readonly size: number;
  /** Quarter notes a minute at normal speed: the piece's tempo. */
  readonly bpm: number;
  /** The width of the whole drawing, in pixels. */
  readonly width: number;
  readonly look: Look;
  /** Restyles single notes; the layers' highlighters. */
  readonly notes: TabProps["notes"] | undefined;
  /** Spreads the measures to fill the width when they fit on one line with room to spare, as the study view wants. */
  readonly fill?: boolean;
  /** The number of the first measure, from 0, when the score is a stretch from the middle of a piece. */
  readonly firstMeasure?: number;
  /** Pixels kept under each line's bottom string, before the rhythm. */
  readonly roomBelow?: number;
  /** Pixels kept above each line's top string, under the chord symbols. */
  readonly roomAbove?: number;
}

/** One line of the tab, drawn on its own. */
export interface Row {
  /** Names what the row shows: rows with one key look the same. */
  readonly key: string;
  /** Where the row sits in the drawing, and how tall it is, in pixels. */
  readonly top: number;
  readonly height: number;
  /** The row's SVG, drawn the first time any drawing asks for a row with its key. */
  readonly svg: () => string;
}

/** The tab as rows stacked down the drawing, what to draw over them while playing, and when each beat plays. */
export interface Rendered {
  readonly width: number;
  readonly height: number;
  readonly rows: ReadonlyArray<Row>;
  readonly marks: PlayMarks;
  readonly timeline: Timeline;
}

const geist = font.load(
  "https://cdn.jsdelivr.net/fontsource/fonts/geist@5.3.0/latin-500-normal.ttf",
);

/** The Geist font didn't load, so nothing can be drawn. */
export class FontUnavailable extends Data.TaggedError("FontUnavailable")<{
  readonly message: string;
  readonly cause: unknown;
}> {}

/** Row SVGs by row key and width, the most recently used last: a few drawings of a long tab, some 10 MB at most. */
export const drawnRows = new Map<string, string>();
const KEPT = 500;

/**
 * The rows of a tab `width` wide, with MARGIN around it. Each row's SVG is drawn once per key and kept, so after an
 * edit only the rows it changed are drawn again.
 */
export const rowsOf = (props: TabProps, width: number): Omit<Rendered, "timeline"> => {
  const { size, rows, marks } = tabRows({ ...props, at: [MARGIN, MARGIN] });
  const height = size[1] + 2 * MARGIN;

  return {
    width,
    height,
    marks,
    rows: rows.map((row, i): Row => {
      // The first row takes the margin above the tab and the last the one below it.
      const top = i === 0 ? 0 : row.top;
      const bottom = i === rows.length - 1 ? height : row.top + row.height;
      const key = `${row.key}:${width}`;
      const shift = props.firstMeasure ?? 0;

      return {
        key,
        top,
        height: bottom - top,
        svg: () => {
          const kept = drawnRows.get(key);

          if (kept !== undefined) {
            drawnRows.delete(key);
            drawnRows.set(key, kept);

            return kept;
          }
          const [first, last] = row.measures;
          const svg = emitSvg(
            scene(
              {
                size: [width, bottom - top],
                duration: 1,
                loop: false,
                title:
                  first === last
                    ? `Measure ${first + 1 + shift}`
                    : `Measures ${first + 1 + shift}–${last + 1 + shift}`,
                theme,
              },
              () => group({ offset: [0, -top] }, [row.draw()]),
            ),
            { prefix: `r${row.key}`, ids: true },
          );
          drawnRows.set(key, svg);

          for (const old of drawnRows.keys()) {
            if (drawnRows.size <= KEPT) {
              break;
            }
            drawnRows.delete(old);
          }

          return svg;
        },
      };
    }),
  };
};

/** Lays the tab out as rows and times its beats, from the same props. A score or tuning @svjeez/tab can't take fails with why. */
export const render = (input: RenderInput): Effect.Effect<Rendered, FontUnavailable | SceneError> =>
  Effect.tryPromise({
    try: () => geist,
    catch: (cause) => new FontUnavailable({ message: "The Geist font did not load.", cause }),
  }).pipe(
    Effect.flatMap((loadedFont) =>
      Effect.fromResult(
        fromTab((): Rendered => {
          const { ink, line, muted, accent } = input.look.colors ?? {};
          const natural = {
            score: input.score,
            font: loadedFont,
            width: input.width - 2 * MARGIN,
            size: input.size,
            tuning: input.tuning,
            colors: {
              line: line ?? theme.border,
              ink: ink ?? theme.text,
              muted: muted ?? theme.muted,
              accent: accent ?? theme.orange,
            },
            ...(input.look.style && { style: input.look.style }),
            ...(input.notes && { notes: input.notes }),
            firstMeasure: input.firstMeasure ?? 0,
            roomBelow: input.roomBelow ?? 0,
            roomAbove: input.roomAbove ?? 0,
            play: { start: 0, bpm: input.bpm },
          } satisfies TabProps;
          // Each measure asks for the share of the room left over, so one line of them reaches the right margin.
          const [only, ...more] = tabTimeline({ ...natural, at: [MARGIN, MARGIN] }).lines;
          const share =
            input.fill === true && only && more.length === 0
              ? (input.width - MARGIN - only.left) / Math.max(1, only.right - only.left)
              : 1;
          const props: TabProps =
            share > 1
              ? {
                  ...natural,
                  score: {
                    measures: parse(input.score).measures.map((measure) => ({
                      ...measure,
                      width: share,
                    })),
                  },
                }
              : natural;

          return {
            ...rowsOf(props, input.width),
            timeline: tabTimeline({ ...props, at: [MARGIN, MARGIN] }),
          };
        }),
      ),
    ),
  );
