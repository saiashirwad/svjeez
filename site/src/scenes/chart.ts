import { bars, chart, curve, line } from "@svjeez/charts";
import { circle, ease, enter, exit, group, scene, shape, span, text, track } from "svjeez";
import { mono, theme } from "../../../examples/theme";
import { chrome } from "./kit";

const W = 504;
const H = 340;
const D = 8;

const merged = { Jan: 31, Feb: 38, Mar: 44, Apr: 55, May: 64, Jun: 72 };
const opened = Object.entries({ Jan: 42, Feb: 48, Mar: 51, Apr: 57, May: 63, Jun: 70 });

const rise = span(0.6, 1.1);
const settle = ease.bezier(0.2, 1, 0.1, 1);
const draw = track(0).to(1, rise, { curve: settle });

/**
 * Starts a bar every 0.12 s, at the share of the draw done by then. What is left of an ease-out is an ease-out too, so
 * every bar lands softly, not only the first.
 */
const stagger = (bar: number) => ease.at(settle, (bar * 0.12) / rise.duration);

const sweep = span(1.9, 1.4);

export default scene(
  {
    size: [W, H],
    duration: D,
    title: "Chart",
    desc: "Six bars grow up from the baseline one month at a time, then an orange line draws across the chart and its dots pop in as the stroke reaches them.",
    theme,
    still: D - 1,
  },
  () =>
    group([
      chrome([W, H], "chart.ts"),
      group({ motion: exit(span(D - 0.5, 0.5)) }, [
        chart({
          at: [64, 68],
          size: [392, 188],
          font: mono,
          textSize: 10,
          axis: theme.border,
          label: theme.border,
          grid: {},
          x: { kind: "band", domain: Object.keys(merged) },
          y: { domain: [0, 80], ticks: 4 },
          axesIn: span(0.2, 0.5),
          series: [
            bars(merged, { color: theme.blue, draw, stagger }),
            line(opened, {
              color: theme.orange,
              curve: curve.monotone,
              draw: track(0).to(1, sweep, { curve: ease.linear }),
            }),
          ],
          // line() has dots of its own, but they have no ring and don't overshoot.
          children: (plot) =>
            opened.map(([month, count], i) =>
              shape({
                geometry: circle(3),
                at: [plot.x(month), plot.y(count)],
                fill: theme.orange,
                stroke: { paint: theme.background, width: 2 },
                scale: track(0).to(1, sweep.at((i / 5) * sweep.duration, 0.3), {
                  curve: ease.pop,
                }),
              }),
            ),
        }),
        text(
          {
            font: mono,
            size: 11,
            at: [W / 2, H - 26],
            anchor: "baseline",
            fill: theme.border,
            motion: enter(span(1.6, 0.6), { from: { offset: [0, 6] } }),
          },
          "bars(merged, { color: theme.blue, draw, stagger })",
        ),
      ]),
    ]),
);
