import { ogScene } from "@svjeez/og";
import { align, group, text } from "svjeez";
import { geist } from "@examples/fonts/faces";
import { theme } from "@examples/theme";
import { backdrop, copy, mascot, timeline } from "../og/kit";

export default ogScene(
  {
    theme,
    title: "Page not found",
    desc: "svjeez link preview: a lost light bulb mascot above a timeline with a missing frame.",
  },
  () =>
    group([
      backdrop(),
      text(
        {
          font: geist,
          weight: 600,
          size: 300,
          at: [905, 262],
          anchor: "center",
          fill: theme.raised,
          opacity: 0.7,
        },
        "404",
      ),
      mascot({
        at: [870, 425],
        size: 190,
        pose: {
          tilt: 72,
          stretch: [1.05, 0.95],
          look: [5, -6],
          feet: { left: [0, -6], right: [4, -2] },
        },
      }),
      text(
        {
          font: geist,
          weight: 600,
          size: 60,
          at: [1010, 330],
          anchor: "center",
          fill: theme.yellow,
          rotate: 14,
        },
        "?",
      ),
      text(
        {
          font: geist,
          weight: 600,
          size: 38,
          at: [1055, 375],
          anchor: "center",
          fill: theme.yellow,
          rotate: -10,
          opacity: 0.7,
        },
        "?",
      ),
      timeline({ active: -1, missing: 2 }),
      align(
        { place: "left", inset: 80 },
        copy({
          title: "Page not found",
          text: "This frame is not on the timeline. Head back to svjeez.",
          note: "404 · svjeez",
        }),
      ),
    ]),
);
