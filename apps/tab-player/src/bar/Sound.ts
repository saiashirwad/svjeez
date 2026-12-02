import type { Html } from "@effect/ui/html";
import { Popover } from "@effect/ui-kit";
import { Number as Num } from "effect";
import { PRESETS, presetOf } from "../audio/settings.ts";
import type { SourceName } from "../audio/settings.ts";
import { TabPlayerMessage } from "../app/state.ts";
import type { TabPlayerModel } from "../app/state.ts";
import { bindings } from "../stage/bindings.ts";
import { Icon } from "../ui/icons.ts";
import { BandSection } from "./Band.ts";
import { stepOf } from "../ui/keys.ts";

type H = Html.H<TabPlayerMessage>;

const SOURCES: ReadonlyArray<{ readonly name: SourceName; readonly label: string }> = [
  { name: "tab", label: "Tab" },
  { name: "backing", label: "Backing" },
  { name: "click", label: "Click" },
];

/** A source's row: its switch, its name and its volume. */
const Row = (h: H, model: TabPlayerModel, { name, label }: (typeof SOURCES)[number]) => {
  const { on, volume } = model.sound[name];
  const percent = Math.round(volume * 100);
  const nudge = (by: number) =>
    TabPlayerMessage.MovedSoundVolume({
      source: name,
      volume: Num.clamp(volume + by, { minimum: 0, maximum: 1 }),
    });

  return h.div
    .class("mix-row")
    .key(name)
    .children(
      h.button
        .class("switch")
        .attrs({ type: "button", role: "switch", "aria-checked": String(on), "aria-label": label })
        .on("click", TabPlayerMessage.ToggledSoundSource({ source: name })),
      h.span.class(on ? "" : "muted").children(label),
      h.input
        .class("slider")
        .attrs({
          type: "range",
          "aria-label": `${label} volume`,
          min: "0",
          max: "100",
          step: "1",
          disabled: on ? undefined : "",
          style: `--share: ${percent}%`,
        })
        .value(String(percent))
        .on("input", ({ value }) =>
          TabPlayerMessage.MovedSoundVolume({ source: name, volume: Number(value) / 100 }),
        )
        // The arrow keys move the slider here, so the page's own arrow keys (beat stepping) don't also hear them.
        .on(
          "keydown",
          ({ key, shift }) =>
            stepOf(key) === 0 ? undefined : nudge(stepOf(key) * (shift ? 0.1 : 0.01)),
          { preventDefault: true },
        ),
      h.span.class("val", "muted").children(String(percent)),
    );
};

/** What is heard: Tab, Backing and Both presets, and each source's switch and volume, and a mute. */
export const SoundPopover = (h: H, model: TabPlayerModel) => {
  const { sound } = model;
  const preset = presetOf(sound);

  return Popover(h, {
    key: "sound",
    props: { open: model.popup === "sound", align: "end", sideOffset: 8 },
    onEmit: {
      RequestedOpen: () => TabPlayerMessage.RequestedOpenSoundPopover(),
      RequestedClose: () => TabPlayerMessage.RequestedCloseSoundPopover(),
      Settled: () => undefined,
    },
    view: (popover) =>
      h.div.class("popover").children(
        popover
          .trigger({
            element: h.button
              .class("chip")
              .attrs({ type: "button", title: "Sound", "aria-label": "Sound" }),
          })
          .children(
            Icon(h, sound.muted ? "speakerOff" : "speaker"),
            h.span.class("num").children(sound.muted ? "Muted" : (preset?.label ?? "Custom")),
          ),
        popover.portal(h.dialog.class("portal"))?.children(
          popover.positioner(h.div.class("positioner")).children(
            popover.popup(h.div.class("panel").attr("style", "width: 300px")).children(
              h.div
                .class("seg")
                .attrs({ role: "group", "aria-label": "Sound mode" })
                .children(
                  PRESETS.map((option) =>
                    h.button
                      .class("seg-item")
                      .key(option.id)
                      .attrs({
                        type: "button",
                        "aria-pressed": String(!sound.muted && preset?.id === option.id),
                        title:
                          option.id === "backing"
                            ? `Backing and click only (${bindings.hints.practice})`
                            : option.label,
                      })
                      .on("click", TabPlayerMessage.ClickedSoundPreset({ preset: option.id }))
                      .children(option.label),
                  ),
                ),
              h.div.class("mix").children(SOURCES.map((source) => Row(h, model, source))),
              BandSection(h, model),
              h.div.class("mix-row", "mute").children(
                h.button
                  .class("switch")
                  .attrs({
                    type: "button",
                    role: "switch",
                    "aria-checked": String(sound.muted),
                    "aria-label": "Mute",
                  })
                  .on("click", TabPlayerMessage.ToggledSoundMute()),
                h.span.children("Mute"),
              ),
            ),
          ),
        ),
      ),
  });
};
