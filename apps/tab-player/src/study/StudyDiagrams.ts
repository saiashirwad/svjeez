import type { Html } from "@effect/ui/html";
import { TabPlayerMessage } from "../app/state.ts";
import type { Played } from "./harmony.ts";
import { romanOf } from "./shapes.ts";
import type { Shape } from "./shapes.ts";

type H = Html.H<TabPlayerMessage>;

/** The drawing is as big as the neck's, so one gives way to the other without anything moving. */
const FULL = { width: 1100, height: 270, string: 40, fret: 30, radius: 12, top: 36, label: 22 };
/** The sidebar's stack: the margin a row keeps right of its neck, for the label and the shift, and the air under it. */
const STACK = { margin: 110, gap: 18 };

const fix = (value: number) => String(Math.round(value * 10) / 10);

/** The frets a shape's box covers, top to bottom. */
const rowsOf = (shape: Shape) =>
  Math.max(shape.position + 3, shape.frets.max) - Math.min(shape.position, shape.frets.min) + 1;

/** A label broken into lines of about this many characters, at spaces. */
const wrap = (text: string, width: number) =>
  text.split(" ").reduce<Array<string>>((lines, word) => {
    const last = lines.at(-1);

    if (last !== undefined && last.length + word.length < width) {
      lines[lines.length - 1] = `${last} ${word}`;
    } else {
      lines.push(word);
    }

    return lines;
  }, []);

/**
 * The measure's hand shapes as chord boxes: the strings the measure uses across, the frets of the position down, a dot
 * with its finger on each note, coloured by function, and a label under it. The study view sets them in a row, with the
 * distance the hand moves between two; the sidebar stacks them one a row, the position as "3fr", each a button onto the
 * measure's study view. The shape now is firm, the others dim; clicking a dot picks its note.
 */
export const StudyDiagrams = (
  h: H,
  options: {
    readonly played: ReadonlyArray<Played>;
    readonly shapes: ReadonlyArray<Shape>;
    readonly current: number;
    readonly tierOf: (beat: number, string: number) => "now" | "shape" | "rest";
    /** The beat playing across the piece. */
    readonly playing: number | null;
    readonly chord: string | undefined;
    /** How many strings the tuning has: the diagrams span them all but a top string nothing plays. */
    readonly strings: number;
    /** The sidebar's stack: one box a row, its first fret written out, a button onto this measure's study view. */
    readonly stacked?: { readonly measure: number } | undefined;
  },
) => {
  const { played, shapes, current, tierOf, playing, chord, strings, stacked } = options;
  const { string: STRING, fret: FRET, radius: RADIUS, top: TOP, label: LABEL } = FULL;
  const low = played.some(({ note }) => note.string === 1) ? 1 : 2;
  const high = strings;
  const width = (high - low) * STRING;
  const labels = shapes.map(({ label }) => wrap(label, 22));
  const rows = shapes.map(rowsOf);
  // A stacked row is its neck, its label's lines and the air under them, so the rows are one column.
  const heights = rows.map(
    (count, at) =>
      TOP + count * FRET + LABEL + Math.max(0, (labels[at]?.length ?? 1) - 1) * 16 + STACK.gap,
  );
  const tops = heights.map((_, at) =>
    heights.slice(0, at).reduce((sum, height) => sum + height, 0),
  );
  const cell = stacked
    ? width + STACK.margin
    : Math.min(260, (FULL.width - 48) / Math.max(1, shapes.length));
  const [totalWidth, totalHeight] = stacked
    ? [cell, heights.reduce((sum, height) => sum + height, 0)]
    : [FULL.width, FULL.height];
  const left = stacked ? 0 : (totalWidth - cell * shapes.length) / 2;

  return h.svg
    .attrs({
      preserveAspectRatio: "xMidYMid meet",
      viewBox: `0 0 ${totalWidth} ${totalHeight}`,
      role: stacked ? "group" : "img",
      "aria-label": "The measure's hand shapes, in order",
    })
    .children(
      shapes.map((shape, index) => {
        const centre = stacked ? cell / 2 : left + cell * (index + 0.5);
        // The study view's numeral sits left of the box; the stack's caption has it, so the box is centred there.
        const x0 = centre - width / 2 + (stacked ? 0 : 10);
        const start = Math.min(shape.position, shape.frets.min);
        const end = Math.max(shape.position + 3, shape.frets.max);
        const count = end - start + 1;
        // In the stack a row starts under the one before it; the study view's boxes all start at the top.
        const gridTop = stacked ? (tops[index] ?? 0) + TOP : TOP;
        const x = (string: number) => x0 + (high - string) * STRING;
        const y = (fret: number) => gridTop + (fret - start + 0.5) * FRET;
        const next = shapes[index + 1];
        const lines = labels[index] ?? [];
        const dots = new Map<
          string,
          { note: Played; finger: number; tier: "now" | "shape" | "rest" }
        >();

        for (const [order, at] of shape.notes.entries()) {
          const note = played[at];
          const finger = shape.fingers[order] ?? 0;

          if (note) {
            const key = `${note.note.string}/${note.note.fret}`;
            const tier = tierOf(note.index, note.note.string);
            const kept = dots.get(key);

            if (
              !kept ||
              ["now", "shape", "rest"].indexOf(tier) < ["now", "shape", "rest"].indexOf(kept.tier)
            ) {
              dots.set(key, { note, finger, tier });
            }
          }
        }

        return h.g
          .key(`d${index}`)
          .class("fd-shape", index === current && "current")
          .attr("role", stacked ? "button" : undefined)
          .attr("tabindex", stacked ? "0" : undefined)
          .attr(
            "aria-label",
            stacked ? `Shape at fret ${shape.position}, ${chord ?? shape.label}` : undefined,
          )
          .on("mouseenter", () =>
            stacked ? TabPlayerMessage.HoveredStudyShape({ shape: index }) : undefined,
          )
          .on("mouseleave", () =>
            stacked ? TabPlayerMessage.HoveredStudyShape({ shape: null }) : undefined,
          )
          .on("focus", () =>
            stacked ? TabPlayerMessage.HoveredStudyShape({ shape: index }) : undefined,
          )
          .on("blur", () =>
            stacked ? TabPlayerMessage.HoveredStudyShape({ shape: null }) : undefined,
          )
          .on("click", () =>
            stacked
              ? TabPlayerMessage.ClickedStudyMeasure({ measure: stacked.measure })
              : undefined,
          )
          .on(
            "keydown",
            ({ key }) =>
              stacked && (key === "Enter" || key === " ")
                ? TabPlayerMessage.ClickedStudyMeasure({ measure: stacked.measure })
                : undefined,
            { preventDefault: true },
          )
          .children(
            // The stack's caption carries the position, so its numeral would say it twice.
            !stacked &&
              h.svgText
                .class("fd-numeral")
                .attrs({
                  x: fix(x0 - 18),
                  y: fix(y(shape.position)),
                  "text-anchor": "end",
                  "dominant-baseline": "central",
                })
                .children(romanOf(shape.position)),
            stacked &&
              h.rect.class("fd-hit").attrs({
                x: "0",
                y: fix(tops[index] ?? 0),
                width: fix(totalWidth),
                height: fix(TOP + count * FRET + LABEL + Math.max(0, lines.length - 1) * 16 + 6),
                rx: String(RADIUS),
              }),
            Array.from({ length: count + 1 }, (_, at) =>
              h.line
                .class("fd-fret")
                .key(`f${at}`)
                .attrs({
                  x1: fix(x0 - 4),
                  x2: fix(x0 + width + 4),
                  y1: fix(gridTop + at * FRET),
                  y2: fix(gridTop + at * FRET),
                }),
            ),
            Array.from({ length: high - low + 1 }, (_, at) =>
              h.line
                .class("fd-string")
                .key(`s${at}`)
                .attrs({
                  x1: fix(x0 + at * STRING),
                  x2: fix(x0 + at * STRING),
                  y1: String(gridTop),
                  y2: fix(gridTop + count * FRET),
                }),
            ),
            [...dots.entries()].map(([key, { note, finger, tier }]) =>
              h.g
                .key(key)
                .class(
                  "fb-note",
                  tier,
                  note.role,
                  note.degree === "R" && "root",
                  note.chord?.name !== chord && "other",
                  playing === note.index && "playing",
                )
                // In the stack the box is the button; its dots pick a note for anyone who can point at one.
                .attr("role", stacked ? undefined : "button")
                .on(
                  "click",
                  TabPlayerMessage.ClickedStudyNote({ beat: note.index, string: note.note.string }),
                )
                .children(
                  typeof note.note.fret === "number" && note.note.fret > 0
                    ? [
                        h.circle.class("fb-dot").attrs({
                          cx: fix(x(note.note.string)),
                          cy: fix(y(note.note.fret)),
                          r: String(RADIUS),
                        }),
                        h.svgText
                          .attrs({
                            x: fix(x(note.note.string)),
                            y: fix(y(note.note.fret)),
                            "text-anchor": "middle",
                            "dominant-baseline": "central",
                          })
                          .children(String(finger)),
                      ]
                    : h.circle.class("fb-dot", "open").attrs({
                        cx: fix(x(note.note.string)),
                        cy: fix(gridTop - 12),
                        r: "6",
                      }),
                ),
            ),
            lines.map((text, row) =>
              h.svgText
                .class("fd-label")
                .key(`l${row}`)
                .attrs({
                  x: fix(centre),
                  y: fix(gridTop + count * FRET + LABEL + row * 16),
                  "text-anchor": "middle",
                })
                .children(
                  row === 0
                    ? `${stacked ? `${shape.position}fr` : romanOf(shape.position)} · ${text}`
                    : text,
                ),
            ),
            next &&
              h.g.class("fd-shift").children(
                h.svgText
                  .attrs({
                    x: fix(stacked ? x0 + width + 12 : centre + cell / 2),
                    y: fix(stacked ? gridTop + FRET : TOP + (count * FRET) / 2 - 6),
                    "text-anchor": stacked ? "start" : "middle",
                  })
                  .children(`→ ${next.shift > 0 ? "+" : "−"}${Math.abs(next.shift)}`),
                !stacked &&
                  next.guide !== undefined &&
                  h.svgText
                    .attrs({
                      x: fix(centre + cell / 2),
                      y: fix(TOP + (count * FRET) / 2 + 12),
                      "text-anchor": "middle",
                    })
                    .children(`guide –${next.guide}`),
              ),
          );
      }),
    );
};
