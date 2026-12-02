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
  /** Absent in what was stored before the band existed. */
  band: Schema.optionalKey(Band),
});
export type SoundSettings = typeof SoundSettings.Type;

export const DEFAULT_SOUND: SoundSettings = {
  muted: false,
  tab: { on: true, volume: 0.8 },
  backing: { on: false, volume: 0.6 },
  click: { on: false, volume: 0.5 },
};

/** A held pad and root bass, no drums, straight: what the backing was before it had styles. */
export const DEFAULT_BAND: Band = { comp: "pad", bass: "roots", drums: "off", swing: 0 };

export const bandOf = (sound: SoundSettings): Band => sound.band ?? DEFAULT_BAND;

/** Ready-made bands for the Sound menu. */
export const BAND_PRESETS: ReadonlyArray<{
  readonly id: string;
  readonly label: string;
  readonly band: Band;
}> = [
  {
    id: "jazz",
    label: "Jazz swing",
    band: { comp: "swing", bass: "walking", drums: "swing", swing: 0.67 },
  },
  {
    id: "bossa",
    label: "Bossa",
    band: { comp: "bossa", bass: "two-feel", drums: "bossa", swing: 0 },
  },
  {
    id: "ballad",
    label: "Ballad",
    band: { comp: "ballad", bass: "roots", drums: "brushes", swing: 0.4 },
  },
  { id: "practice", label: "Practice (minimal)", band: DEFAULT_BAND },
];

export const sameBand = (a: Band, b: Band) =>
  a.comp === b.comp && a.bass === b.bass && a.drums === b.drums && a.swing === b.swing;

export const withSource = (
  sound: SoundSettings,
  name: SourceName,
  patch: Partial<Source>,
): SoundSettings => ({
  ...sound,
  tab: name === "tab" ? { ...sound.tab, ...patch } : sound.tab,
  backing: name === "backing" ? { ...sound.backing, ...patch } : sound.backing,
  click: name === "click" ? { ...sound.click, ...patch } : sound.click,
});

/** Which sources a preset turns on; volumes stay as they are. */
export const PRESETS = [
  { id: "tab", label: "Tab", tab: true, backing: false, click: false },
  { id: "backing", label: "Backing", tab: false, backing: true, click: true },
  { id: "both", label: "Both", tab: true, backing: true, click: false },
] as const;

export const PresetId = Schema.Literals(["tab", "backing", "both"]);
export type PresetId = typeof PresetId.Type;

/** The preset whose sources are the ones on, if any. */
export const presetOf = (sound: SoundSettings) =>
  PRESETS.find(
    (preset) =>
      preset.tab === sound.tab.on &&
      preset.backing === sound.backing.on &&
      preset.click === sound.click.on,
  );

export const withPreset = (sound: SoundSettings, id: PresetId): SoundSettings => {
  const preset = PRESETS.find((candidate) => candidate.id === id) ?? PRESETS[0];

  return {
    ...sound,
    muted: false,
    tab: { ...sound.tab, on: preset.tab },
    backing: { ...sound.backing, on: preset.backing },
    click: { ...sound.click, on: preset.click },
  };
};

/** Whether anything would be heard: not muted, and a source on that isn't turned all the way down. */
export const audible = (sound: SoundSettings): boolean =>
  !sound.muted && [sound.tab, sound.backing, sound.click].some((s) => s.on && s.volume > 0);
