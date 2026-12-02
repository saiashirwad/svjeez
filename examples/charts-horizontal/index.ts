import { bars, chart } from "@svjeez/charts";
import { enter, exit, group, rect, scene, shape, span, text, track } from "svjeez";
import { geist } from "../fonts/faces";
import { mono, theme } from "../theme";

const teams = [
  ["Platform", 38, 52],
  ["Payments", 31, 44],
  ["Growth", 27, 29],
  ["Developer experience", 22, 41],
  ["Data", 18, 26],
] as const;

const look = { font: mono, textSize: 12, axis: theme.border, label: theme.muted, grid: {} };

const legend = (x: number, color: typeof theme.orange, name: string) =>
  group({ at: [x, 110] }, [
    shape({ geometry: rect(10, 10, { radius: 3 }), fill: color }),
    text({ size: 12, at: [16, 5], anchor: "left", fill: theme.muted }, name),
  ]);

export default scene(
  {
    fonts: { sans: geist },
    size: [960, 540],
    duration: 7,
    title: "Reviews per team",
    desc: "Horizontal bars compare pull requests reviewed per team in the first and second half of the year. Every team reviewed more in the second half. Sample data.",
    theme,
    still: 4.5,
  },
  (canvas) =>
    group([
      shape({ geometry: canvas.rect, fill: theme.background }),
      group({ motion: exit(span(6.3, 0.7)) }, [
        text(
          { weight: 600, size: 28, at: [48, 44], anchor: "top-left", fill: theme.text },
          "Every team reviewed more in the second half",
        ),
        text(
          { size: 15, at: [48, 84], anchor: "top-left", fill: theme.muted },
          "Pull requests reviewed, per team",
        ),
        group({ motion: enter(span(0.3, 0.5)) }, [
          legend(48, theme.orange, "first half"),
          legend(150, theme.blue, "second half"),
        ]),
        chart({
          ...look,
          at: [210, 150],
          size: [660, 320],
          orientation: "horizontal",
          x: { kind: "band", domain: teams.map(([team]) => team) },
          y: { domain: [0, 60], ticks: 6 },
          axesIn: span(0.3, 0.6),
          series: [
            bars(
              teams.map(([team, first]) => [team, first] as const),
              {
                name: "first",
                color: theme.orange,
                draw: track(0).to(1, span(0.6, 1.8)),
                values: true,
              },
            ),
            bars(
              teams.map(([team, , second]) => [team, second] as const),
              {
                name: "second",
                color: theme.blue,
                draw: track(0).to(1, span(0.9, 1.8)),
                values: true,
              },
            ),
          ],
        }),
      ]),
    ]),
);
