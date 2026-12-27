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
import { geist } from "../fonts/faces";
import { mono, theme } from "../theme";

export const params = {
  title: param.text("Most merged pull requests", { maxLength: 44 }),
  subtitle: param.text("October, by author", { maxLength: 60 }),
  rows: param.list(
    { name: param.text("", { maxLength: 22 }), score: param.count(0, { max: 99_999 }) },
    [
      { name: "ada", score: 48 },
      { name: "grace", score: 61 },
      { name: "linus", score: 37 },
      { name: "margaret", score: 55 },
      { name: "ken", score: 29 },
      { name: "barbara", score: 22 },
    ],
    { min: 1, max: 8 },
  ),
};

const LEFT = 48;
const NAME = 104;
const BAR = 348;
const RIGHT = 912;
const TOP = 140;
const BOTTOM = 492;
/** Leaves room beside the leader's bar for a five-digit figure. */
const LONGEST = 468;

const rise = (start: number) => enter(span(start, 0.5), { from: { offset: [0, 8] } });

export default ({ title, subtitle, rows } = defaults(params)) => {
  const ranked = rows.toSorted((a, b) => b.score - a.score);
  const best = Math.max(1, ...rows.map(({ score }) => score));
  const height = Math.min(56, (BOTTOM - TOP) / rows.length);

  return scene(
    {
      fonts: { sans: geist, mono },
      size: [960, 540],
      duration: 9,
      title,
      desc: `${subtitle}. ${ranked.map(({ name, score }, i) => `${i + 1}. ${name}, ${score}`).join("; ")}. Rows rise in from first to last and their bars grow to their scores.`,
      theme,
      still: 5,
    },
    (canvas) => [
      shape({ geometry: canvas.rect, fill: theme.background }),
      group({ motion: exit(span(7.6, 1), { curve: ease.inOut }) }, [
        group({ motion: rise(0.2) }, [
          text({ weight: 600, size: 30, at: [LEFT, 76], fill: theme.text }, title),
          text({ size: 20, at: [LEFT, 108], fill: theme.muted }, subtitle),
        ]),
        ranked.map(({ name, score }, i) => {
          const start = 0.6 + i * 0.12;
          const counted = track(0).to(score, span(start, 1.3));
          const y = TOP + i * height;
          const middle = y + height / 2;

          return group({ motion: rise(start) }, [
            i > 0 &&
              shape({
                geometry: rect(RIGHT - LEFT, 1),
                at: [LEFT, y - 0.5],
                fill: theme.raised,
              }),
            text({ font: "mono", size: 20, at: [LEFT, middle + 7], fill: theme.muted }, i + 1),
            text(
              {
                weight: i === 0 ? 600 : 400,
                size: 20,
                fit: { width: BAR - NAME - 16 },
                at: [NAME, middle + 7],
                fill: theme.text,
              },
              name,
            ),
            shape({
              // At least 2 wide, so a score of 0 still shows where its bar starts.
              geometry: counted.map((n) =>
                rect(Math.max(2, (n / best) * LONGEST), 18, { radius: 4 }),
              ),
              at: [BAR, middle - 9],
              fill: i === 0 ? theme.blue : theme.border,
            }),
            text(
              {
                font: "mono",
                size: 20,
                at: [RIGHT, middle + 7],
                anchor: "baseline-right",
                align: "end",
                fill: theme.text,
              },
              count(counted, { format: numeral({ separator: "" }), rate: 12 }),
            ),
          ]);
        }),
      ]),
    ],
  );
};
