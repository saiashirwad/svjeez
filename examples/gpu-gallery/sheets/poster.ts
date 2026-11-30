import {
  circle,
  ease,
  group,
  line,
  linear,
  merge,
  polygon,
  radial,
  rect,
  run,
  scene,
  shadow,
  shape,
  span,
  text,
  track,
} from "svjeez";
import type { Vec } from "svjeez";
import { geist, mono } from "../../fonts/faces";

const WIDTH = 900;
const HEIGHT = 1300;
const DURATION = 8;
const SUN: Vec = [450, 760];
const CREAM = "#fff3d6";

const seeded = (seed: number) => {
  let state = seed;

  return () => {
    state = (state + 0x6d_2b_79_f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);

    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;

    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
};
const rand = seeded(2026);

// Offsets that drift out and come back, so the loop closes.
const drift = (to: Vec, start: number, length: number) =>
  track<Vec>([0, 0])
    .to(to, span(start, length / 2), { curve: ease.inOut })
    .to([0, 0], span(start + length / 2, length / 2), { curve: ease.inOut });
const twinkle = (start: number) =>
  track(0.9)
    .to(0.2, span(start, 1.2), { curve: ease.inOut })
    .to(0.9, span(start + 1.2, 1.2), { curve: ease.inOut });

const stars = Array.from({ length: 70 }, () => ({
  at: [rand() * WIDTH, rand() * 560] as Vec,
  size: 0.6 + rand() * 1.6,
  start: rand() * 5,
}));

const ridge = (peaks: ReadonlyArray<Vec>, floor: number) =>
  polygon([...peaks, [WIDTH, floor], [0, floor]]);
const pines = (from: number, to: number, base: number, height: number) => {
  const points: Array<Vec> = [[from, base + 30]];

  for (let x = from; x < to; x += 26) {
    const h = height * (0.45 + rand() * 0.55);

    points.push(
      [x, base],
      [x + 5, base - h * 0.55],
      [x + 2, base - h * 0.55],
      [x + 10, base - h * 0.85],
      [x + 7, base - h * 0.85],
      [x + 13, base - h],
      [x + 19, base - h * 0.85],
      [x + 16, base - h * 0.85],
      [x + 24, base - h * 0.55],
      [x + 21, base - h * 0.55],
    );
  }

  return polygon([...points, [to, base], [to, base + 30]]);
};

export default scene(
  {
    size: [WIDTH, HEIGHT],
    duration: DURATION,
    title: "Salt and Summit festival poster",
    desc: "A sunset festival poster with a rising sun, mountains, a sea and a line of tiny credits.",
    loop: true,
  },
  () =>
    group([
      shape({
        geometry: rect(WIDTH, HEIGHT),
        fill: linear({
          angle: 90,
          stops: [
            [0, "#150f3a"],
            [0.32, "#6b2b7d"],
            [0.55, "#e0566b"],
            [0.68, "#ff9a5c"],
            [0.8, "#ffc978"],
          ],
        }),
      }),
      ...stars.map((star) =>
        shape({
          geometry: circle(star.size),
          offset: star.at,
          fill: CREAM,
          opacity: twinkle(star.start),
        }),
      ),

      // The sun and its slowly turning rays.
      group(
        {
          offset: SUN,
          origin: "own",
          rotate: track(0).to(360, span(0, DURATION), { curve: ease.linear }),
        },
        [
          shape({
            geometry: merge(
              ...Array.from({ length: 40 }, (_, i) =>
                polygon(
                  [
                    Math.cos((i * 9 * Math.PI) / 180) * 205,
                    Math.sin((i * 9 * Math.PI) / 180) * 215,
                  ],
                  [
                    Math.cos(((i * 9 + 2.2) * Math.PI) / 180) * 205,
                    Math.sin(((i * 9 + 2.2) * Math.PI) / 180) * 215,
                  ],
                  [
                    Math.cos(((i * 9 + 1.1) * Math.PI) / 180) * (i % 2 ? 255 : 305),
                    Math.sin(((i * 9 + 1.1) * Math.PI) / 180) * (i % 2 ? 255 : 305),
                  ],
                ),
              ),
            ),
            fill: "#ffe39a55",
          }),
        ],
      ),
      group(
        {
          offset: track<Vec>(SUN)
            .to([SUN[0], SUN[1] - 18], span(0, DURATION / 2), { curve: ease.inOut })
            .to(SUN, span(DURATION / 2, DURATION / 2), { curve: ease.inOut }),
        },
        [
          shape({
            geometry: circle(200),
            fill: radial({
              center: [0.5, 0.5],
              radius: 200,
              stops: [
                [0, "#fff6c9"],
                [0.6, "#ffcf5a"],
                [1, "#ff8a3d"],
              ],
            }),
          }),
        ],
      ),

      // Mountains, sea and shore.
      shape({
        geometry: ridge(
          [
            [0, 860],
            [90, 760],
            [170, 810],
            [280, 690],
            [380, 800],
            [470, 730],
            [560, 820],
            [680, 700],
            [780, 790],
            [900, 720],
          ],
          960,
        ),
        fill: linear({
          angle: 90,
          stops: [
            [0, "#7a3a8f"],
            [1, "#3b1f6b"],
          ],
        }),
      }),
      shape({
        geometry: merge(
          polygon([280, 690], [250, 735], [270, 728], [282, 750], [296, 726], [314, 733]),
          polygon([680, 700], [650, 748], [668, 740], [682, 760], [696, 738], [714, 745]),
        ),
        fill: "#ffe6e6aa",
      }),
      shape({
        geometry: ridge(
          [
            [0, 905],
            [120, 820],
            [230, 880],
            [360, 780],
            [470, 870],
            [600, 800],
            [720, 880],
            [830, 810],
            [900, 850],
          ],
          980,
        ),
        fill: linear({
          angle: 90,
          stops: [
            [0, "#4a2678"],
            [1, "#1f1050"],
          ],
        }),
      }),
      shape({
        geometry: rect(WIDTH, 400),
        at: [0, 900],
        fill: linear({
          angle: 90,
          stops: [
            [0, "#2a2f7a"],
            [0.5, "#141a52"],
            [1, "#0b0e2e"],
          ],
        }),
      }),

      // The sun's reflection shimmers.
      ...Array.from({ length: 11 }, (_, i) =>
        shape({
          geometry: rect(260 - i * 18, 5 - i * 0.25, { anchor: "center" }),
          offset: [450, 918 + i * 17],
          fill: "#ffc978",
          opacity: 0.85 - i * 0.05,
          scale: track<Vec>([1, 1])
            .to([0.8 + (i % 3) * 0.05, 1], span(i * 0.15, 1.5), { curve: ease.inOut })
            .to([1, 1], span(i * 0.15 + 1.5, 1.5), { curve: ease.inOut })
            .to([1.05, 1], span(i * 0.15 + 3, 1.5), { curve: ease.inOut })
            .to([1, 1], span(i * 0.15 + 4.5, 1.5), { curve: ease.inOut }),
        }),
      ),
      shape({
        geometry: merge(
          ...Array.from({ length: 24 }, (_, i) =>
            line(
              [30 + ((i * 197) % 840), 935 + ((i * 53) % 190)],
              [30 + ((i * 197) % 840) + 36 + (i % 3) * 14, 935 + ((i * 53) % 190)],
            ),
          ),
        ),
        stroke: { paint: "#8f9bff", width: 1.2, cap: "round" },
        opacity: 0.45,
      }),
      shape({ geometry: pines(0, 260, 1040, 150), fill: "#07081f" }),
      shape({ geometry: pines(640, 900, 1060, 175), fill: "#07081f" }),

      group({ offset: drift([-14, -10], 0, DURATION) }, [
        shape({
          geometry: merge(
            polygon([0, 0], [14, 7], [28, 0], [14, -4]),
            polygon([48, 18], [60, 24], [72, 18], [60, 15]),
          ),
          offset: [180, 380],
          stroke: { paint: "#2a1550", width: 2.5, cap: "round", join: "round" },
        }),
      ]),
      group({ offset: drift([-30, -6], 0, DURATION) }, [
        shape({
          geometry: line([0, 0], [16, 8], [32, -2]),
          offset: [700, 520],
          stroke: { paint: "#2a1550", width: 2.5, cap: "round", join: "round" },
        }),
      ]),
      text(
        {
          font: geist,
          size: 196,
          weight: 600,
          at: [58, 262],
          anchor: "baseline-left",
          fill: linear({
            angle: 90,
            stops: [
              [0, "#fff8e1"],
              [1, "#ffd27a"],
            ],
          }),
          effects: [shadow({ color: "#1a0838", opacity: 0.55, offset: [10, 12], blur: 8 })],
        },
        "SALT &",
      ),
      text(
        {
          font: geist,
          size: 196,
          weight: 600,
          at: [58, 440],
          anchor: "baseline-left",
          fill: linear({
            angle: 90,
            stops: [
              [0, "#fff8e1"],
              [1, "#ffd27a"],
            ],
          }),
          effects: [shadow({ color: "#1a0838", opacity: 0.55, offset: [10, 12], blur: 8 })],
        },
        "SUMMIT",
      ),
      text(
        { font: geist, size: 24, at: [66, 490], anchor: "baseline-left", fill: CREAM },
        run({ letterSpacing: 7 }, "A FESTIVAL OF SEA, STONE AND LIGHT"),
      ),

      shape({
        geometry: line([60, 1116], [WIDTH - 60, 1116]),
        stroke: { paint: "#ffc978", width: 2 },
      }),
      text(
        {
          font: geist,
          size: 62,
          weight: 600,
          at: [60, 1180],
          anchor: "baseline-left",
          fill: CREAM,
        },
        "21–23 AUGUST",
      ),
      text(
        {
          font: geist,
          size: 20,
          at: [WIDTH - 60, 1146],
          anchor: "baseline-right",
          fill: "#ffc978",
        },
        "LOFOTEN, NORWAY",
      ),
      text(
        { font: geist, size: 18, at: [WIDTH - 60, 1178], anchor: "baseline-right", fill: CREAM },
        "THREE NIGHTS ON THE HARBOUR",
      ),
      text(
        { font: mono, size: 12, at: [60, 1212], anchor: "baseline-left", fill: "#c9cbff" },
        "THE TIDELINES  /  MARIT VOSS  /  SLOW BEAMS  /  HALDEN PARK  /  NORTHBOUND  /  OLE & THE KELP",
      ),
      text(
        {
          font: mono,
          size: 6,
          at: [60, 1232],
          anchor: "top-left",
          width: 780,
          lineHeight: 1.5,
          fill: "#9aa0d6",
        },
        "Poster illustration and lettering by the Salt & Summit studio, set in Geist and JetBrains Mono. Printed in Svolvaer on 120 gsm uncoated stock with vegetable-based inks. Photography courtesy of the Lofoten Harbour Authority. Tickets are non-refundable but transferable up to 48 hours before the gates open. Under-16s must be accompanied. No glass, no drones. (c) 2026 Salt & Summit Festival AS, org. no. 931 204 556. Line-up subject to the weather.",
      ),
    ]),
);
