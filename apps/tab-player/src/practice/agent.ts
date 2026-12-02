import { parse } from "@svjeez/tab";
import { Result } from "effect";
import { withPreset } from "../audio/settings.ts";
import type { SoundSettings } from "../audio/settings.ts";
import { EditRefused, fromTab } from "../doc/errors.ts";
import type { EditError } from "../doc/errors.ts";
import { BASE_BPM } from "../doc/score.ts";
import type { PracticeArgs } from "./args.ts";
import { autoName } from "./model.ts";
import type { Item } from "./model.ts";
import { parseRamp } from "./ramp.ts";

/** What an agent's practice command needs of the page: the score, how it sounds and its speed against the tab's. */
export interface PracticeContext {
  readonly doc: { readonly score: string };
  readonly sound: SoundSettings;
  readonly rate: number;
}

/** The item an agent's command makes, or why it can't: a measure the score doesn't have, a ramp that never gets there. */
export const practiceItem = (
  { doc, sound, rate }: PracticeContext,
  args: PracticeArgs,
): Result.Result<Item, EditError> => {
  return fromTab(() => parse(doc.score).measures.length).pipe(
    Result.flatMap((count) => {
      const [first, last] = args.measures ?? [1, count];

      if (first < 1 || last < first || last > count) {
        return Result.fail(
          new EditRefused({
            message: `The score has ${count} measures; ${first} to ${last} is not a stretch of them.`,
          }),
        );
      }
      if (
        args.ramp &&
        parseRamp({
          start: String(args.ramp.start),
          step: String(args.ramp.step),
          every: String(args.ramp.every),
          max: String(args.ramp.max),
        }) === undefined
      ) {
        return Result.fail(
          new EditRefused({
            message:
              "A ramp needs start and max between 30 and 240 bpm, a step other than 0 that gets from one to the other, and every 1 or more passes.",
          }),
        );
      }
      const bpm = args.bpm ?? args.ramp?.start ?? Math.round(BASE_BPM * rate);

      if (bpm < 30 || bpm > 240) {
        return Result.fail(new EditRefused({ message: "The tempo is between 30 and 240 bpm." }));
      }
      const loop =
        args.measures === undefined
          ? null
          : ({ unit: "measures", from: first - 1, to: last - 1 } as const);

      return Result.succeed({
        id: crypto.randomUUID(),
        name: args.name?.trim() || autoName(loop),
        loop,
        bpm,
        sound: args.sound ? withPreset(sound, args.sound) : sound,
        ramp: args.ramp ?? null,
        created: Date.now(),
      });
    }),
  );
};
