import { required } from "../../required.ts";
import { icon } from "@svjeez/icons";
import { brandReact } from "@svjeez/icons/tabler";
import { group, shape, stack, text, circle, ease, enter, path, rect, span, track } from "svjeez";
import type { Paint, SceneElement, Vec } from "svjeez";
import { morphingListing } from "./listing";
import { note } from "./note";
import { CODE_COLUMN, RESULT_COLUMN, SHOTS, geist, mono, shown, theme } from "./kit";

const SCRIPT = `import TaskCard from "./TaskCard.tsx";

await film(
  component(TaskCard, { task }),
  async ({ snap, update }) => {
    await snap("todo");
    await update({ task: { ...task, note: "in review" } });
    await snap("review");
    await update({ task: { ...task, done: true } });
    await snap("done");
  },
);`;

/** When each line of the script runs, in the slide's seconds, and which line it is (counting from 0). */
const RUNS = [
  { line: 5, at: 0.9 },
  { line: 6, at: 2.1 },
  { line: 7, at: 3.2 },
  { line: 8, at: 4.2 },
  { line: 9, at: 5.3 },
] as const;

/** A beat after a line runs, the component shows it. */
const after = (run: { readonly at: number }) => run.at + 0.25;

const [todo, noted, review, done, last] = [
  after(RUNS[0]),
  after(RUNS[1]),
  after(RUNS[2]),
  after(RUNS[3]),
  after(RUNS[4]),
];

const CARD: Vec = [440, 128];

const AT: Vec = [
  RESULT_COLUMN[0] + (RESULT_COLUMN[2] - CARD[0]) / 2,
  RESULT_COLUMN[1] + (RESULT_COLUMN[3] - CARD[1]) / 2 + 10,
];

/** The dashed frame the component is filmed in, a little outside it. */
const FRAME = 18;

/** A snap: the frame flashes, the way a shutter would. */
const flash = (at: number) =>
  track(0)
    .to(0.5, span(at, 0.05))
    .to(0, span(at + 0.05, 0.4), { curve: ease.out });

const flashes = (times: ReadonlyArray<number>) =>
  times
    .slice(1)
    .reduce(
      (t, at) => t.to(0.5, span(at, 0.05)).to(0, span(at + 0.05, 0.4), { curve: ease.out }),
      flash(required(times[0])),
    );

const tick = path().moveTo([-6, 0]).lineTo([-2, 4]).lineTo([6, -5]);

/** The component, as it renders for each set of props. */
const taskCard = (): SceneElement =>
  group({ offset: AT }, [
    shape({
      geometry: rect(CARD[0], CARD[1], { radius: 12 }),
      fill: theme.background,
      stroke: { paint: theme.line, width: 1 },
    }),
    group({ offset: [34, 46] }, [
      shape({
        geometry: circle(11),
        at: [0, 0],
        anchor: "center",
        fill: track<Paint>(theme.background).to(theme.green, span(done, 0.25)),
        stroke: { paint: track<Paint>(theme.faint).to(theme.green, span(done, 0.25)), width: 1.5 },
      }),
      shape({
        geometry: tick,
        stroke: { paint: "#FFFFFF", width: 2.2, cap: "round", join: "round" },
        draw: track(0).to(1, span(done + 0.1, 0.3), { curve: ease.out }),
      }),
    ]),
    text(
      {
        font: geist,
        weight: 600,
        size: 22,
        at: [60, 54],
        anchor: "baseline-left",
        fill: track<Paint>(theme.text).to(theme.muted, span(done, 0.3)),
      },
      "ship the launch film",
    ),
    [
      { text: "two scenes left", from: 0, to: noted },
      { text: "in review", from: noted, to: done },
      { text: "shipped", from: done, to: undefined },
    ].map(({ text: label, from, to }) =>
      text(
        {
          font: mono,
          size: 16,
          at: [60, 92],
          anchor: "baseline-left",
          fill: theme.muted,
          opacity:
            from === 0
              ? track(1).to(0, span(required(to), 0.2))
              : to === undefined
                ? track(0).to(1, span(from, 0.25))
                : track(0).to(1, span(from, 0.25)).to(0, span(to, 0.2)),
        },
        label,
      ),
    ),
  ]);

/** What it is: a React component, filmed on its own. */
const componentLabel = (): SceneElement =>
  stack({ direction: "row", gap: 10, align: "center", at: [AT[0] - FRAME, AT[1] - FRAME - 34] }, [
    icon({ icon: brandReact, size: 22, color: "#149ECA", stroke: { width: 1.8 } }),
    text({ font: mono, size: 15, fill: theme.muted }, "<TaskCard />"),
  ]);

const frame = (): SceneElement => {
  const [w, h] = [CARD[0] + 2 * FRAME, CARD[1] + 2 * FRAME];

  return group({ offset: [AT[0] - FRAME, AT[1] - FRAME] }, [
    shape({
      geometry: rect(w, h, { radius: 16 }),
      stroke: { paint: theme.faint, width: 1, dash: [5, 6] },
    }),
    shape({
      geometry: rect(w, h, { radius: 16 }),
      fill: theme.blue,
      opacity: flashes([todo, review, last]),
    }),
  ]);
};

/** Where the frame's top edge is, so Blip can stand on it. */
export const FRAME_TOP: Vec = [AT[0] + CARD[0] - 40, AT[1] - FRAME];
export const FILMING = { snaps: [todo, review, last], done } as const;

export const filmingSlide = (): SceneElement =>
  group({ motion: shown(SHOTS.filming.duration, 0.1) }, [
    morphingListing({
      name: "card.film.ts",
      size: 20,
      states: [SCRIPT],
      steps: [],
      edits: 0,
      trace: RUNS,
      full: { box: CODE_COLUMN },
    }),
    group(
      { motion: enter(span(0.3, 0.4), { from: { opacity: 0, offset: [0, 10] }, curve: ease.out }) },
      [componentLabel(), frame(), taskCard()],
    ),
    note({
      text: "just the component",
      at: [AT[0] + CARD[0] / 2, AT[1] + CARD[1] + FRAME + 70],
      from: 1.4,
      size: 30,
      tilt: -3,
    }),
  ]);
