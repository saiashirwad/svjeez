import { code, codeTokens, go, python, rust, ts } from "@svjeez/code";
import { palette } from "@svjeez/code/palettes";
import { ease, group, morph, rect, scene, shape, span, text, track } from "svjeez";
import type { Vec } from "svjeez";
import { mono, theme } from "../theme";

const SOURCES = [
  {
    label: "TS",
    lang: ts,
    source: `function fib(n: number): number {
  if (n < 2) return n;
  return fib(n - 1) + fib(n - 2);
}`,
  },
  {
    label: "Python",
    lang: python,
    source: `def fib(n: int) -> int:
    if n < 2:
        return n
    return fib(n - 1) + fib(n - 2)`,
  },
  {
    label: "Rust",
    lang: rust,
    source: `fn fib(n: u32) -> u32 {
    if n < 2 {
        return n;
    }
    fib(n - 1) + fib(n - 2)
}`,
  },
  {
    label: "Go",
    lang: go,
    source: `func fib(n int) int {
    if n < 2 {
        return n
    }
    return fib(n - 1) + fib(n - 2)
}`,
  },
] as const;

const W = 960;
const H = 540;
const MARGIN = 48;
const CHIP = { w: 108, gap: 10, h: 36 };
const chipX = (i: number) => MARGIN + i * (CHIP.w + CHIP.gap);
const chipY = MARGIN;
const HOLD = 2.6;
const OVER = 0.9;
const at = SOURCES.map((_, i) => HOLD + i * (HOLD + OVER));
const duration = SOURCES.length * (HOLD + OVER) + HOLD;

const paletteCode = palette("fibonacci-code", {
  light: {
    plain: "#1D1D1F",
    comment: "#8E8E93",
    punctuation: "#6E6E73",
    keyword: "#9B51E0",
    string: "#2FA84F",
    number: "#C45100",
    constant: "#C45100",
    variable: "#E5453B",
    function: "#0A6CFF",
    type: "#B06D00",
    attribute: "#B06D00",
    tag: "#9B51E0",
    inserted: "#2FA84F",
    deleted: "#E5453B",
  },
  dark: {
    plain: "#E5E5EA",
    comment: "#7C7C82",
    punctuation: "#A1A1A6",
    keyword: "#C58AFF",
    string: "#32D74B",
    number: "#FF9F0A",
    constant: "#FF9F0A",
    variable: "#FF6961",
    function: "#5EA0FF",
    type: "#FFD60A",
    attribute: "#FFD60A",
    tag: "#C58AFF",
    inserted: "#32D74B",
    deleted: "#FF6961",
  },
});

const split = codeTokens.across(...SOURCES.map(({ source }) => source));
const versions = [...SOURCES, SOURCES[0]].map(({ lang, source }) =>
  code({
    key: "listing",
    lang,
    font: mono,
    size: 40,
    lineHeight: 1.5,
    palette: paletteCode,
    at: [MARGIN, chipY + CHIP.h + 40],
    anchor: "top-left",
    by: split,
    source,
  }),
);

// Slide back to TypeScript as the code returns to its first version.
const slide = at.reduce(
  (path, start, i) =>
    path.to([chipX((i + 1) % SOURCES.length) - chipX(0), 0], span(start, OVER), {
      curve: ease.inOut,
    }),
  track<Vec>([0, 0]),
);

export default scene(
  {
    size: [W, H],
    duration,
    title: "Fibonacci in four languages",
    desc: "A Fibonacci function morphs between TypeScript, Python, Rust and Go, highlighted by role from the scene's theme.",
    theme,
    still: duration - 0.01,
  },
  (canvas) =>
    group([
      shape({ geometry: canvas.rect, fill: theme.surface }),
      shape({
        geometry: rect(CHIP.w, CHIP.h, { radius: 8 }),
        at: slide.map(([x]) => [chipX(0) + x, chipY]),
        fill: theme.blue,
        fillOpacity: 0.2,
        stroke: { paint: theme.blue, width: 1.5 },
      }),
      SOURCES.map(({ label }, i) =>
        text(
          {
            key: `language-${i}`,
            font: mono,
            size: 18,
            fill: theme.text,
            at: [chipX(i) + CHIP.w / 2, chipY + CHIP.h / 2 + 6],
            anchor: "baseline",
          },
          label,
        ),
      ),
      morph.between(
        versions,
        at.map((start) => span(start, OVER)),
        { curve: ease.inOut, enter: { opacity: 0 }, exit: { opacity: 0 } },
      ),
    ]),
);
