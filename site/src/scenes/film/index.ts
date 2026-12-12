import {
  circle,
  ease,
  enter,
  exit,
  group,
  line,
  mix,
  rect,
  scene,
  sequence,
  shape,
  span,
  text,
  track,
} from "svjeez";
import { requests } from "../../../../examples/cache/index.ts";
import { files } from "../../../../examples/eviction/index.ts";
import { timing } from "../../../../examples/waterfall/index.ts";
import { round, t } from "../../../../examples/meadow.ts";

const chapters = [
  {
    start: 0,
    length: 8.5,
    label: "01   /   Routing",
    title: ["Which way", "does it go?"],
    art: requests,
    ink: t.sea,
  },
  {
    start: 8.5,
    length: 7,
    label: "02   /   Eviction",
    title: ["Which file", "stays?"],
    art: files,
    ink: t.poppy,
  },
  {
    start: 15.5,
    length: 7,
    label: "03   /   Latency",
    title: ["How much", "faster?"],
    art: timing(false),
    ink: t.magenta,
  },
] as const;
const duration = 22.5;
export default scene(
  {
    size: [1280, 720],
    duration,
    loop: false,
    still: 6.95,
    theme: t,
    fonts: { sans: round },
    title: "The second request",
    desc: "A map takes a shortcut on its second visit. Follow the request, look inside a three-slot cache, then compare the load times.",
  },
  (c) => [
    shape({ geometry: c.rect, fill: t.bubble }),

    chapters.map(({ start, length, title, art, ink, label }, i) =>
      sequence({ when: span(start, length) }, [
        group(
          {
            motion: [
              i > 0 && enter(span(0, 0.3), { from: { offset: [0, 12] } }),
              i < 2 && exit(span(length - 0.32, 0.3)),
            ],
          },
          [
            text({ at: [52, 93], size: 24, weight: 900, anchor: "left", fill: t.ink }, label),
            title.map((row, j) =>
              text(
                { at: [50, 304 + 68 * j], anchor: "left", size: 52, weight: 900, fill: t.ink },
                row,
              ),
            ),
            group({ at: [410, 45], scale: 1.4, origin: "own" }, art),
            // Folded map with the current leg of the trip drawn over it.
            group({ at: [56, 532] }, [
              shape({ geometry: rect(320, 112, { radius: 12 }), fill: mix(t.surface, ink, 0.12) }),
              [106, 212].map((x) =>
                shape({
                  geometry: line([x, 0], [x, 112]),
                  stroke: { paint: mix(ink, t.text, 0.3), width: 1, dash: [5, 6] },
                }),
              ),
              shape({
                geometry: line([24, 83], [85, 36], [159, 72], [234, 26], [295, 55]),
                stroke: { paint: ink, width: 6, cap: "round", join: "round" },
                draw: track(0).to(1, span(0.28, 1.4)),
              }),
              (
                [
                  [24, 83],
                  [295, 55],
                ] as const
              ).map((at, j) =>
                shape({
                  geometry: circle(9),
                  at,
                  fill: t.ink,
                  motion: enter(span(j ? 1.6 : 0.18, 0.2)),
                }),
              ),
            ]),
          ],
        ),
      ]),
    ),
    shape({
      geometry: rect(1280, 7),
      origin: "at",
      scale: track([0, 1] as const).to([1, 1], span(0, duration), { curve: ease.linear }),
      fill: t.sea,
    }),
  ],
);
