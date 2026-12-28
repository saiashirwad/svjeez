import type { Html } from "@effect/ui/html";

type Shape =
  | { readonly path: string }
  | {
      readonly rect: {
        readonly x: number;
        readonly y: number;
        readonly width: number;
        readonly height: number;
        readonly rx: number;
      };
    }
  | { readonly circle: { readonly cx: number; readonly cy: number; readonly r: number } };

interface Glyph {
  readonly fill?: boolean;
  readonly shapes: ReadonlyArray<Shape>;
}

const line = (path: string): Glyph => ({ shapes: [{ path }] });

/** Small line icons on a 16px grid: 1.5px stroke, round caps and joins. */
const GLYPHS = {
  play: { fill: true, shapes: [{ path: "M5.5 3.5v9l7-4.5z" }] },
  pause: {
    fill: true,
    shapes: [
      { rect: { x: 4.5, y: 3.5, width: 2.5, height: 9, rx: 0.75 } },
      { rect: { x: 9, y: 3.5, width: 2.5, height: 9, rx: 0.75 } },
    ],
  },
  skipBack: line("M4 3.5v9M12 3.5L6.5 8l5.5 4.5z"),
  prev: line("M9.5 3.5L5 8l4.5 4.5"),
  next: line("M6.5 3.5L11 8l-4.5 4.5"),
  repeat: line("M3 7.5v-1a2 2 0 0 1 2-2h8M11 2.5l2 2-2 2M13 8.5v1a2 2 0 0 1-2 2H3M5 9.5l-2 2 2 2"),
  sliders: {
    shapes: [
      { path: "M2.5 5h5M12 5h1.5M2.5 11H4M8.5 11h5" },
      { circle: { cx: 9.75, cy: 5, r: 1.75 } },
      { circle: { cx: 6.25, cy: 11, r: 1.75 } },
    ],
  },
  doc: line("M4.5 2.5h5l3 3v8h-8zM9.5 2.5v3h3M6.5 8.5h3M6.5 11h3"),
  chevronDown: line("M4 6l4 4 4-4"),
  x: line("M4.5 4.5l7 7M11.5 4.5l-7 7"),
  copy: {
    shapes: [
      { rect: { x: 5.5, y: 5.5, width: 8, height: 8, rx: 1.5 } },
      {
        path: "M10.5 5.5V4a1.5 1.5 0 0 0-1.5-1.5H4A1.5 1.5 0 0 0 2.5 4v5A1.5 1.5 0 0 0 4 10.5h1.5",
      },
    ],
  },
  check: line("M3.5 8.5l3 3 6-7"),
  wand: line("M3 13l6.5-6.5M8 5.5l2.5 2.5M12 2.5v2M11 3.5h2M13.5 8v1.5M12.75 8.75h1.5"),
  sparkle: line(
    "M7.5 2.5c.4 2.6 1.4 3.6 4 4-2.6.4-3.6 1.4-4 4-.4-2.6-1.4-3.6-4-4 2.6-.4 3.6-1.4 4-4zM12.5 10.5v3M11 12h3",
  ),
  speaker: line("M3 6.5h2.5L9 3.75v8.5L5.5 9.5H3zM11.25 6a3 3 0 0 1 0 4"),
  speakerOff: line("M3 6.5h2.5L9 3.75v8.5L5.5 9.5H3zM11 6.5l3 3M14 6.5l-3 3"),
  fretboard: line("M2 4.5h12v7H2zM6 4.5v7M10 4.5v7M8 8h.01"),
  expand: line("M9.5 2.5h4v4M6.5 13.5h-4v-4M13.5 2.5L9 7M2.5 13.5L7 9"),
  harmony: line("M3.5 11.5v-3M6.5 13V3M9.5 11V5M12.5 9.5v-3"),
  practice: line("M5.5 13.5h5L9.5 3h-3zM8 10.5l2-4.5M5 13.5h6"),
  library: line("M3 3.5h10v9H3zM6.5 3.5v9M8.5 6h2.5M8.5 8.5h2.5"),
  plus: line("M8 3.5v9M3.5 8h9"),
  pencil: line("M10.5 3.5l2 2L6 12l-2.5.5.5-2.5zM9.5 4.5l2 2"),
  trash: line("M3.5 4.5h9M6.5 4.5v-1.5h3v1.5M5 4.5l.5 8h5l.5-8"),
  more: line("M4 8h.01M8 8h.01M12 8h.01"),
  share: line("M8 10V2.5M5 5l3-2.5L11 5M4 8.5v4h8v-4"),
  history: line("M3 8a5 5 0 1 0 1.6-3.7M3 2.8v2.7h2.7M8 5.5V8l2 1.5"),
  download: line("M8 2.5v7M5 7l3 3 3-3M3.5 12.5h9"),
  undo: line("M4 6.5h5.5a3 3 0 0 1 0 6H6M6.5 3.5l-3 3 3 3"),
  listenChord: line("M8 3.5h.01M8 8h.01M8 12.5h.01M4.5 8h.01M11.5 8h.01"),
  listenScale: line("M2.5 12.5h3v-3h3v-3h3v-3h2"),
  listenGuide: line("M2.5 5.5h10M10 3l2.5 2.5L10 8M2.5 11h10M10 8.5l2.5 2.5-2.5 2.5"),
  redo: line("M12 6.5H6.5a3 3 0 0 0 0 6H10M9.5 3.5l3 3-3 3"),
} satisfies Record<string, Glyph>;

export type IconName = keyof typeof GLYPHS;

const shapeOf = <M>(h: Html.H<M>, shape: Shape) => {
  if ("path" in shape) {
    return h.path.attr("d", shape.path);
  }
  if ("rect" in shape) {
    const { x, y, width, height, rx } = shape.rect;

    return h.rect.attrs({
      x: String(x),
      y: String(y),
      width: String(width),
      height: String(height),
      rx: String(rx),
    });
  }
  const { cx, cy, r } = shape.circle;

  return h.circle.attrs({ cx: String(cx), cy: String(cy), r: String(r) });
};

export const Icon = <M>(h: Html.H<M>, name: IconName) => {
  const glyph: Glyph = GLYPHS[name];

  return h.svg
    .class("icon")
    .attrs({
      viewBox: "0 0 16 16",
      width: "16",
      height: "16",
      "aria-hidden": "true",
      fill: glyph.fill === true ? "currentColor" : "none",
      stroke: "currentColor",
      "stroke-width": "1.5",
      "stroke-linecap": "round",
      "stroke-linejoin": "round",
    })
    .children(glyph.shapes.map((shape) => shapeOf(h, shape)));
};
