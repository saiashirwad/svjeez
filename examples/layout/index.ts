import {
  align,
  arrow,
  circle,
  ease,
  enter,
  group,
  ref,
  scene,
  shape,
  span,
  stack,
  text,
  track,
} from "svjeez";
import type { Paint, Ref, SceneElement, Span, Vec } from "svjeez";
import { geist } from "../fonts/faces";
import { mono, theme } from "../theme";

const sans = geist.face(400);

const TEXT = 125;

interface CardProps {
  readonly handle: Ref;
  readonly title: string;
  readonly dot: Paint;
  readonly when: Span;
  readonly drift?: boolean;
}

const card = ({ handle, title, dot, when, drift }: CardProps, body: string): SceneElement =>
  stack(
    {
      ref: handle,
      gap: 10,
      padding: 14,
      height: 112,
      radius: 10,
      fill: theme.surface,
      stroke: { paint: theme.raised, width: 1.5 },
      motion: [
        enter(when, { from: { offset: [0, 10] } }),
        drift && {
          offset: track<Vec>([0, 0])
            .to([0, 56], span(3.2, 1.1), { curve: ease.inOut })
            .to([0, 0], span(5.2, 1.1), { curve: ease.inOut }),
        },
      ],
    },
    [
      stack({ direction: "row", gap: 8, align: "center" }, [
        shape({ geometry: circle(4), fill: dot }),
        text({ size: 13, fill: theme.text }, title),
      ]),
      text({ font: "body", size: 12.5, lineHeight: 1.4, width: TEXT, fill: theme.muted }, body),
    ],
  );

const [measure, place, follow] = [ref(), ref(), ref()];
const first = span(0.3, 0.5);
const second = span(0.3 + 0.25, 0.5);
const third = span(0.3 + 2 * 0.25, 0.5);

export default scene(
  {
    fonts: { sans: mono, body: sans },
    size: [640, 300],
    duration: 7,
    title: "Layout",
    desc: "Three cards in a row, each with a title and wrapped text laid out inside it. Arrows join them by their edges, and when the last card drifts down and back, the arrow into it follows.",
    theme,
    still: 2.4,
  },
  (canvas) =>
    group([
      shape({ geometry: canvas.rect, fill: theme.background }),
      group({ opacity: track(1).to(0, span(6.4, 0.5)) }, [
        align(
          { place: "center" },
          stack({ direction: "row", gap: 50 }, [
            card(
              { handle: measure, title: "Measure", dot: theme.yellow, when: first },
              "Every node has a box the compiler knows, its text included.",
            ),
            card(
              { handle: place, title: "Place", dot: theme.green, when: second },
              "Stacks and grids put each box in its slot, wherever its origin is.",
            ),
            card(
              { handle: follow, title: "Follow", dot: theme.cyan, when: third, drift: true },
              "Arrows attach to edges and follow the node when it moves.",
            ),
          ]),
        ),
        arrow({
          from: measure.right,
          to: place.left,
          inset: 6,
          stroke: { paint: theme.blue },
          draw: track(0).to(1, span(1.5, 0.5)),
        }),
        arrow({
          from: place.right,
          to: follow.left,
          inset: 6,
          stroke: { paint: theme.blue },
          draw: track(0).to(1, span(1.9, 0.5)),
        }),
      ]),
      align(
        { place: "bottom", inset: 22 },
        text(
          { size: 11, fill: theme.border },
          "each arrow is attached to two cards' edges, not to coordinates",
        ),
      ),
    ]),
);
