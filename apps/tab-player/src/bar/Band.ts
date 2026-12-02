import type { Html } from "@effect/ui/html";
import { Number as Num } from "effect";
import { BAND_PRESETS, bandOf, sameBand } from "../audio/settings.ts";
import type { Band } from "../../model/sound.ts";
import { TabPlayerMessage } from "../app/state.ts";
import type { TabPlayerModel } from "../app/state.ts";
import { stepOf } from "../ui/keys.ts";

type H = Html.H<TabPlayerMessage>;

const COMPS = [
  ["pad", "Pad"],
  ["swing", "Swing"],
  ["bossa", "Bossa"],
  ["ballad", "Ballad"],
] as const;
const BASSES = [
  ["roots", "Roots"],
  ["walking", "Walking"],
  ["two-feel", "Two-feel"],
] as const;
const DRUMS = [
  ["off", "Off"],
  ["swing", "Swing"],
  ["bossa", "Bossa"],
  ["brushes", "Brushes"],
] as const;

/** The band's controls: presets, then how the chords, the bass and the drums play, and the swing. */
export const BandSection = (h: H, model: TabPlayerModel) => {
  const band = bandOf(model.sound);
  const percent = Math.round(band.swing * 100);
  const choose = (patch: Partial<Band>) =>
    TabPlayerMessage.ChangedBand({ band: { ...band, ...patch } });
  const nudge = (by: number) =>
    choose({ swing: Num.clamp(band.swing + by, { minimum: 0, maximum: 1 }) });

  const Choice = <K extends "comp" | "bass" | "drums">(
    key: K,
    label: string,
    options: ReadonlyArray<readonly [Band[K], string]>,
  ) =>
    h.div
      .class("band-row")
      .key(key)
      .children(
        h.span.class("muted").children(label),
        h.div
          .class("seg")
          .attrs({
            role: "group",
            "aria-label": label,
            style: `grid-template-columns: repeat(${options.length}, 1fr)`,
          })
          .children(
            options.map(([value, text]) =>
              h.button
                .class("seg-item")
                .key(value)
                .attrs({ type: "button", "aria-pressed": String(band[key] === value) })
                .on("click", choose({ [key]: value }))
                .children(text),
            ),
          ),
      );

  return h.div.class("backing-band").children(
    h.div
      .class("seg band-presets")
      .attrs({ role: "group", "aria-label": "Band" })
      .children(
        BAND_PRESETS.map((preset) =>
          h.button
            .class("seg-item")
            .key(preset.id)
            .attrs({
              type: "button",
              "aria-pressed": String(sameBand(band, preset.band)),
              title: preset.label,
            })
            .on("click", TabPlayerMessage.ChangedBand({ band: preset.band }))
            .children(preset.label),
        ),
      ),
    Choice("comp", "Chords", COMPS),
    Choice("bass", "Bass", BASSES),
    Choice("drums", "Drums", DRUMS),
    h.div
      .class("band-row")
      .key("swing")
      .children(
        h.span.class("muted").children("Swing"),
        h.div.class("band-swing").children(
          h.input
            .class("slider")
            .attrs({
              type: "range",
              "aria-label": "Swing",
              title: "0 is straight, 67 is triplet swing",
              min: "0",
              max: "100",
              step: "1",
              style: `--share: ${percent}%`,
            })
            .value(String(percent))
            .on("input", ({ value }) => choose({ swing: Number(value) / 100 }))
            .on(
              "keydown",
              ({ key, shift }) =>
                stepOf(key) === 0 ? undefined : nudge(stepOf(key) * (shift ? 0.1 : 0.01)),
              { preventDefault: true },
            ),
          h.span.class("val", "muted").children(String(percent)),
        ),
      ),
  );
};
