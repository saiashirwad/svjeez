import { google } from "@svjeez/fonts";
import { timeline } from "svjeez";

export const cinzel = await google("Cinzel");
export const uncial = await google("Uncial Antiqua");

/** The map inks itself, the camera flies in, follows the road, lingers at the volcano, and flies home. */
export const t = timeline({ inking: 5, approach: 1, journey: 9.5, volcano: 2.7, home: 3.8 });

/** Parchment and inks, the same in light and dark: a map keeps its own paper. */
export const MAP = {
  land: "#F1E5C6",
  sea: "#DCCDA6",
  ink: "#3B2A1A",
  faded: "#7A6142",
  river: "#3F5E6E",
  red: "#9E2B1E",
  ember: "#E0662A",
} as const;
