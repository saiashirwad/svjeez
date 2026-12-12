import {
  circle,
  ease,
  ellipse,
  group,
  line,
  linear,
  path,
  polygon,
  scene,
  shape,
  span,
  track,
} from "svjeez";
import type { Vec } from "svjeez";

const ink = "#161735";
const silk = "#FFF4C6";
const gold = "#FFCB54";
const sea = "#343775";
const sky = linear({ from: [0, 0], to: [0, 360], stops: ["#161C4A", "#4E4899", "#EA899F"] });
const tug = track(0)
  .to(1, span(1.6, 1.3), { curve: ease.pop })
  .to(0, span(4.1, 1.5), { curve: ease.inOut });
const flick = track(-7)
  .to(8, span(0, 1.5), { curve: ease.inOut })
  .to(-7, span(1.5, 1.5), { curve: ease.inOut })
  .loop(3);
const sparkle = path.parse("M0 -10Q1 -1 8 0Q1 1 0 10Q-1 1 -8 0Q-1 -1 0 -10Z");
const star = polygon(
  [0, -27],
  [8, -10],
  [27, -8],
  [13, 6],
  [17, 25],
  [0, 15],
  [-17, 25],
  [-13, 6],
  [-27, -8],
  [-8, -10],
);
const blink = track<Vec>([1, 1])
  .to([1, 0.08], span(0.55, 0.09))
  .to([1, 1], span(0.76, 0.08))
  .to([1, 0.08], span(3.3, 0.09))
  .to([1, 1], span(3.56, 0.08));

export default scene(
  {
    size: [480, 360],
    duration: 6,
    still: 3,
    title: "Star fishing",
    desc: "A cat perched on a crescent moon reels a smiling star out of an indigo sea. The star slips back between the ripples.",
  },
  (canvas) =>
    group([
      shape({ geometry: canvas.rect, fill: sky }),
      Array.from({ length: 46 }, (_, i) =>
        shape({
          key: "dot" + i,
          geometry: circle(i % 3 === 1 ? 1.9 : 1.1),
          at: [16 + ((i * 137) % 450), 14 + ((i * 43) % 221)],
          fill: silk,
        }),
      ),
      (
        [
          [47, 69],
          [71, 210],
          [209, 36],
          [284, 78],
          [417, 43],
          [393, 195],
          [304, 194],
          [442, 114],
          [250, 227],
        ] as const
      ).map(([x, y], i) =>
        shape({
          key: "twinkle" + i,
          geometry: sparkle,
          at: [x, y],
          fill: i % 2 ? silk : "#FFC6C1",
          origin: "at",
          motion: { scale: flick.map((v) => 0.9 + (i % 2 ? 1 : -1) * v * 0.064) },
        }),
      ),
      shape({
        geometry: path.parse("M0 259Q73 241 121 257T241 258T371 252T480 257V360H0Z"),
        fill: sea,
      }),
      Array.from({ length: 24 }, (_, i) =>
        shape({
          key: "ripple" + i,
          geometry: ellipse(6 + (i % 5) * 5, 2),
          at: [36 + ((i * 137) % 400), 268 + ((i * 41) % 89)],
          fill: i % 3 ? "#675DA7" : "#E194AC",
          motion: { offset: flick.map<Vec>((v) => [i % 2 ? v : -v, 0]) },
        }),
      ),
      [0, 1, 2, 3].map((i) =>
        shape({
          key: "reflection" + i,
          geometry: ellipse(48 - i * 10, 3),
          at: [157 + (i % 2) * 12, 272 + i * 13],
          fill: i % 2 ? "#F2AB83" : "#FFE49B",
          motion: { offset: flick.map<Vec>((v) => [i % 2 ? v : -v, 0]) },
        }),
      ),
      shape({
        geometry: path.parse("M165 33C48 56 53 224 177 239Q254 247 294 164C198 221 94 132 165 33Z"),
        fill: gold,
      }),
      shape({
        geometry: path.parse("M165 33C64 65 66 209 181 226Q251 235 294 164C198 221 94 132 165 33Z"),
        fill: "#FFE79B",
      }),
      shape({ geometry: circle(9), at: [115, 146], fill: "#FFCD68" }),
      shape({ geometry: circle(5), at: [128, 162], fill: "#FFCD68" }),
      group({ at: [176, 170], origin: "at", rotate: flick }, [
        shape({
          geometry: path.parse("M10 -3C-38 8 -15 49 -51 41Q-67 37 -63 23"),
          stroke: { paint: ink, width: 14, cap: "round" },
        }),
        shape({
          geometry: path.parse("M-52 41Q-67 37 -63 23"),
          stroke: { paint: silk, width: 14, cap: "round" },
        }),
      ]),
      shape({
        geometry: path.parse("M166 172Q163 141 188 122L227 121Q247 155 235 181Q195 191 166 172Z"),
        fill: ink,
      }),
      shape({ geometry: path.parse("M207 177Q190 163 209 141Q231 145 226 181Z"), fill: silk }),
      shape({
        geometry: path.parse(
          "M175 97L178 61L200 80Q216 75 228 80L249 58L252 104C264 152 157 146 175 97Z",
        ),
        fill: ink,
      }),
      shape({
        geometry: path.parse("M182 73L195 85L182 91ZM244 71L234 84L246 90Z"),
        fill: "#FF998F",
      }),
      [202, 235].map((x) =>
        group({ key: x, at: [x, 105], origin: "at", motion: { scale: blink } }, [
          shape({ geometry: ellipse(8, 10), fill: silk }),
          shape({ geometry: ellipse(4, 6), at: [3, 2], fill: ink }),
        ]),
      ),
      shape({ geometry: path.parse("M214 115H223L219 120Z"), fill: "#FF9B92" }),
      [-1, 1].map((i) =>
        shape({
          key: "whiskers" + i,
          geometry: path.parse("M0 0L24 -4M0 5L22 9"),
          at: [214 + i * 30, 117],
          origin: "at",
          motion: { scale: [i, 1] },
          stroke: { paint: silk, width: 1.8, cap: "round" },
        }),
      ),
      shape({
        geometry: path.parse("M182 130Q220 145 238 130L237 140Q214 154 182 140Z"),
        fill: "#FF6956",
      }),
      shape({ geometry: circle(6), at: [218, 145], fill: gold }),
      group({ at: [246, 156], origin: "at", rotate: tug.map((v) => -v * 18) }, [
        shape({
          geometry: path.parse("M-19 15Q54 -75 110 -41"),
          stroke: { paint: "#ED9056", width: 6, cap: "round" },
        }),
        group({ at: [110, -41], origin: "at", rotate: tug.map((v) => v * 18) }, [
          shape({
            geometry: line([0, 0], [0, 146]),
            stroke: { paint: silk, width: 1.6 },
            origin: "at",
            motion: { scale: tug.map<Vec>((v) => [1, 1 - 0.48 * v]) },
          }),
          group({ motion: { offset: tug.map<Vec>((v) => [0, 150 - 70 * v]) } }, [
            shape({ geometry: star, fill: gold, origin: "at", rotate: flick }),
            [-6, 6].map((x) =>
              shape({ key: "eye" + x, geometry: ellipse(2, 3), at: [x, 0], fill: ink }),
            ),
            shape({
              geometry: path.parse("M-3 5Q0 9 3 5"),
              stroke: { paint: ink, width: 2, cap: "round" },
            }),
          ]),
        ]),
      ]),
      shape({ geometry: ellipse(12, 9), at: [242, 158], fill: ink }),
      shape({ geometry: path.parse("M294 267Q330 252 361 264T437 266V297H294Z"), fill: sea }),
      shape({
        geometry: path.parse("M302 266Q330 254 361 264T414 270"),
        stroke: { paint: "#A185CE", width: 4, cap: "round" },
      }),
      [-1, 1].map((i) =>
        shape({
          key: "splash" + i,
          geometry: ellipse(3, 7),
          at: [350 + 25 * i, 260],
          fill: silk,
          opacity: track(0).to(1, span(1.6, 0.16)).to(0, span(1.82, 0.4)),
          motion: {
            offset: track<Vec>([0, 0])
              .to([i * 12, -28], span(1.6, 0.3))
              .to([i * 15, 0], span(1.9, 0.4)),
          },
        }),
      ),
    ]),
);
