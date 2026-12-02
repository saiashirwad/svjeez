import { Schema } from "effect";
import { PresetId } from "../audio/settings.ts";
import { Ramp } from "./ramp.ts";

/**
 * A practice item an agent makes: a loop of measures (1-based, inclusive; none loops the whole score), a tempo, a tempo
 * ramp and which sources sound. Left out, the tempo and the sound are the page's own.
 */
export const PracticeArgs = Schema.Struct({
  name: Schema.optionalKey(Schema.String),
  measures: Schema.optionalKey(Schema.Tuple([Schema.Int, Schema.Int])),
  bpm: Schema.optionalKey(Schema.Finite),
  ramp: Schema.optionalKey(Ramp),
  sound: Schema.optionalKey(PresetId),
});
export type PracticeArgs = typeof PracticeArgs.Type;
