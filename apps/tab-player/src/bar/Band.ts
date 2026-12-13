import type { Html } from "@effect/ui/html";
import { Number as Num } from "effect";
import { bandOf } from "../audio/settings.ts";
import type { Band } from "../../model/sound.ts";
import { TabPlayerMessage } from "../app/state.ts";
import type { TabPlayerModel } from "../app/state.ts";
import { SelectMenu } from "../ui/SelectMenu.ts";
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

/** The band's controls: how the chords, the bass and the drums play, and the swing. */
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
        SelectMenu(h, {
          key,
          props: {
            label,
            value: band[key],
            items: options.map(([value, text]) => ({ value, label: text })),
          },
          onEmit: {
            Picked: ({ value }) => choose({ [key]: value }),
          },
        }),
      );

  return h.div.class("backing-band").children(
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
