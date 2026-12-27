import { bars, chart } from "@svjeez/charts";
import { google } from "@svjeez/fonts";
import {
  count,
  ease,
  enter,
  exit,
  group,
  numeral,
  rect,
  scene,
  shape,
  span,
  text,
  track,
} from "svjeez";
import { defaults, param } from "svjeez/params";
import type { Values } from "svjeez/params";
import { geist } from "../fonts/faces";
import { theme } from "../theme";

const mono = await google.family("JetBrains Mono", [{ weight: 400 }, { weight: 500 }], {
  fallback: ["ui-monospace", "Menlo", "monospace"],
  ligatures: false,
});

export const params = {
  title: param.text("Weekly signups doubled since March", { maxLength: 44 }),
  subtitle: param.text("Product metrics, last 8 weeks", { maxLength: 60 }),
  kpis: param.list(
    {
      label: param.text("Signups", { maxLength: 18 }),
      value: param.number(0, { min: 0, max: 999_999, step: 0.1 }),
      unit: param.text("", { maxLength: 3 }),
    },
    [
      { label: "Signups", value: 4812, unit: "" },
      { label: "Activation", value: 63.5, unit: "%" },
      { label: "Paid seats", value: 1204, unit: "" },
      { label: "Churn", value: 1.8, unit: "%" },
    ],
    { min: 1, max: 4 },
  ),
  weeks: param.list(
    { label: param.text("W1", { maxLength: 4 }), value: param.number(0, { min: 0, max: 999_999 }) },
    [
      { label: "W1", value: 2310 },
      { label: "W2", value: 2480 },
      { label: "W3", value: 2920 },
      { label: "W4", value: 3150 },
      { label: "W5", value: 3600 },
      { label: "W6", value: 3980 },
      { label: "W7", value: 4420 },
      { label: "W8", value: 4812 },
    ],
    { min: 2, max: 12 },
  ),
};

const grow = span(0.9, 1.6);
const settle = ease.bezier(0.2, 1, 0.15, 1);

const rise = (start: number) => enter(span(start, 0.5), { from: { offset: [0, 8] } });

export default ({ title, subtitle, kpis, weeks }: Values<typeof params> = defaults(params)) => {
  const tile = (960 - 2 * 48 - 16 * (kpis.length - 1)) / kpis.length;

  const figures = kpis.map(({ label, value, unit }) => ({
    label,
    value,
    format: numeral({ decimals: Number.isInteger(value) ? 0 : 1, suffix: unit }),
  }));

  return scene(
    {
      fonts: { sans: geist, mono },
      size: [960, 540],
      duration: 9,
      title,
      desc: `${subtitle}. ${figures.map(({ label, value, format }) => `${label} ${format(value)}`).join(", ")}. Bars for ${weeks.map(({ label, value }) => `${label} ${value}`).join(", ")} grow in.`,
      theme,
      still: 5,
    },
    (canvas) =>
      group([
        shape({ geometry: canvas.rect, fill: theme.background }),
        group({ motion: exit(span(7.6, 1), { curve: ease.inOut }) }, [
          group({ motion: rise(0.2) }, [
            text({ weight: 600, size: 30, at: [48, 76], fill: theme.text }, title),
            text({ size: 20, at: [48, 108], fill: theme.muted }, subtitle),
          ]),
          figures.map(({ label, value, format }, i) =>
            group({ at: [48 + i * (tile + 16), 132], motion: rise(0.5 + i * 0.12) }, [
              shape({
                geometry: rect(tile, 104, { radius: 8 }),
                fill: theme.surface,
                stroke: { paint: theme.raised, width: 1 },
              }),
              text({ size: 16, at: [20, 32], fill: theme.muted }, label),
              text(
                { font: "mono", weight: 500, size: 34, at: [20, 80], fill: theme.text },
                count(track(0).to(value, grow), { format, rate: 12 }),
              ),
            ]),
          ),
          chart({
            at: [104, 272],
            size: [792, 184],
            font: mono,
            textSize: 16,
            axis: theme.border,
            label: theme.border,
            grid: {},
            x: { kind: "band", domain: weeks.map(({ label }) => label) },
            y: { ticks: 4 },
            axesIn: span(0.8, 0.5),
            series: [
              bars(
                weeks.map(({ label, value }) => [label, value] as const),
                {
                  color: theme.blue,
                  draw: track(0).to(1, grow, { curve: settle }),
                  // Starts a bar every 0.08 s, at the share of the draw done by then. What is left of an ease-out is an
                  // ease-out too, so every bar lands softly, not only the first.
                  stagger: (bar) => ease.at(settle, (bar * 0.08) / grow.duration),
                },
              ),
            ],
          }),
        ]),
      ]),
  );
};
