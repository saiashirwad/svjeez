import { flowchart } from "@svjeez/diagrams";
import { google } from "@svjeez/fonts";
import {
  center,
  ease,
  exit,
  group,
  line,
  merge,
  mirrored,
  moved,
  path,
  polygon,
  rect,
  ride,
  scene,
  shape,
  shown,
  span,
  text,
  timeline,
  track,
} from "svjeez";
import type { Color, Geometry, Span, Vec } from "svjeez";
import { blip, GROUND, pivot } from "../../../examples/blip";
import { theme } from "../../../examples/theme";
import { required } from "../required.ts";
import { chrome } from "./kit";

const sans = await google.family("Inter", [{ weight: 400 }, { weight: 600 }], { ligatures: false });
const mono = await google("JetBrains Mono", { weight: 600, ligatures: false });

const BAR = 40;
const HOP = 0.55;
const REST = 0.25;

const t = timeline({
  settle: 0.8,
  draft: { write: HOP, written: REST, render: HOP, rendered: REST, check: HOP, puzzled: 1.3 },
  back: { leap: HOP, walk: 1.6 },
  again: { write: HOP, written: REST, render: HOP, rendered: REST, check: HOP, sure: 0.9 },
  ship: { step: HOP, pause: 1.1, land: HOP },
  finish: 2.85,
  leave: 0.5,
});

/** Up by `height` and back down over each of `spans`, slowing and speeding up as a thrown ball does. */
const arcs = (height: number, spans: ReadonlyArray<Span>) =>
  spans.reduce(
    (track, { start, duration }) => {
      const [up, down] = span(start, duration / 2).chain(duration / 2);

      return track
        .to([0, -height], up, { curve: ease.bezier(1 / 3, 2 / 3, 2 / 3, 1) })
        .to([0, 0], down, { curve: ease.bezier(1 / 3, 0, 2 / 3, 1 / 3) });
    },
    track<Vec>([0, 0]),
  );

const [left, right, less, level] = t.draft.puzzled.at(0.1, 0.2).chain(0.3, 0.3, 0.25);

const tilt = track(0)
  .to(-12, left)
  .to(10, right, { curve: ease.inOut })
  .to(-6, less, { curve: ease.inOut })
  .to(0, level, { curve: ease.inOut });

const [up, down, upAgain, downAgain] = t.again.sure.at(0.1, 0.15).chain(0.15, 0.12, 0.12);

/** Two nods, in Blip's own units. */
const nod = track<Vec>([0, 0])
  .to([0, -45], up)
  .to([0, 0], down, { curve: ease.in })
  .to([0, -27], upAgain)
  .to([0, 0], downAgain, { curve: ease.in });

interface Cut {
  readonly size: Vec;
  /** Which way the diagram runs: across a wide screen, or down a tall one. */
  readonly direction: "LR" | "TB";
  readonly textSize: number;
}

/** Blip hops along a flowchart, and goes back round its "no" line once before it gets to the end. */
export const pipeline = ({ size: [W, H], direction, textSize }: Cut) => {
  const chart = flowchart(
    {
      nodes: {
        prompt: { label: "Prompt", role: "input" },
        agent: { label: "Write scene", role: "task" },
        frames: { label: "Render frames", role: "tool" },
        ok: { label: "Frames ok?", role: "decision" },
        ship: { label: "One SVG", role: "output" },
      },
      edges: [
        ["prompt", "agent"],
        ["agent", "frames"],
        ["frames", "ok"],
        ["ok", "ship", "yes"],
        ["ok", "agent", "no", { line: "invisible" }],
      ],
    },
    {
      font: sans,
      textSize,
      weight: 600,
      direction,
      colors: {
        background: theme.background,
        text: theme.text,
        line: theme.muted,
        muted: theme.muted,
        accent: theme.blue,
        roles: {
          input: theme.green,
          output: theme.cyan,
          tool: theme.red,
          decision: theme.yellow,
        },
      },
    },
  );

  // flowchart() bows the "no" line, and Blip needs a flat one to walk on. It is drawn here as in LR, and flipped for TB.
  const tall = direction === "TB";
  const flip = ([x, y]: Vec): Vec => (tall ? [y, x] : [x, y]);
  const flipped = (geometry: Geometry) => (tall ? mirrored(geometry, 45) : geometry);

  const back = chart.edge("ok", "agent").points.map(flip);
  const [[fromX, fromY], [toX, toY]] = [required(back[0]), required(back.at(-1))];
  const floor = Math.max(...back.map(([, y]) => y));
  const bend = 10;

  const walkway = path()
    .moveTo([fromX, floor - bend])
    .arcTo(bend, bend, 0, false, true, [fromX - bend, floor])
    .lineTo([toX + bend, floor])
    .arcTo(bend, bend, 0, false, true, [toX, floor - bend]);

  const start = flip([fromX, floor - bend]);

  // A hop eases sideways and falls at an even pace, so its curve depends on which way it goes.
  const glide = ease.bezier(0.45, 0, 0.55, 1);
  const [along, across] = tall ? [ease.linear, glide] : [glide, ease.linear];

  const hops = [
    [chart.part("agent").top, t.draft.write, along],
    [chart.part("frames").top, t.draft.render, along],
    [chart.part("ok").top, t.draft.check, along],
    [start, t.back.leap, across],
    [chart.part("agent").top, t.again.write, across],
    [chart.part("frames").top, t.again.render, along],
    [chart.part("ok").top, t.again.check, along],
    [chart.part("ok").side(tall ? "bottom" : "right"), t.ship.step, along],
    [chart.part("ship").top, t.ship.land, along],
  ] as const;

  const bubble = (words: string, when: Span, fill: Color) => {
    const width = words.length * 8 + 22;

    return group(
      {
        key: words,
        at: chart.part("ok").top.map(([x, y]) => [x + 16, y - 52]),
        opacity: shown(when, { fade: 0.15 }),
        scale: track(0.4).to(1, when.at(0, 0.35), { curve: ease.pop }),
      },
      [
        shape({ geometry: rect(width, 26, { radius: 13 }), fill }),
        shape({ geometry: polygon([8, 22], [4, 32], [16, 25]), fill }),
        text(
          { font: mono, size: 13, at: [width / 2, 18], anchor: "baseline", fill: theme.background },
          words,
        ),
      ],
    );
  };

  return scene(
    {
      size: [W, H],
      timeline: t,
      title: "A diagram that builds itself",
      desc: "A flowchart from prompt to finished SVG. Blip hops along it, is puzzled at Frames ok? the first time, walks the no line back, then says yes and reaches the SVG.",
      theme,
      still: t.finish.at(0.5),
    },
    () => [
      chrome([W, H], "pipeline.ts", { bar: BAR }),
      group(
        {
          // The quarter puts the edges of lines 1.5 wide on whole pixels at 2x.
          at: [(W - chart.size[0]) / 2, BAR + (H - BAR - chart.size[1]) / 2 + 0.25],
          motion: exit(t.leave),
        },
        [
          chart.with([
            shape({
              geometry: flipped(
                merge(
                  line([fromX, fromY], [fromX, floor - bend]),
                  walkway,
                  line([toX, floor - bend], [toX, toY + 7]),
                ),
              ),
              stroke: { paint: theme.muted, width: 1.5, cap: "round" },
            }),
            shape({
              geometry: flipped(polygon([toX, toY], [toX - 4, toY + 8], [toX + 4, toY + 8])),
              fill: theme.muted,
            }),
            center(
              {
                at: flip([(fromX + toX) / 2, floor]),
                anchor: "center",
                padding: [5, 2],
                fill: theme.background,
              },
              text({ font: sans, size: textSize * 0.85, fill: theme.muted }, "no"),
            ),
          ]),
          bubble("???", t.draft.puzzled.at(0.1), theme.magenta),
          bubble("yes!", t.again.sure.at(0.1, 1.2), theme.green),
          group(
            {
              at: hops.reduce(
                (track, [to, when, curve]) => track.to(to, when, { curve }),
                track<Vec>([0, 0]).set(chart.part("prompt").top, span(0)),
              ),
              opacity: shown(t.from(t.settle.at(0.5), t.finish.at(0, 1)), { fade: 0.2 }),
              motion: [
                ride(
                  moved(flipped(walkway), [-start[0], -start[1]]),
                  track(0).to(1, t.back.walk, { curve: ease.linear }),
                ),
                { offset: arcs(4, t.back.walk.distribute(8, 0.2)) },
                {
                  offset: arcs(
                    34,
                    hops.map(([, when]) => when),
                  ),
                },
              ],
            },
            pivot(
              { around: GROUND, at: [0, 0], motion: { scale: 0.22 } },
              blip({
                blinks: [t.draft.puzzled.start + 0.6, t.back.walk.start + 0.4],
                body: [{ rotate: tilt }, { offset: nod }],
                feet: {},
              }),
            ),
          ),
        ],
      ),
    ],
  );
};

export default pipeline({ size: [1032, 300], direction: "LR", textSize: 13.75 });
