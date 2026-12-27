import { google } from "@svjeez/fonts";
import {
  circle,
  ease,
  enter,
  exit,
  group,
  line,
  moved,
  path,
  rect,
  run,
  scene,
  shape,
  span,
  text,
  track,
} from "svjeez";
import type { Vec } from "svjeez";
import { pattern } from "svjeez/fx";

const blackletter = await google("UnifrakturMaguntia");
const fat = await google("Abril Fatface");
const body = await google("Lusitana");

const D = 9;

const PAPER = "#F2ECDD";
const SHADE = "#E4DCC8";
const INK = "#1C1A16";
const SOFT = "#5B5548";

const LEFT = 64;
const RIGHT = 1216;
const BOTTOM = 656;

/** The page has five columns: the story fills four, the moon and its crew the fifth. */
const GUTTER = 22;
const COLUMN = (RIGHT - LEFT - 4 * GUTTER) / 5;
const columnX = (i: number) => LEFT + i * (COLUMN + GUTTER);
const STORY = columnX(4) - GUTTER - LEFT;
const PICTURE = { x: columnX(4), y: 198 };

const NAME = "The Daily Chronicle";
const masthead = blackletter.path(NAME, {
  size: 64,
  x: 640 - blackletter.measure(NAME, 64) / 2,
  y: 132,
});

const NEWS = "ASTRONAUTS LAND ON THE MOON";
const headline = fat.path(NEWS, { size: STORY / fat.measure(NEWS, 1), x: LEFT, y: 252 });

const ARTICLE = `
HOUSTON, July 20 - Two American astronauts landed on the Moon today and walked on its surface, eight years after President Kennedy set the goal. The lunar module Eagle touched down in the Sea of Tranquility at 4:17 p.m. Eastern time.

"Houston, Tranquility Base here," Neil Armstrong reported. "The Eagle has landed." Mission control, which had held its breath through the last minutes of the descent, replied that it was breathing again.

At 10:56 p.m. Armstrong, the 38-year-old commander, stepped onto the surface. "That's one small step for man," he said, "one giant leap for mankind." Edwin Aldrin, 39, followed about twenty minutes later and called the view "magnificent desolation."

The two men spent about two and a half hours outside. They planted an American flag, set up a seismometer and a laser reflector, and gathered about 47 pounds of lunar rock and soil. A plaque left on the lander reads: "We came in peace for all mankind."

President Nixon spoke with the astronauts by radio-telephone from the White House. He called it the most historic telephone call ever made from there.

The landing was not without trouble. Computer alarms sounded during the descent, and Armstrong took manual control to steer past a field of boulders.

Michael Collins, 38, orbited the Moon alone aboard the command module Columbia while his crewmates were on the surface.

The flight began on July 16 with the launch of a Saturn V rocket from Cape Kennedy, Fla., and reached the Moon on the fourth day. An estimated 600 million people watched the first steps on television.

The astronauts are to lift off from the Moon later today and return to Earth for a splashdown in the Pacific on Thursday.

Continued on page A2.
`;

const SIZE = 14;
const LEADING = 21.5;
const INDENT = 1.2 * SIZE;

/** Breaks a paragraph into lines, and finds how far each word space stretches to bring both edges of a line flush. */
const justified = (paragraph: string) => {
  const rows: Array<Array<string>> = [];

  for (const word of paragraph.split(" ")) {
    const row = rows.at(-1);
    const room = COLUMN - (rows.length === 1 ? INDENT : 0);

    if (row && body.measure([...row, word].join(" "), SIZE) <= room) {
      row.push(word);
    } else {
      rows.push([word]);
    }
  }

  return rows.map((words, i) => {
    const indent = i === 0 ? INDENT : 0;
    const slack = COLUMN - indent - body.measure(words.join(" "), SIZE);

    return { words, indent, stretch: i === rows.length - 1 ? 0 : slack / (words.length - 1) };
  });
};

const lines = ARTICLE.trim().split("\n\n").flatMap(justified);
const PER_COLUMN = Math.ceil(lines.length / 4);

const MOON: Vec = [PICTURE.x + COLUMN / 2, PICTURE.y + COLUMN / 2];
const RADIUS = COLUMN / 2 - 20;
const disc = moved(circle(RADIUS), MOON);

const halftone = pattern({
  size: [5, 5],
  rotate: 45,
  tile: shape({ geometry: circle(1.55), at: [2.5, 2.5], fill: INK }),
});

export default scene(
  {
    fonts: { sans: body },
    size: [1280, 720],
    duration: D,
    title: "Newspaper front page",
    desc: "A newspaper front page sets itself: the masthead draws on, the headline drops in, and four justified columns fill with text.",
    still: D - 1,
  },
  (canvas) => [
    shape({ geometry: canvas.rect, fill: PAPER }),
    group({ motion: exit(span(D - 0.6, 0.6), { curve: ease.in }) }, [
      [
        { y: 64, right: RIGHT, width: 0.75, start: 0.1 },
        { y: 146, right: RIGHT, width: 2.5, start: 0.3 },
        { y: 152, right: RIGHT, width: 0.75, start: 0.4 },
        { y: 186, right: RIGHT, width: 0.75, start: 0.5 },
        { y: 302, right: LEFT + STORY, width: 0.75, start: 2.2 },
      ].map(({ y, right, width, start }) =>
        shape({
          geometry: line([LEFT, y], [right, y]),
          stroke: { paint: INK, width },
          draw: track(0).to(1, span(start, 0.6), { curve: ease.inOut }),
        }),
      ),
      [
        { column: 1, top: 320, start: 2.6 },
        { column: 2, top: 320, start: 2.7 },
        { column: 3, top: 320, start: 2.8 },
        { column: 4, top: PICTURE.y, start: 2.4 },
      ].map(({ column, top, start }) =>
        shape({
          geometry: line([0, top], [0, BOTTOM]),
          at: [columnX(column) - GUTTER / 2, 0],
          stroke: { paint: INK, width: 0.5 },
          draw: track(0).to(1, span(start, 0.8)),
        }),
      ),
      masthead.glyphs.map(
        ({ d }, i) =>
          d &&
          shape({
            geometry: path.parse(d),
            stroke: { paint: INK, width: 1.1 },
            draw: track(0).to(1, span(0.2 + i * 0.07, 0.9), { curve: ease.inOut }),
            fill: INK,
            fillOpacity: track(0).to(1, span(0.8 + i * 0.07, 0.5)),
          }),
      ),
      group({ motion: enter(span(0.9, 0.5)) }, [
        text({ size: 12, at: [640, 176], anchor: "baseline", fill: SOFT }, "MONDAY, JULY 21, 1969"),
        text({ size: 12, at: [RIGHT, 176], anchor: "baseline-right", fill: SOFT }, "TEN CENTS"),
      ]),
      headline.glyphs.map(
        ({ d }, i) =>
          d &&
          shape({
            geometry: path.parse(d),
            fill: INK,
            motion: enter(span(1.3 + i * 0.04, 0.45), { from: { offset: [0, -16] } }),
          }),
      ),
      text(
        {
          size: 15,
          at: [LEFT + STORY / 2, 286],
          anchor: "baseline",
          fill: SOFT,
          motion: enter(span(2.3, 0.6), { from: { offset: [0, 6] } }),
        },
        "Armstrong and Aldrin spend two and a half hours on the surface; Collins waits in orbit.",
      ),
      lines.map(({ words, indent, stretch }, i) =>
        text(
          {
            size: SIZE,
            at: [columnX(Math.floor(i / PER_COLUMN)) + indent, 328 + (i % PER_COLUMN) * LEADING],
            fill: INK,
            motion: enter(span(2.4 + i * 0.025, 0.25)),
          },
          words.flatMap((word, j) => [j > 0 && run({ letterSpacing: stretch }, " "), word]),
        ),
      ),
      group({ motion: enter(span(2.8, 0.6)) }, [
        shape({
          geometry: rect(COLUMN, COLUMN),
          at: [PICTURE.x, PICTURE.y],
          fill: SHADE,
          stroke: { paint: INK, width: 0.75 },
        }),
        group({ motion: enter(span(2.9, 0.8), { from: { scale: 0.8 } }) }, [
          shape({ geometry: disc, fill: [PAPER, halftone] }),
          shape({
            geometry: moved(circle(1.05 * RADIUS), [MOON[0] + 0.55 * RADIUS, MOON[1]]),
            clip: disc,
            fill: SHADE,
            opacity: 0.9,
          }),
          shape({ geometry: disc, stroke: { paint: INK, width: 0.75 } }),
        ]),
      ]),
      group({ motion: enter(span(3.3, 0.6)) }, [
        shape({
          geometry: path.parse(fat.path("The crew", { size: 17, x: PICTURE.x, y: 450.8 }).d),
          fill: INK,
        }),
        [
          { name: "Neil Armstrong, 38", role: "Commander" },
          { name: "Edwin Aldrin, 39", role: "Lunar module pilot" },
          { name: "Michael Collins, 38", role: "Command module pilot" },
        ].map(({ name, role }, i) => [
          text({ size: 14, at: [PICTURE.x, 480.8 + i * 44], fill: INK }, name),
          text({ size: 13, at: [PICTURE.x, 498.8 + i * 44], fill: SOFT }, role),
        ]),
      ]),
    ]),
  ],
);
