import { ease, enter, exit, group, span, text, track } from "svjeez";
import type { Anim, Span, Vec } from "svjeez";
import { mono, theme } from "./ink";
import type { Inks } from "./ink";

const command = "$ svjeez svg release.ts --out ";
const tag = '<img src="';
const filename = "release.svg";
const size = 34;
const lettering = { font: "mono", size, anchor: "baseline-left" } as const;
const at: Vec = [84, 596];
const filenameAt = (prefix: string): Vec => [at[0] + mono.measure(prefix, size), at[1]];

const markup = (ink: Inks) =>
  group([
    text({ ...lettering, size: 22, at: [at[0], at[1] - 54], fill: ink.muted }, "README.md"),
    text({ ...lettering, at, fill: ink.muted }, tag),
    text({ ...lettering, at: filenameAt(tag + filename), fill: ink.muted }, '">'),
  ]);

const output = (ink: Inks, position: Anim<Vec>) =>
  text({ ...lettering, at: position, fill: ink.signal }, filename);

export const embedded = (ink: Inks) => group([markup(ink), output(ink, filenameAt(tag))]);

/** Keep the compiler's actual output filename on screen as it becomes the image source. */
export const publish = (build: Span, place: Span) => {
  const uncover = span(place.end - 0.1, 0.25);
  return group({ motion: enter(build) }, [
    text(
      { ...lettering, at, fill: theme.type, motion: exit(span(place.start - 0.22, 0.2)) },
      command,
    ),
    output(
      theme,
      track<Vec>(filenameAt(command)).to(filenameAt(tag), place, { curve: ease.inOut }),
    ),
    group({ motion: enter(uncover) }, markup(theme)),
  ]);
};
