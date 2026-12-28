/**
 * How the page sounds: the mix of the tab, the backing band and the click, and how the band plays. Kept with drills, so
 * it lives in the model next to them; the audio code reads it from here.
 */
import { Schema } from "effect";

/** One sound source in the mix: whether it plays and how loud, from 0 to 1. */
export const Source = Schema.Struct({ on: Schema.Boolean, volume: Schema.Finite });
export type Source = typeof Source.Type;

export const SourceName = Schema.Literals(["tab", "backing", "click"]);
export type SourceName = typeof SourceName.Type;

/** How the chords are played: a held pad, or comping figures. */
export const Comp = Schema.Literals(["pad", "swing", "bossa", "ballad"]);
export type Comp = typeof Comp.Type;

export const BassStyle = Schema.Literals(["roots", "walking", "two-feel"]);
export type BassStyle = typeof BassStyle.Type;

export const Drums = Schema.Literals(["off", "swing", "bossa", "brushes"]);
export type Drums = typeof Drums.Type;

/** The band behind the tab: how the chords, the bass and the drums play, and how far off-beat eighths are delayed. */
export const Band = Schema.Struct({
  comp: Comp,
  bass: BassStyle,
  drums: Drums,
  /** 0 is straight eighths; 0.67 puts the off-beat at the third triplet (triplet swing); 1 is dotted. */
  swing: Schema.Finite,
});
export type Band = typeof Band.Type;

/** What the page plays: the tab's notes, the chords' pad and bass, and a metronome, each mixed on its own. */
export const SoundSettings = Schema.Struct({
  muted: Schema.Boolean,
  tab: Source,
  backing: Source,
  click: Source,
  /** None: the plain pad and root bass. */
  band: Schema.optionalKey(Band),
});
export type SoundSettings = typeof SoundSettings.Type;

export const DEFAULT_SOUND: SoundSettings = {
  muted: false,
  tab: { on: true, volume: 0.8 },
  backing: { on: false, volume: 0.6 },
  click: { on: false, volume: 0.5 },
};
