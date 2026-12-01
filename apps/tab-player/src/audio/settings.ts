import { Schema } from "effect";

/** One sound source in the mix: whether it plays and how loud, from 0 to 1. */
export const Source = Schema.Struct({ on: Schema.Boolean, volume: Schema.Finite });
export type Source = typeof Source.Type;

export const SourceName = Schema.Literals(["tab", "backing", "click"]);
export type SourceName = typeof SourceName.Type;

/** What the page plays: the tab's notes, the chords' pad and bass, and a metronome, each mixed on its own. */
export const SoundSettings = Schema.Struct({
  muted: Schema.Boolean,
  tab: Source,
  backing: Source,
  click: Source,
});
export type SoundSettings = typeof SoundSettings.Type;

export const DEFAULT_SOUND: SoundSettings = {
  muted: false,
  tab: { on: true, volume: 0.8 },
  backing: { on: false, volume: 0.6 },
  click: { on: false, volume: 0.5 },
};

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
    muted: false,
    tab: { ...sound.tab, on: preset.tab },
    backing: { ...sound.backing, on: preset.backing },
    click: { ...sound.click, on: preset.click },
  };
};

/** Whether anything would be heard: not muted, and a source on that isn't turned all the way down. */
export const audible = (sound: SoundSettings): boolean =>
  !sound.muted && [sound.tab, sound.backing, sound.click].some((s) => s.on && s.volume > 0);
