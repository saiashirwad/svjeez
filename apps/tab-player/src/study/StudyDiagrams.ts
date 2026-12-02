import type { Html } from "@effect/ui/html";
import { TabPlayerMessage } from "../app/state.ts";
import type { Played } from "./harmony.ts";
import { romanOf } from "./shapes.ts";
import type { Shape } from "./shapes.ts";

type H = Html.H<TabPlayerMessage>;

/** The drawing is as big as the neck's, so one gives way to the other without anything moving. */
const FULL = { width: 1100, height: 270, string: 40, fret: 30, radius: 12, top: 36, label: 22 };
/** The sidebar's strip: a diagram is 96px wide, drawn at its own size, and the strip scrolls when there are more than fit. */
const COMPACT = { cell: 104, string: 14, fret: 17, radius: 7, top: 30, label: 16 };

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
 * The measure as a row of small chord-box diagrams, one for each hand shape in order: the strings the measure uses
 * across, the frets of the position down, a dot with its finger on each note, coloured by function, the position's
 * numeral at its first fret and a label under it. Between two, how far the hand moves. The shape now is firm, the others
 * dim; clicking a dot picks its note.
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
    /** The sidebar's strip: smaller diagrams, lit by hovering and pinned by a click. */
    readonly compact?: boolean;
  },
) => {
  const { played, shapes, current, tierOf, playing, chord, strings, compact } = options;
  const dim = compact ? { ...FULL, ...COMPACT } : FULL;
  const { string: STRING, fret: FRET, radius: RADIUS, top: TOP } = dim;
  const low = played.some(({ note }) => note.string === 1) ? 1 : 2;
  const high = strings;
  const width = (high - low) * STRING;
  const cell = compact
    ? COMPACT.cell
    : Math.min(260, (dim.width - 48) / Math.max(1, shapes.length));
  const [totalWidth, totalHeight] = compact
    ? [cell * shapes.length, TOP + Math.max(...shapes.map(rowsOf)) * FRET + COMPACT.label + 8]
    : [dim.width, dim.height];
  const left = (totalWidth - cell * shapes.length) / 2;

  return h.svg
    .attrs({
      preserveAspectRatio: "xMidYMid meet",
      viewBox: `0 0 ${totalWidth} ${totalHeight}`,
      ...(compact && { width: String(totalWidth), height: String(totalHeight) }),
      role: "img",
      "aria-label": "The measure's hand shapes, in order",
    })
    .children(
      shapes.map((shape, index) => {
        const centre = left + cell * (index + 0.5);
        const x0 = centre - width / 2 + 10;
        const start = Math.min(shape.position, shape.frets.min);
        const end = Math.max(shape.position + 3, shape.frets.max);
        const rows = end - start + 1;
        const x = (string: number) => x0 + (high - string) * STRING;
        const y = (fret: number) => TOP + (fret - start + 0.5) * FRET;
        const next = shapes[index + 1];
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
        const lines = compact ? wrap(shape.label, 14).slice(0, 1) : wrap(shape.label, 22);

        return h.g
          .key(`d${index}`)
          .class("fd-shape", index === current && "current")
          .attr("role", compact ? "button" : undefined)
          .on("mouseenter", () =>
            compact ? TabPlayerMessage.HoveredStudyShape({ shape: index }) : undefined,
          )
          .on("mouseleave", () =>
            compact ? TabPlayerMessage.HoveredStudyShape({ shape: null }) : undefined,
          )
          .children(
            h.svgText
              .class("fd-numeral")
              .attrs({
                x: fix(x0 - 18),
                y: fix(y(shape.position)),
                "text-anchor": "end",
                "dominant-baseline": "central",
              })
              .children(romanOf(shape.position)),
            Array.from({ length: rows + 1 }, (_, at) =>
              h.line
                .class("fd-fret")
                .key(`f${at}`)
                .attrs({
                  x1: fix(x0 - 4),
                  x2: fix(x0 + width + 4),
                  y1: fix(TOP + at * FRET),
                  y2: fix(TOP + at * FRET),
                }),
            ),
            Array.from({ length: high - low + 1 }, (_, at) =>
              h.line
                .class("fd-string")
                .key(`s${at}`)
                .attrs({
                  x1: fix(x0 + at * STRING),
                  x2: fix(x0 + at * STRING),
                  y1: String(TOP),
                  y2: fix(TOP + rows * FRET),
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
                .attr("role", "button")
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
                        cy: fix(TOP - 12),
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
                  y: fix(TOP + rows * FRET + dim.label + row * 16),
                  "text-anchor": "middle",
                })
                .children(row === 0 ? `${romanOf(shape.position)} · ${text}` : text),
            ),
            next &&
              h.g.class("fd-shift").children(
                h.svgText
                  .attrs({
                    x: fix(centre + cell / 2),
                    y: fix(compact ? TOP - 10 : TOP + (rows * FRET) / 2 - 6),
                    "text-anchor": "middle",
                  })
                  .children(`→ ${next.shift > 0 ? "+" : "−"}${Math.abs(next.shift)}`),
                !compact &&
                  next.guide !== undefined &&
                  h.svgText
                    .attrs({
                      x: fix(centre + cell / 2),
                      y: fix(TOP + (rows * FRET) / 2 + 12),
                      "text-anchor": "middle",
                    })
                    .children(`guide –${next.guide}`),
              ),
          );
      }),
    );
};
