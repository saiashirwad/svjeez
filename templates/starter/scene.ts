import { area, chart, line } from "@svjeez/charts";
import { code, ts } from "@svjeez/code";
import { tomorrow } from "@svjeez/code/palettes";
import { google } from "@svjeez/fonts";
import { icon } from "@svjeez/icons";
import type { IconData } from "@svjeez/icons";
import { flask, gitCommit, hammer, rocket } from "@svjeez/icons/tabler";
import {
  align,
  arrow,
  center,
  circle,
  count,
  ease,
  enter,
  exit,
  group,
  path,
  ref,
  scene,
  shape,
  span,
  stack,
  text,
  timeline,
  tokens,
  track,
} from "svjeez";
import type { Child, Ref, Span } from "svjeez";

const theme = tokens({
  light: {
    background: "#F6F7F9",
    surface: "#FFFFFF",
    raised: "#E9ECF1",
    border: "#CDD3DC",
    muted: "#5B6472",
    text: "#161A21",
    blue: "#2F6FEB",
    green: "#17723F",
  },
  dark: {
    background: "#0E1116",
    surface: "#171B22",
    raised: "#232934",
    border: "#384152",
    muted: "#9AA4B2",
    text: "#EEF1F5",
    blue: "#6EA2FF",
    green: "#4CC38A",
  },
});

const sans = await google.family("Geist", [{ weight: 400 }, { weight: 600 }]);
const mono = await google("Geist Mono");

const COMMIT = `const pop = ease.spring({
  stiffness: 320,
  damping: 14,
});`;

const INNER = 236;

const STAGES = [
  { name: "Build", icon: hammer, seconds: 42 },
  { name: "Test", icon: flask, seconds: 78 },
  { name: "Deploy", icon: rocket, seconds: 25 },
] as const;

const THIS_RUN = "#47";
const total = STAGES.reduce((sum, { seconds }) => sum + seconds, 0);
const past = [171, 166, 174, 158, 162, 153].map((seconds, i) => [`#${41 + i}`, seconds] as const);

const t = timeline({
  lead: 0.3,
  appear: 0.5,
  typing: 1.2,
  handoff: 0.4,
  pipeline: 4.2,
  live: 0.4,
  hold: 1.4,
  leave: 0.5,
  tail: 0.1,
});

const { appear, typing, handoff, pipeline, live, leave } = t;
const weights = STAGES.map(({ seconds }) => seconds);
const runs = pipeline.pace(weights, { gap: 0.2 });

const pop = ease.spring({ stiffness: 320, damping: 14 });

const [commit, deploy] = [ref(), ref()];

interface CardProps {
  readonly handle: Ref;
  readonly icon: IconData;
  readonly title: string;
  readonly aside: Child;
}

const card = ({ handle, icon: glyph, title, aside }: CardProps, children: Child): Child =>
  stack(
    {
      ref: handle,
      gap: 14,
      stretch: true,
      padding: 18,
      radius: 14,
      fill: theme.surface,
      stroke: { paint: theme.border, width: 1 },
    },
    [
      stack({ direction: "row", justify: "spread", align: "center", width: INNER }, [
        stack({ direction: "row", gap: 8, align: "center" }, [
          icon({ icon: glyph, size: 18, color: theme.muted }),
          text({ font: sans, weight: 600, size: 14, fill: theme.text }, title),
        ]),
        aside,
      ]),
      children,
    ],
  );

interface StageProps {
  readonly name: string;
  readonly icon: IconData;
  readonly seconds: number;
  readonly run: Span;
}

/** A stage's ring fills while it runs, then a check springs in and its time stops counting. */
const stage = ({ name, icon: glyph, seconds, run }: StageProps): Child =>
  stack({ direction: "row", justify: "spread", align: "center", width: INNER }, [
    stack({ direction: "row", gap: 10, align: "center" }, [
      center([
        shape({ geometry: circle(6), fill: theme.raised }),
        shape({
          geometry: circle(11),
          rotate: -90,
          stroke: { paint: theme.blue, width: 2.5, cap: "round" },
          draw: track(0).to(1, run, { curve: ease.linear }),
          motion: exit(span(run.end, 0.2)),
        }),
        group({ motion: enter(span(run.end, pop.settle), { from: { scale: 0 }, curve: pop }) }, [
          shape({ geometry: circle(9), fill: theme.green }),
          shape({
            geometry: path().moveTo([0, 3]).lineTo([2.5, 5.5]).lineTo([7, 0]),
            at: [0, 0],
            anchor: "center",
            stroke: { paint: theme.surface, width: 1.8, cap: "round", join: "round" },
            draw: track(0).to(1, span(run.end + 0.1, 0.25)),
          }),
        ]),
      ]),
      icon({ icon: glyph, size: 16, color: theme.muted }),
      text({ font: sans, size: 13, fill: theme.text }, name),
    ]),
    text(
      { font: mono, size: 12, fill: theme.muted, align: "end" },
      count(track(0).to(seconds, run, { curve: ease.linear }), {
        format: (n) => `${Math.round(n)}s`,
      }),
    ),
  ]);

const swap = (from: number) => track(from).to(1 - from, live);

export default scene(
  {
    size: [640, 340],
    timeline: t,
    title: "A commit deploys",
    desc: "A commit card types in a change to a spring, and an arrow hands it to a deploy card. Build, Test and Deploy run in turn: each ring fills while its time counts up, then a green check springs in. The status turns Live, this deploy's time lands on a chart of recent ones, and both cards leave before the loop.",
    theme,
    still: live.end + 0.6,
  },
  (canvas) =>
    group([
      shape({ geometry: canvas.rect, fill: theme.background }),
      group(
        {
          motion: [
            enter(appear, { from: { opacity: 0, offset: [0, 16] } }),
            exit(leave, { to: { opacity: 0, offset: [0, -10] } }),
          ],
        },
        [
          align([
            stack({ direction: "row", gap: 56, align: "center" }, [
              card(
                {
                  handle: commit,
                  icon: gitCommit,
                  title: "Tune the spring",
                  aside: text({ font: mono, size: 12, fill: theme.muted }, "a7c7a1e"),
                },
                stack({ padding: 12, radius: 8, fill: theme.background }, [
                  code({
                    lang: ts,
                    font: mono,
                    size: 12,
                    palette: tomorrow,
                    typing,
                    source: COMMIT,
                  }),
                ]),
              ),
              card(
                {
                  handle: deploy,
                  icon: rocket,
                  title: "Deploy",
                  aside: center([
                    text(
                      { key: "running", font: sans, size: 12, fill: theme.muted, opacity: swap(1) },
                      "Running…",
                    ),
                    text(
                      {
                        key: "live",
                        font: sans,
                        weight: 600,
                        size: 12,
                        fill: theme.green,
                        opacity: swap(0),
                      },
                      "Live",
                    ),
                  ]),
                },
                [
                  stack({ gap: 12 }, [STAGES.map((item, i) => stage({ ...item, run: runs[i] }))]),
                  group([
                    chart({
                      size: [200, 56],
                      x: { kind: "band", domain: [...past.map(([run]) => run), THIS_RUN] },
                      y: { domain: [100, 200], ticks: 2 },
                      font: mono,
                      textSize: 10,
                      axis: theme.border,
                      label: theme.muted,
                      series: [
                        area(past, { color: theme.blue }),
                        line([...past.slice(-1), [THIS_RUN, total]], {
                          name: "now",
                          color: theme.green,
                          draw: track(0).to(1, live),
                        }),
                      ],
                      children: ({ x, y }) =>
                        shape({
                          geometry: circle(4),
                          at: [x(THIS_RUN), y(total)],
                          anchor: "center",
                          fill: theme.green,
                          motion: enter(span(live.start, pop.settle), {
                            from: { scale: 0 },
                            curve: pop,
                          }),
                        }),
                    }),
                  ]),
                ],
              ),
            ]),
          ]),
          arrow({
            from: commit.right,
            to: deploy.left,
            inset: 8,
            stroke: { paint: theme.muted },
            draw: track(0).to(1, handoff),
          }),
        ],
      ),
    ]),
);
