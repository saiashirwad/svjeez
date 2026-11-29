import type { Html } from "@effect/ui/html";
import type { Timeline } from "@svjeez/tab";
import { Icon } from "../ui/icons.ts";
import type { Look } from "../doc/look.ts";
import { highlighters } from "../registry.ts";
import { measuresOf } from "./SelectionBar.ts";
import { TabPlayerMessage } from "../app/state.ts";
import type { LookSlider, Swatch, TabPlayerModel } from "../app/state.ts";
import { IconButton } from "../ui/IconButton.ts";
import { stepOf } from "../ui/keys.ts";
import { Number as Num } from "effect";

type H = Html.H<TabPlayerMessage>;

interface SliderRow {
  readonly slider: LookSlider;
  readonly label: string;
  readonly min: number;
  readonly max: number;
  readonly step: number;
  readonly value: (look: Look) => number;
  readonly show: (value: number) => string;
}

const ROWS: ReadonlyArray<SliderRow> = [
  {
    slider: "strings",
    label: "Strings",
    min: 0.1,
    max: 1,
    step: 0.05,
    value: (look) => look.style?.["strings"]?.opacity ?? 1,
    show: (value) => value.toFixed(2),
  },
  {
    slider: "bars",
    label: "Barlines",
    min: 0.1,
    max: 1,
    step: 0.05,
    value: (look) => look.style?.["bars"]?.opacity ?? 1,
    show: (value) => value.toFixed(2),
  },
  {
    slider: "rhythm",
    label: "Rhythm",
    min: 0.1,
    max: 1,
    step: 0.05,
    value: (look) => look.style?.["stems"]?.opacity ?? 1,
    show: (value) => value.toFixed(2),
  },
  {
    slider: "measure",
    label: "Measure highlight",
    min: 0,
    max: 0.3,
    step: 0.01,
    value: (look) => look.style?.["measure"]?.opacity ?? 0,
    show: (value) => value.toFixed(2),
  },
  {
    slider: "cursor",
    label: "Cursor width",
    min: 1,
    max: 8,
    step: 1,
    value: (look) => look.style?.["cursor"]?.width ?? 2,
    show: String,
  },
  {
    slider: "selection",
    label: "Selection",
    min: 0.05,
    max: 0.5,
    step: 0.01,
    value: (look) => look.selection?.opacity ?? 0.16,
    show: (value) => value.toFixed(2),
  },
];

/** A thin slider: a 2px track and a 12px accent thumb, over a native range input. */
const Slider = (h: H, row: SliderRow, look: Look) => {
  const value = row.value(look);
  const share = (value - row.min) / (row.max - row.min);

  return h.div.class("look-row").children(
    h.span.class("muted").children(row.label),
    h.input
      .class("slider")
      .attrs({
        type: "range",
        "aria-label": row.label,
        min: String(row.min),
        max: String(row.max),
        step: String(row.step),
        style: `--share: ${share * 100}%`,
      })
      .value(String(value))
      .on("input", ({ value: text }) =>
        TabPlayerMessage.MovedLookSlider({
          slider: row.slider,
          value: Number(Number(text).toFixed(4)),
        }),
      )
      // The arrow keys step the slider here, so the page's own arrow keys (beat stepping) don't also hear them.
      .on(
        "keydown",
        ({ key, shift }) => {
          const by = stepOf(key) * row.step * (shift ? 10 : 1);

          return by === 0
            ? undefined
            : TabPlayerMessage.MovedLookSlider({
                slider: row.slider,
                value: Number(
                  Num.clamp(value + by, { minimum: row.min, maximum: row.max }).toFixed(4),
                ),
              });
        },
        { preventDefault: true },
      ),
    h.span.class("val").children(row.show(value)),
  );
};

const SwatchPick = (
  h: H,
  options: {
    readonly swatch: Swatch;
    readonly label: string;
    readonly fallback: string;
    readonly value: string | undefined;
  },
) =>
  h.span.class("swatch").children(
    h.label.children(
      h.span.class("dot").attr("style", `background: ${options.value ?? options.fallback}`),
      h.input
        .attrs({ type: "color", "aria-label": options.label })
        .value(options.value ?? "#888888")
        .on("input", ({ value }) =>
          TabPlayerMessage.PickedSwatchColor({ swatch: options.swatch, color: value }),
        ),
    ),
    h.span.class("muted").children(options.label),
    options.value !== undefined &&
      IconButton(h, {
        label: "Back to the theme color",
        icon: "x",
        small: true,
        onClick: TabPlayerMessage.ClickedResetSwatch({ swatch: options.swatch }),
      }),
  );

const Layers = (h: H, model: TabPlayerModel, timeline: Timeline | undefined) =>
  h.div.class("highlights").children(
    h.span.class("muted").children("Highlights"),
    model.doc.layers.map((layer, index) =>
      h.div
        .class("layer")
        .key(`${layer.id}-${index}`)
        .children(
          h.span.children(
            highlighters.find((highlighter) => highlighter.id === layer.id)?.title ?? layer.id,
            h.span
              .class("muted")
              .children(
                ` · ${layer.range === "all" || !timeline ? "all" : measuresOf(timeline, layer.range)}`,
              ),
          ),
          IconButton(h, {
            label: `Remove ${layer.id}`,
            icon: "x",
            small: true,
            onClick: TabPlayerMessage.ClickedRemoveLayer({ index }),
          }),
        ),
    ),
    h.div.class("picks").children(
      highlighters.map((highlighter) =>
        h.button
          .class("pick")
          .key(highlighter.id)
          .attr("type", "button")
          .on("click", TabPlayerMessage.ClickedAddLayer({ id: highlighter.id }))
          .children(`+ ${highlighter.title}`),
      ),
    ),
  );

/** The look as JSON, folded away until asked for, with what is wrong with it. */
const Config = (h: H, model: TabPlayerModel) =>
  h.div.class("config").children(
    h.button
      .class("fold")
      .attrs({ type: "button", "aria-expanded": String(model.configOpen) })
      .on("click", TabPlayerMessage.ClickedConfigFold())
      .children("Config", Icon(h, "chevronDown")),
    model.configOpen &&
      h.textarea
        .attrs({ "aria-label": "Look config", spellcheck: "false", rows: "10" })
        .value(model.config)
        .on("input", ({ value }) => TabPlayerMessage.UpdatedConfig({ text: value })),
    model.configError !== null && h.p.class("problem").children(model.configError),
  );

/** Sliders and swatches over the look, the highlight layers, and the look's JSON. */
export const LookEditor = (h: H, model: TabPlayerModel, timeline: Timeline | undefined) => {
  const { look } = model;

  return [
    ...ROWS.map((row) => Slider(h, row, look)),
    Layers(h, model, timeline),
    h.div.class("swatches").children(
      SwatchPick(h, {
        swatch: "ink",
        label: "Notes",
        fallback: "var(--text)",
        value: look.colors?.ink,
      }),
      SwatchPick(h, {
        swatch: "line",
        label: "Lines",
        fallback: "var(--border)",
        value: look.colors?.line,
      }),
      SwatchPick(h, {
        swatch: "selection",
        label: "Selection",
        fallback: "var(--select)",
        value: look.selection?.color,
      }),
      SwatchPick(h, {
        swatch: "accent",
        label: "Accent",
        fallback: "var(--accent)",
        value: look.colors?.accent,
      }),
    ),
    Config(h, model),
  ];
};
