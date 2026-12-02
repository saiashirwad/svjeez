import { font, group, scene, span, text, track } from "svjeez";
import { fontFixture } from "../../../../../fixtures/fonts";

const sans = await font.load(fontFixture("ABeeZee-Regular"));

export default scene({ size: [200, 100], duration: 4, title: "Cue" }, () =>
  group([
    text(
      { key: "first", font: sans, size: 16, fill: "#38BDF8", at: [20, 40], anchor: "top-left" },
      "first label",
    ),
    text(
      {
        key: "caption",
        font: sans,
        size: 16,
        fill: "#F472B6",
        at: [20, 40],
        anchor: "top-left",
        opacity: track(0).set(1, span(0.213)).set(0, span(0.413)),
      },
      "second label",
    ),
  ]),
);
