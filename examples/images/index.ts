import {
  adjust,
  alpha,
  ease,
  enter,
  exit,
  group,
  mix,
  moved,
  picture,
  rect,
  scene,
  shadow,
  shape,
  span,
  text,
  track,
} from "svjeez";
import { geist } from "../fonts/faces";
import { theme } from "../theme";

const SIZE = 168;
const GAP = 64;
const WIDE = 2 * SIZE + GAP;
const square = { width: SIZE, height: SIZE };

const emblem = await picture.load(new URL("./emblem.svg", import.meta.url));
const hills = await picture.load(new URL("./hills.jpg", import.meta.url));

// One size for every tile, the one the pan needs, so the SVG stores the photo once.
const photo = { ...hills, width: WIDE, height: 250 };

const bleed = moved(rect(SIZE + 8, SIZE + 8), [-4, -4]);

const tiles = [
  {
    label: "Cover",
    tint: theme.blue,
    art: picture({ src: photo, ...square, fit: "cover" }),
  },
  {
    label: "Contain",
    tint: theme.orange,
    art: picture({ src: photo, ...square, fit: "contain" }),
  },
  {
    label: "Fill",
    tint: theme.magenta,
    // At a zoom of exactly 1, this tile would embed a second copy at its own size.
    art: picture({ src: photo, ...square, fit: "fill", zoom: 1.00001 }),
  },
  {
    label: "Rounded with shadow",
    tint: theme.blue,
    art: picture({
      src: emblem,
      ...square,
      clip: rect(SIZE, SIZE, { radius: 24 }),
      effects: [shadow({ color: "#000000", offset: [0, 6], blur: 7, opacity: 0.6 })],
    }),
  },
  {
    label: "Duotone",
    tint: theme.orange,
    // Together the two flat colors turn black into #5EA0FF, white into #FFD60A and each gray into their mix.
    // They run past the tile, so its edge is antialiased once, by the clip.
    art: group({ clip: rect(SIZE, SIZE) }, [
      picture({ src: photo, ...square, effects: [adjust({ saturate: 0 })] }),
      shape({ geometry: bleed, fill: "#004DFF", blend: "exclusion" }),
      shape({ geometry: bleed, fill: "#5E770A", blend: "screen" }),
    ]),
  },
  {
    label: "Grayscale",
    tint: theme.magenta,
    art: picture({ src: photo, ...square, effects: [adjust({ saturate: 0 })] }),
  },
  {
    label: "Slow pan and zoom",
    tint: theme.blue,
    width: WIDE,
    art: picture({
      src: photo,
      width: WIDE,
      height: SIZE,
      focus: [0.67, 0.5],
      zoom: track([
        [0.5, 1],
        [4.2, 1.35, ease.inOut],
        [7.9, 1, ease.inOut],
      ]),
      clip: rect(WIDE, SIZE, { radius: 8 }),
    }),
  },
];

export default scene(
  {
    fonts: { sans: geist },
    size: [960, 540],
    duration: 10,
    title: "Image treatments",
    desc: "A landscape image in three fit modes, an SVG badge with rounded corners and a shadow, duotone and grayscale treatments, and a slow pan and zoom inside a fixed frame.",
    theme,
    still: 8.5,
  },
  (canvas) =>
    group([
      shape({ geometry: canvas.rect, fill: theme.background }),
      group(
        { motion: exit(span(9.4, 0.6), { curve: ease.in }) },
        tiles.map(({ label, tint, art, width = SIZE }, i) =>
          group(
            {
              at: [48 + (i % 4) * (SIZE + GAP), 64 + Math.floor(i / 4) * (SIZE + 58)],
              motion: enter(span(0.1 + i * 0.1, 0.5), { from: { offset: [0, 8] } }),
            },
            [
              shape({
                geometry: rect(width, SIZE),
                fill: mix(theme.surface, tint, 0.14),
                stroke: { paint: alpha(tint, 0.5) },
              }),
              art,
              text({ size: 12, at: [0, SIZE + 20], fill: theme.muted }, label),
            ],
          ),
        ),
      ),
    ]),
);
