export { SONG } from "../tab/song.ts";

/** The riff from examples/tab, in the text form `parse()` reads. */
export const RIFF = `q 0/6+2/5+2/4 e 0/6 2/5 s 5/3h 7/3 5/3p 3/3 e 5/2 r |
h. 7/3b q 5/2~ |
3{ e 5/1 8/1 5/1 } 3{ e 7/2 5/2 8/2 } e. 5/3s s 7/3 q 7/3s |
e 9/3 x/5 (5)/3 <12>/2+<12>/3 q -/2 q. 4/4~ e 2/4 |
s 0/6 0/6 3/6 0/6 e 5/5 3/5 q 0/6+2/5+2/4 r |
w 0/6+2/5+2/4+1/3+0/2+0/1 |
`;

/** Tuning presets, highest string first. */
export const TUNINGS: ReadonlyArray<{
  readonly name: string;
  /** The label in the bar. */
  readonly short: string;
  readonly notes: string;
}> = [
  { name: "Standard", short: "E std", notes: "E B G D A E" },
  { name: "Drop D", short: "Drop D", notes: "E B G D A D" },
  { name: "Half step down", short: "½ down", notes: "Eb Bb Gb Db Ab Eb" },
  { name: "DADGAD", short: "DADGAD", notes: "D A G D A D" },
  { name: "Open G", short: "Open G", notes: "D B G D G D" },
  { name: "7-string", short: "7-str", notes: "E B G D A E B" },
  { name: "Bass", short: "Bass", notes: "G D A E" },
];

export const BASE_BPM = 100;

export const words = (text: string): Array<string> => text.split(/\s+/).filter(Boolean);

export const clock = (seconds: number): string => {
  const whole = Math.floor(seconds / 60);
  const rest = (seconds - whole * 60).toFixed(1).padStart(4, "0");

  return `${whole}:${rest}`;
};
