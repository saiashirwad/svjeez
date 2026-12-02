import { lettering, handwrite } from "@svjeez/fonts/handwriting";
import { arrow, group, ease, scene, span, tokens, track } from "svjeez";
import { hand } from "./cue";

const W = 160;
const H = 76;
const DELAY = 1.9;
const SHIFT = 56;

const page = tokens({
  light: { ink: "#1c1c1f" },
  dark: { ink: "#f4f4f5" },
});

/** `size` handwritten with an arrow back at the card on its left: the lead scene's size, written into the gallery. */
export const note = (size: string) => {
  const { end } = handwrite(hand, size, { width: 104, y: 40, from: DELAY });
  const drawn = span(end + 0.12, 0.48);

  return scene(
    {
      size: [W, H],
      duration: drawn.end + 0.3,
      title: size,
      desc: `${size}, handwritten, with an arrow pointing left.`,
      theme: page,
      still: drawn.end + 0.3,
      loop: false,
    },
    () =>
      group([
        group(
          { at: [SHIFT, 0], anchor: "top-left" },
          lettering({ font: hand, text: size, width: 104, y: 40, from: DELAY, ink: page.ink }),
        ),
        arrow({
          from: [60, 34],
          to: [8, 62],
          bend: 0.25,
          head: 9,
          stroke: { paint: page.ink, width: 3.4, cap: "round", join: "round" },
          draw: track(0).to(1, drawn, { curve: ease.linear }),
        }),
      ]),
  );
};
