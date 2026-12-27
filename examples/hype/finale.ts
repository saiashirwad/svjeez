import { icon } from "@svjeez/icons";
import {
  chartBar,
  code,
  icons,
  mathFunction,
  rocket,
  sitemap,
  typography,
  video,
  world,
  bolt,
} from "@svjeez/icons/tabler";
import { ease, group, rect, run, shape, span, text, track } from "svjeez";
import type { SceneElement, Paint } from "svjeez";
import { mono } from "../theme";
import { google } from "@svjeez/fonts";
import { blip, BLIP, jumps, GROUND, pivot } from "../blip";
import { C, rise, W } from "./kit";

export const factsDuration = 3.4;
export const finaleDuration = 6.973529411764706;
const display = await google("Inter Tight", { weight: 800 });
const FACTS = [
  { lead: "0 bytes", rest: " of runtime JS." },
  { lead: "1 file.", rest: " Self-contained." },
  { lead: "CSS + SMIL.", rest: " That's it." },
] as const;
const packages = [
  ["charts", chartBar],
  ["code", code],
  ["fonts", typography],
  ["geo", world],
  ["icons", icons],
  ["math", mathFunction],
  ["mermaid", sitemap],
  ["video", video],
  ["vite", bolt],
  ["astro", rocket],
] as const;
const CHIP = { h: 34, gap: 10, icon: 16, pad: 14, fontSize: 14 };
const chipWidth = (name: string) =>
  CHIP.pad * 2 + CHIP.icon + 8 + mono.measure(name, CHIP.fontSize);
const rowWidth =
  packages.reduce((sum, [name]) => sum + chipWidth(name), 0) + CHIP.gap * (packages.length - 1);
const install = span(1.8, 0.8235294117647058);
const chipsAt = install.end + 0.25;
const sizeAt = chipsAt + packages.length * 0.06 + 0.5;
export const factsShot = group(
  FACTS.map(({ lead, rest }, i) =>
    text(
      {
        key: lead,
        font: display,
        weight: 800,
        size: 66,
        at: [W / 2, 272 + i * 110],
        anchor: "baseline",
        fill: C.text,
        motion: rise(0.2 + i * 0.7, 0.45, 24),
      },
      [run({ fill: C.accent }, lead), rest],
    ),
  ),
);

const logo = group([
  text(
    {
      font: display,
      weight: 800,
      size: 170,
      at: [640, 266],
      anchor: "baseline",
      fill: C.text,
      fillOpacity: track(0).to(1, span(0.8, 0.5)),
      stroke: { paint: C.text, width: 2 },
      draw: track(0).to(1, span(0.1, 0.85), { curve: ease.inOut }),
    },
    "svjeez",
  ),
  shape({
    geometry: rect(display.measure("svjeez", 170), 3),
    at: [640, 328],
    anchor: "center",
    fill: C.accent,
    scale: track<[number, number]>([0, 1]).to([1, 1], span(1.05, 0.65)),
    origin: "left",
  }),
  text(
    {
      font: display,
      weight: 800,
      size: 26,
      at: [640, 386],
      anchor: "baseline",
      fill: C.soft,
      motion: rise(1.3),
    },
    "Give your agent a motion designer.",
  ),
]);
const installPrompt = group({ opacity: track(0).to(1, install) }, [
  shape({
    geometry: rect(426, 56, { radius: 28 }),
    at: [427, 436],
    fill: C.surface,
    stroke: { paint: C.hairline, width: 1 },
  }),
  text(
    { font: mono, size: 20, at: [640, 472], anchor: "baseline", fill: C.text },
    "❯ npx svjeez skill --install",
  ),
  shape({
    geometry: rect(10, 24),
    at: [816, 452],
    fill: C.accent,
    opacity: track(1).set(0, span(0.5)).loop(1),
  }),
]);
const chips = group(
  packages.map(([name, glyph], i) => {
    const x =
      (W - rowWidth) / 2 +
      packages.slice(0, i).reduce((sum, [prev]) => sum + chipWidth(prev) + CHIP.gap, 0);
    const at = chipsAt + i * 0.06;
    return group(
      {
        at: [x, 530],
        motion: [
          { opacity: track(0).to(1, span(at, 0.4), { curve: ease.out }) },
          {
            offset: track<[number, number]>([0, 10]).to([0, 0], span(at, 0.4), { curve: ease.out }),
          },
        ],
      },
      [
        shape({
          geometry: rect(chipWidth(name), CHIP.h, { radius: 17 }),
          fill: C.surface,
        }),
        icon({
          icon: glyph,
          at: [CHIP.pad, (CHIP.h - CHIP.icon) / 2],
          size: CHIP.icon,
          color: C.soft,
        }),
        text(
          {
            font: mono,
            size: CHIP.fontSize,
            at: [CHIP.pad + CHIP.icon + 8, 10],
            anchor: "top-left",
            fill: C.text,
          },
          name,
        ),
      ],
    );
  }),
);
const statement = text(
  {
    font: mono,
    size: 14,
    at: [640, 622],
    anchor: "baseline-center",
    fill: C.soft,
    opacity: track(0).to(1, span(sizeAt, 0.6), { curve: ease.out }),
  },
  "This entire film is one animated SVG.",
);
const [fall, bounce, land] = span(1.2, 0.45).chain(0.15, 0.15);
const mascot = pivot(
  {
    at: [840, 170],
    around: GROUND,
    motion: [
      {
        scale: 0.5,
        offset: track<[number, number]>([0, -260])
          .to([0, 0], fall, { curve: ease.in })
          .to([0, -14], bounce, { curve: ease.out })
          .to([0, 0], land, { curve: ease.in }),
      },
    ],
  },
  blip({
    blinks: [2.2, sizeAt + 0.8],
    body: [
      {
        offset: jumps([
          { land: 3.123529411764706, height: 60 },
          { land: 4.223529411764706, height: 36 },
        ]).body,
      },
    ],
    glow: track<Paint>(BLIP.yellow)
      .to("#FFF3B0", span(2.773529411764706, 0.1))
      .to(BLIP.yellow, span(2.873529411764706, 0.4)),
  }),
);

export const finaleShot: SceneElement = group([logo, installPrompt, chips, statement, mascot]);
