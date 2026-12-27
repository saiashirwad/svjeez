import { ease, group, span, text, track } from "svjeez";
import type { Layer, Vec } from "svjeez";
import { mono, theme } from "../theme";

export const W = 1280;
export const H = 720;
export const C = {
  page: theme.background,
  surface: theme.surface,
  hairline: theme.raised,
  muted: theme.border,
  soft: theme.muted,
  text: theme.text,
  accent: theme.orange,
  green: theme.green,
  blue: theme.blue,
};

export const rise = (at: number, over = 0.45, y = 16): Array<Layer> => [
  { opacity: track(0).to(1, span(at, over), { curve: ease.out }) },
  { offset: track<Vec>([0, y]).to([0, 0], span(at, over), { curve: ease.out }) },
];

export const caption = (call: string, detail: string, tag: string) =>
  group({ motion: rise(0.1, 0.4, 10) }, [
    text({ font: mono, size: 28, at: [64, H - 88], anchor: "baseline-left", fill: C.text }, call),
    text({ font: mono, size: 16, at: [64, H - 56], anchor: "baseline-left", fill: C.soft }, detail),
    text(
      { font: mono, size: 16, at: [W - 64, H - 56], anchor: "baseline-right", fill: C.soft },
      tag,
    ),
  ]);
