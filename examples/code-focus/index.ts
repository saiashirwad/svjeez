import { required } from "../required.ts";
import { code, codeLayout, codeTokens, ts } from "@svjeez/code";
import { tomorrow } from "@svjeez/code/palettes";
import { ease, group, rect, scene, sequence, shape, span, text, timeline, track } from "svjeez";
import { mono, theme } from "../theme";

const SIZE: readonly [number, number] = [560, 260];
const [W] = SIZE;
const STEP = 1.6;

const t = timeline({ take: STEP, many: STEP, parse: STEP });

const SRC = `const word = take_while1(isAlpha);
const words = many(word);
parse(words, "hello world");`;

const style = { font: mono, size: 16, lineHeight: 1.6 } as const;

/** The top-center of the code's cells lands at (W / 2, 60): no measuring first. */
const layout = codeLayout(SRC, { ...style, at: [W / 2, 60], anchor: [0.5, 0] });

/** Each step lights a few tokens, keyed `text#occurrence`, and dims the rest. */
const steps = [
  { when: t.take, lit: ["take_while1#0", "isAlpha#0"], caption: "take_while1 reads letters" },
  { when: t.many, lit: ["many#0", "word#1"], caption: "many repeats it" },
  { when: t.parse, lit: ["parse#0", "words#1"], caption: "parse runs it" },
];

const brightness = (key: string) => {
  const at = (i: number) => (required(steps[i]).lit.includes(key) ? 1 : 0.25);

  return steps
    .slice(1)
    .reduce((lane, step, i) => lane.to(at(i + 1), span(step.when.start - 0.2, 0.3)), track(at(0)));
};

const captions = steps.map(({ when, caption }) =>
  sequence({ when }, [
    text(
      {
        size: 13,
        fill: theme.muted,
        at: [W / 2, 180],
        anchor: "center",
        opacity: track(0)
          .to(1, span(0, 0.2))
          .to(0, span(STEP - 0.2, 0.2)),
      },
      caption,
    ),
  ]),
);

export default scene(
  {
    fonts: { sans: mono },
    size: SIZE,
    timeline: t,
    title: "Code, one step at a time",
    desc: "Three lines of parser code sit centered on the stage. Each step lights the tokens it is about, dims the rest, and names them in a caption, while a bar under the captions fills across all three steps.",
    theme,
    loop: false,
  },
  (canvas) =>
    group([
      shape({ geometry: canvas.rect, fill: theme.background }),
      shape({
        geometry: rect(layout.bounds.width, layout.bounds.height),
        at: layout.bounds.at,
        fill: theme.surface,
      }),
      code({
        ...style,
        lang: ts,
        palette: tomorrow,
        at: layout.origin,
        anchor: "top-left",
        by: codeTokens,
        part: ({ key }) => ({ opacity: brightness(key) }),
        source: SRC,
      }),
      captions,
      sequence({ when: span(0, t.end) }, [
        shape({ geometry: rect(W - 80, 4), at: [40, 226], fill: theme.raised }),
        shape({
          geometry: rect(W - 80, 4),
          at: [40, 226],
          fill: theme.blue,
          origin: "at",
          scale: track<[number, number]>([0, 1]).to([1, 1], span(0, t.end), {
            curve: ease.linear,
          }),
        }),
      ]),
    ]),
);
