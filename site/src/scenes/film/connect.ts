import { required } from "../../required.ts";
import { icon } from "@svjeez/icons";
import { circleCheck, packageImport, rocket, testPipe } from "@svjeez/icons/tabler";
import {
  arrow,
  center,
  group,
  shape,
  stack,
  text,
  ease,
  enter,
  rect,
  ref,
  span,
  track,
} from "svjeez";
import type { SceneElement, Vec, Child } from "svjeez";

import { builds } from "./builds";
import { RESULT_COLUMN, SHOTS, mono, theme } from "./kit";

const SKELETON = `export default scene(opts, () =>
  group([]),
);`;

/** One tile filling the result column, appearing at `from`; bare, it has no background, and only its contents show. */
const tile = (
  { from, bare = false }: { readonly from: number; readonly bare?: boolean },
  children: Child,
): SceneElement =>
  group(
    {
      offset: [RESULT_COLUMN[0], RESULT_COLUMN[1]],
      motion: enter(span(from - 0.35, 0.3), {
        from: { opacity: 0, offset: [0, 8] },
        curve: ease.out,
      }),
    },
    [
      !bare &&
        shape({
          geometry: rect(RESULT_COLUMN[2], RESULT_COLUMN[3], { radius: 12 }),
          fill: theme.surface,
          stroke: { paint: theme.line, width: 1 },
        }),
      children,
    ],
  );

const STEPS = [
  { name: "install", icon: packageImport },
  { name: "test", icon: testPipe },
  { name: "deploy", icon: rocket },
] as const;

const pipelineFile = (n: number): string => {
  if (n === 0) {
    return SKELETON;
  }

  return [
    'const steps = ["install", "test", "deploy"];',
    "",
    "export default scene(opts, () =>",
    "  stack({ gap: 24 }, [",
    "    steps.map((name, i) =>",
    "      Step({",
    "        icon: icons[i],",
    "        label: name,",
    ...(n >= 2 ? ["        done: span(1 + i * 0.7, 0.6),"] : []),
    "        motion: enter(span(i * 0.3, 0.5)),",
    "      }),",
    "    ),",
    "  ]),",
    ");",
  ].join("\n");
};

const ROW = { w: 530, h: 84, gap: 30, track: [232, 460] as const } as const;

/** Where the centered column of rows starts; Blip, outside the layout, stands on it. */
const ROWS_TOP =
  RESULT_COLUMN[1] + (RESULT_COLUMN[3] - (STEPS.length * (ROW.h + ROW.gap) - ROW.gap)) / 2;

const ROWS_LEFT = RESULT_COLUMN[0] + (RESULT_COLUMN[2] - ROW.w) / 2;

/** Where Blip stands: on the first row, over its check. */
export const PIPELINE_TOP: Vec = [ROWS_LEFT + ROW.w - 20, ROWS_TOP + 6];

const step = ({
  index,
  appears,
  done,
}: {
  readonly index: number;
  readonly appears: number;
  readonly done: number;
}): SceneElement => {
  const { name, icon: glyph } = required(STEPS[index]);
  const fills = span(done, 0.6);
  const [from, to] = ROW.track;

  return group(
    {
      width: ROW.w,
      height: ROW.h,
      motion: enter(span(appears, 0.5), {
        from: { opacity: 0, offset: [-16, 0] },
        curve: ease.out,
      }),
    },
    [
      icon({
        icon: glyph,
        size: 44,
        at: [0, ROW.h / 2 - 22],
        color: theme.text,
        stroke: { width: 1.6 },
        draw: (part) => track(0).to(1, span(appears + 0.1 + part * 0.08, 0.5)),
      }),
      text(
        {
          font: mono,
          size: 30,
          at: [64, ROW.h / 2 + 10],
          anchor: "baseline-left",
          fill: theme.text,
        },
        name,
      ),
      shape({
        geometry: rect(to - from, 10, { radius: 5 }),
        at: [from, ROW.h / 2 - 5],
        fill: theme.blue,
        opacity: 0.18,
      }),
      shape({
        geometry: track(rect(0.01, 10, { radius: 5 })).to(
          rect(to - from, 10, { radius: 5 }),
          fills,
          { curve: ease.inOut },
        ),
        at: [from, ROW.h / 2 - 5],
        fill: theme.blue,
        opacity: 0.85,
      }),
      group(
        {
          motion: enter(span(fills.end, 0.4), {
            from: { opacity: 0, scale: 0.4 },
            curve: ease.pop,
          }),
        },
        icon({
          icon: circleCheck,
          size: 44,
          at: [ROW.w - 44, ROW.h / 2 - 22],
          color: theme.green,
          stroke: { width: 1.8 },
        }),
      ),
    ],
  );
};

export const pipelineSlide = (): SceneElement =>
  builds({
    name: "deploy.ts",
    file: pipelineFile,
    lands: [1.0, 3.4],
    duration: SHOTS.pipeline.duration,
    result: ([rows, done]) =>
      center(
        {
          offset: [RESULT_COLUMN[0], RESULT_COLUMN[1]],
          width: RESULT_COLUMN[2],
          height: RESULT_COLUMN[3],
        },
        stack(
          { gap: ROW.gap },
          STEPS.map((_, i) =>
            step({ index: i, appears: required(rows) + i * 0.3, done: required(done) + i * 0.7 }),
          ),
        ),
      ),
  });

const NODES = ["app", "api", "db"] as const;

const diagramFile = (n: number): string => {
  if (n === 0) {
    return SKELETON;
  }

  const arrows = [
    ["app", "api"],
    ["api", "db"],
  ]
    .slice(0, n - 1)
    .flatMap(([from, to]) => [
      "    arrow({",
      `      from: ${from}.right,`,
      `      to: ${to}.left,`,
      "    }),",
    ]);

  return [
    "const [app, api, db] = refs();",
    "",
    "export default scene(opts, () =>",
    "  group([",
    '    stack({ direction: "row", gap: 72 }, [',
    ...NODES.map((node) => `      Box({ ref: ${node} }, "${node}"),`),
    "    ]),",
    ...arrows,
    "  ]),",
    ");",
  ].join("\n");
};

const handles = { app: ref(), api: ref(), db: ref() } as const;
const BOX = [110, 64] as const;
const GAP = 72;

export const diagramSlide = (): SceneElement =>
  builds({
    name: "arch.ts",
    file: diagramFile,
    lands: [1.0, 3.0, 4.4],
    duration: SHOTS.diagram.duration,
    result: ([boxes, first, second]) =>
      tile({ from: required(boxes) }, [
        center(
          { width: RESULT_COLUMN[2], height: RESULT_COLUMN[3] },
          stack(
            { direction: "row", gap: GAP },
            NODES.map((node, i) =>
              stack(
                {
                  ref: handles[node],
                  width: BOX[0],
                  height: BOX[1],
                  align: "center",
                  justify: "center",
                  radius: 10,
                  fill: theme.background,
                  stroke: { paint: theme.faint, width: 1 },
                  motion: enter(span(required(boxes) + i * 0.12, 0.4), {
                    from: { opacity: 0, scale: 0.7 },
                    curve: ease.pop,
                  }),
                },
                text({ font: mono, size: 20, fill: theme.text }, node),
              ),
            ),
          ),
        ),
        arrow({
          from: handles.app.right,
          to: handles.api.left,
          inset: 6,
          stroke: { paint: theme.blue, width: 2.5, cap: "round" },
          draw: track(0).to(1, span(required(first), 0.6), { curve: ease.out }),
        }),
        arrow({
          from: handles.api.right,
          to: handles.db.left,
          inset: 6,
          stroke: { paint: theme.blue, width: 2.5, cap: "round" },
          draw: track(0).to(1, span(required(second), 0.6), { curve: ease.out }),
        }),
      ]),
  });
