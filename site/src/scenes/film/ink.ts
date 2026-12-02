import { mix } from "svjeez";
import type { Token } from "svjeez";
import { theme as palette } from "../../../../examples/colors";
import { opposite } from "../../palettes";
import { geist, mono } from "../../../../examples/fonts/faces";

export { geist, mono };
export const fonts = { sans: geist, mono };

// One signal color for the traveled rail, its stations, and their small labels.
const inks = (swatch: (token: Token) => Token, oppositePaper: Token) => ({
  paper: swatch(palette.background),
  type: swatch(palette.text),
  muted: mix(swatch(palette.muted), oppositePaper, 0.15),
  rail: mix(swatch(palette.border), swatch(palette.background), 0.3),
  onRail: oppositePaper,
  signal: mix(swatch(palette.green), oppositePaper, 0.3),
});

export const theme = inks((token) => token, opposite(palette.background));
export const reverse = inks(opposite, palette.background);
export type Inks = typeof theme;
