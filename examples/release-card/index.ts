import { google } from "@svjeez/fonts";
import {
  align,
  center,
  circle,
  ease,
  enter,
  exit,
  group,
  rect,
  scene,
  shape,
  span,
  text,
} from "svjeez";
import type { Span } from "svjeez";
import { defaults, param } from "svjeez/params";
import { geist } from "../fonts/faces";
import { theme } from "../theme";

export const params = {
  version: param.text("0.8.0", { maxLength: 12 }),
  title: param.text("Every scene is a template", { maxLength: 68 }),
  highlights: param.list(
    param.text("", { maxLength: 60 }),
    [
      "Text and list params, checked against the schema",
      "--params data.json on svg, frames, video and check",
      "svjeez dev ships in the CLI, with a scrubber",
    ],
    { min: 1, max: 5 },
  ),
};

const mono = await google("JetBrains Mono", { weight: 600, ligatures: false });

const WIDTH = 864;
const PAD = 48;
const INNER = WIDTH - 2 * PAD;

const rise = (when: Span) => enter(when, { from: { offset: [0, 8] } });

export default ({ version, title, highlights } = defaults(params)) => {
  const lines = geist.face(600).measure(title, 44) > INNER ? 2 : 1;
  const first = 180 + lines * 50;
  // Past five lines of text the highlights close up, so the tallest card still clears the canvas's edges.
  const pitch = lines + highlights.length > 5 ? 41 : 54;
  const height = first + (highlights.length - 1) * pitch + PAD;

  return scene(
    {
      fonts: { sans: geist, mono },
      size: [960, 540],
      duration: 8,
      title: `svjeez ${version}: ${title}`,
      desc: `A release card for version ${version}, titled "${title}". Its highlights rise in one by one: ${highlights.join("; ")}.`,
      theme,
      still: 5,
    },
    (canvas) => [
      shape({ geometry: canvas.rect, fill: theme.background }),
      align(
        { place: "center", motion: exit(span(6.6, 1), { curve: ease.inOut }) },
        group([
          shape({
            geometry: rect(WIDTH, height, { radius: 8 }),
            fill: theme.surface,
            stroke: { paint: theme.border, width: 1.5 },
            motion: enter(span(0.2, 0.6), { from: { scale: 0.98 } }),
          }),
          center(
            {
              at: [PAD, PAD],
              height: 32,
              padding: [14, 0],
              radius: 16,
              fill: theme.blue,
              motion: rise(span(0.6, 0.5)),
            },
            text({ font: "mono", size: 18, fill: theme.background }, `v${version}`),
          ),
          text(
            {
              weight: 600,
              size: 44,
              fit: { width: INNER, lines: 2 },
              balance: true,
              lineHeight: 1.15,
              at: [PAD, 160],
              fill: theme.text,
              motion: rise(span(0.9, 0.6)),
            },
            title,
          ),
          shape({
            geometry: rect(INNER, 1),
            at: [PAD, first - 36],
            fill: theme.raised,
            motion: enter(span(1.1, 0.4)),
          }),
          highlights.map((highlight, i) =>
            group({ at: [PAD, first + i * pitch], motion: rise(span(1.6 + i * 0.18, 0.5)) }, [
              shape({ geometry: circle(5), at: [6, -8], fill: theme.blue }),
              text(
                { size: 24, fit: { width: INNER - 26 }, at: [26, 0], fill: theme.text },
                highlight,
              ),
            ]),
          ),
        ]),
      ),
    ],
  );
};
