import { google } from "@svjeez/fonts";
import { tokens } from "svjeez";

/** Step sentences read as prose; labels, amounts and times read as data. */
export const serif = await google.family(
  "Newsreader",
  [{ weight: 400 }, { weight: 600 }, { weight: 400, italic: true }],
  {
    ligatures: false,
  },
);
export const sans = await google.family("Geist", [{ weight: 400 }, { weight: 600 }], {
  ligatures: false,
});

/**
 * One color per kind of token in a step, shared by every variant. Raw ingredients are tomato red,
 * things made by earlier steps are blue, time is a highlighter yellow, techniques teal, cookware graphite.
 */
export const palette = tokens({
  light: {
    background: "#FAFAF8",
    surface: "#F0F1EE",
    rule: "#B9BDB8",
    text: "#17191C",
    muted: "#5F656C",
    verb: "#17191C",
    ingredient: "#C2361B",
    product: "#1E4FB8",
    productFill: "#E3EBFC",
    cookware: "#3F4852",
    time: "#7A5300",
    timeFill: "#FFE27A",
    technique: "#0A7383",
    cue: "#4E5761",
  },
  dark: {
    background: "#111214",
    surface: "#1B1D20",
    rule: "#4A4F56",
    text: "#ECEDEE",
    muted: "#A2A8AF",
    verb: "#FFFFFF",
    ingredient: "#FF8A6E",
    product: "#8DB4FF",
    productFill: "#1A2A48",
    cookware: "#BAC2CB",
    time: "#FFD94D",
    timeFill: "#4A3B00",
    technique: "#4FD3C8",
    cue: "#B4BCC4",
  },
});
