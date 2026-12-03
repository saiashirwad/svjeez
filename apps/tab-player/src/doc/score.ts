/** Tuning presets, highest string first. */
export const TUNINGS: ReadonlyArray<{
  readonly name: string;
  /** The label in the bar. */
  readonly short: string;
  readonly notes: string;
}> = [
  { name: "Standard", short: "E std", notes: "E B G D A E" },
  { name: "All fourths", short: "4ths", notes: "F C G D A E" },
  { name: "Drop D", short: "Drop D", notes: "E B G D A D" },
  { name: "Half step down", short: "½ down", notes: "Eb Bb Gb Db Ab Eb" },
  { name: "DADGAD", short: "DADGAD", notes: "D A G D A D" },
  { name: "Open G", short: "Open G", notes: "D B G D G D" },
  { name: "7-string", short: "7-str", notes: "E B G D A E B" },
  { name: "Bass", short: "Bass", notes: "G D A E" },
];

/** A chord symbol as text: △ for maj, ♭ and ♯ for b and #. No other part of a symbol has a b. */
export const chordText = (symbol: string): string =>
  symbol.replace("maj", "△").replaceAll("b", "♭").replaceAll("#", "♯");

export const words = (text: string): Array<string> => text.split(/\s+/).filter(Boolean);

export const clock = (seconds: number): string => {
  const whole = Math.floor(seconds / 60);
  const rest = (seconds - whole * 60).toFixed(1).padStart(4, "0");

  return `${whole}:${rest}`;
};
