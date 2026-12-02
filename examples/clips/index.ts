import {
  circle,
  ease,
  group,
  path,
  rect,
  ref,
  scene,
  sequence,
  shape,
  span,
  stack,
  text,
  track,
} from "svjeez";
import type { SceneElement, Span, Vec } from "svjeez";
import { mono, theme } from "../theme";

const DURATION = 9;
const IDLE: Vec = [244, 196];
const RADIUS = 7;
const LINE = 1.5;

const outlined = (width: number, height: number, radius: number) => ({
  geometry: rect(width, height, { radius }),
  stroke: { paint: theme.border, width: 1.5 },
});

const keycap = ({ label, held }: { readonly label: string; readonly held: Span }): SceneElement =>
  group({ at: [16, 184] }, [
    shape({ ...outlined(48, 40, 9), fill: theme.surface }),
    shape({
      key: "lit",
      geometry: rect(48, 40, { radius: 9 }),
      fill: theme.raised,
      stroke: { paint: theme.blue, width: 2 },
      opacity: track(0)
        .to(1, span(held.start, 0.08))
        .to(0, span(held.end - 0.08, 0.08)),
    }),
    text({ size: 14, at: [24, 25], anchor: "baseline", fill: theme.text }, label),
  ]);

interface DesktopProps {
  readonly x: number;
  readonly start: number;
  readonly from: Vec;
  readonly to: Vec;
}

const desktop = ({ x, start, from, to }: DesktopProps): SceneElement => {
  const win = ref();
  const cursor = ref();
  const grip = win.part("titlebar");
  const reach = span(0, 0.7);
  const held = span(reach.end + 0.05, 1.3);
  const drag = span(held.start + 0.15, 1);

  const winAt = track<Vec>(from)
    .to(to, drag, { curve: ease.inOut })
    .to(from, span(DURATION - start - 0.8, 0.8), { curve: ease.out });

  const cursorAt = track<Vec>(IDLE)
    .to(grip.center, reach, { curve: ease.inOut })
    .to(grip.center, drag, { curve: ease.inOut })
    .to(IDLE, span(held.end + 0.1, 0.5), { curve: ease.inOut });

  return group({ at: [x, 30] }, [
    shape({
      geometry: rect(290, 240, { radius: 14 }),
      fill: theme.background,
      stroke: { paint: theme.raised, width: 1.5 },
    }),
    sequence({ when: span(start) }, [
      keycap({ label: "opt", held }),
      stack(
        {
          ref: win,
          at: winAt,
          anchor: "top-left",
          width: 104,
          height: 72,
          stretch: true,
          radius: RADIUS,
          fill: theme.surface,
          stroke: { paint: theme.border, width: LINE },
        },
        [
          stack(
            {
              key: "titlebar",
              direction: "row",
              gap: 5,
              padding: [9, 5],
              radius: [RADIUS - LINE / 2, RADIUS - LINE / 2, 0, 0],
              fill: theme.raised,
            },
            [
              shape({ geometry: circle(3), fill: theme.red }),
              shape({ geometry: circle(3), fill: theme.yellow }),
              shape({ geometry: circle(3), fill: theme.green }),
            ],
          ),
          stack({ gap: 7, padding: [13, 11] }, [
            shape({ geometry: rect(60, 5, { radius: 2.5 }), fill: theme.border }),
            shape({ geometry: rect(44, 5, { radius: 2.5 }), fill: theme.border }),
          ]),
        ],
      ),
      shape({
        ref: cursor,
        geometry: path.parse("M0 0V16l4.2-3.8 3 6.8 2.8-1.2-3-6.6H12Z"),
        fill: theme.text,
        stroke: { paint: theme.background, width: 1.2, join: "round" },
        at: cursorAt,
        anchor: "top-left",
      }),
    ]),
  ]);
};

export default scene(
  {
    fonts: { sans: mono },
    size: [640, 300],
    duration: DURATION,
    title: "A clip",
    desc: "Two desktops play one gesture a few seconds apart: a cursor takes a window by its title bar and drags it while a key is held, then the window goes back.",
    theme,
    still: 2,
  },
  (canvas) =>
    group([
      shape({ geometry: canvas.rect, fill: theme.background }),
      desktop({ x: 20, start: 1, from: [28, 36], to: [150, 110] }),
      desktop({ x: 330, start: 4.4, from: [28, 96], to: [150, 36] }),
    ]),
);
