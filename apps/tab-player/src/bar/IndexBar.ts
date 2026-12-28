import type { Html } from "@effect/ui/html";
import { Menu, Popover } from "@effect/ui-kit";
import type { BeatRange, Timeline } from "@svjeez/tab";
import type { InkMode, SurfacePalette } from "../doc/loom.ts";
import { TUNINGS, words } from "../doc/score.ts";
import type { Drawing } from "../queries/DrawTab.ts";
import { highlighters, tools } from "../registry.ts";
import { bindings } from "../stage/bindings.ts";
import { TabPlayerMessage } from "../app/state.ts";
import type { TabPlayerModel } from "../app/state.ts";
import { Icon } from "../ui/icons.ts";
import { FocusField } from "../ui/IconButton.ts";

type H = Html.H<TabPlayerMessage>;

/** Bare measure span without "m." prefix ("7", or "7–8"). */
export const bareMeasuresOf = (timeline: Timeline, { from, to }: BeatRange): string => {
  const a = (timeline.beats[from]?.measure ?? 0) + 1;
  const b = (timeline.beats[to]?.measure ?? 0) + 1;

  return a === b ? `${a}` : `${a}–${b}`;
};

const PALETTES: ReadonlyArray<{
  readonly id: SurfacePalette;
  readonly label: string;
  readonly bg: string;
  readonly accent: string;
}> = [
  { id: "archival", label: "Archival", bg: "#F6F3EC", accent: "#C84B28" },
  { id: "obsidian", label: "Graphite", bg: "#111316", accent: "#DF7A32" },
  { id: "slate", label: "Slate", bg: "#F3F5F8", accent: "#2558D6" },
];

const TuningPopover = (h: H, model: TabPlayerModel) => {
  const preset = TUNINGS.find(
    (tuning) => words(tuning.notes).join(" ") === words(model.tuning).join(" "),
  );

  return Popover(h, {
    key: "tuning",
    props: { open: model.popup === "tuning", align: "end", sideOffset: 8 },
    onEmit: {
      RequestedOpen: () => TabPlayerMessage.RequestedOpenTuningPopover(),
      RequestedClose: () => TabPlayerMessage.RequestedCloseTuningPopover(),
      Settled: () => undefined,
    },
    view: (popover) =>
      h.div.class("popover").children(
        popover
          .trigger({
            element: h.button.class("idx-tab").attrs({
              type: "button",
              title: "String tuning",
              "aria-selected": String(popover.open),
            }),
          })
          .children(preset?.short ?? "Custom"),
        popover.portal(h.dialog.class("portal"))?.children(
          popover.positioner(h.div.class("positioner")).children(
            popover.popup(h.div.class("panel").attr("style", "width: 300px")).children(
              h.div
                .class("menu")
                .attr("role", "menu")
                .children(
                  TUNINGS.map((tuning) =>
                    h.button
                      .class("row")
                      .key(tuning.name)
                      .attrs({
                        type: "button",
                        role: "menuitemradio",
                        "aria-checked": String(tuning === preset),
                      })
                      .on("click", TabPlayerMessage.ClickedTuningPreset({ notes: tuning.notes }))
                      .children(
                        h.span.class("check").children(tuning === preset && Icon(h, "check")),
                        h.span.children(tuning.name),
                        h.span.class("mono", "muted").children(tuning.notes),
                      ),
                  ),
                  h.input
                    .class("field")
                    .attrs({
                      type: "text",
                      "aria-label": "Custom tuning",
                      placeholder: "Custom, highest string first",
                      spellcheck: "false",
                    })
                    .value(model.tuning)
                    .on("input", ({ value }) =>
                      TabPlayerMessage.UpdatedCustomTuning({ text: value }),
                    )
                    .on("keydown", ({ key }) =>
                      key === "Enter"
                        ? TabPlayerMessage.PressedCustomTuningKey({ key })
                        : undefined,
                    ),
                ),
            ),
          ),
        ),
      ),
  });
};

const LayersPopover = (h: H, model: TabPlayerModel, timeline: Timeline | undefined) =>
  Popover(h, {
    key: "layers",
    props: { open: model.popup === "look", align: "end", sideOffset: 8 },
    onEmit: {
      RequestedOpen: () => TabPlayerMessage.RequestedOpenLookPopover(),
      RequestedClose: () => TabPlayerMessage.RequestedCloseLookPopover(),
      Settled: () => undefined,
    },
    view: (popover) =>
      h.div.class("popover").children(
        popover
          .trigger({
            element: h.button.class("idx-tab").attrs({
              type: "button",
              title: "Stacked highlight layers",
              "aria-selected": String(popover.open || model.doc.layers.length > 0),
            }),
          })
          .children(model.doc.layers.length > 0 ? `Layers (${model.doc.layers.length})` : "Layers"),
        popover.portal(h.dialog.class("portal"))?.children(
          popover.positioner(h.div.class("positioner")).children(
            popover.popup(h.div.class("panel").attr("style", "width: 300px")).children(
              h.div.class("highlights").children(
                h.span.class("muted", "mono").children("ACTIVE LAYERS"),
                model.doc.layers.length === 0 &&
                  h.span.class("muted").children("None — using Harmonic Ink grammar."),
                model.doc.layers.map((layerItem, index) =>
                  h.div
                    .class("layer")
                    .key(`${layerItem.id}-${index}`)
                    .children(
                      h.span.children(
                        highlighters.find((hl) => hl.id === layerItem.id)?.title ?? layerItem.id,
                        h.span
                          .class("muted")
                          .children(
                            ` · ${layerItem.range === "all" || !timeline ? "all" : bareMeasuresOf(timeline, layerItem.range)}`,
                          ),
                      ),
                      h.button
                        .class("inst-trigger", "mini")
                        .attrs({ type: "button", "aria-label": `Remove ${layerItem.id}` })
                        .on("click", TabPlayerMessage.ClickedRemoveLayer({ index }))
                        .children("×"),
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
              ),
            ),
          ),
        ),
      ),
  });

const ScorePopover = (h: H, model: TabPlayerModel, error: string | undefined) =>
  Popover(h, {
    key: "score",
    props: { open: model.popup === "score", align: "end", sideOffset: 8 },
    onEmit: {
      RequestedOpen: () => TabPlayerMessage.RequestedOpenScorePopover(),
      RequestedClose: () => TabPlayerMessage.RequestedCloseScorePopover(),
      Settled: () => undefined,
    },
    view: (popover) =>
      h.div.class("popover").children(
        popover
          .trigger({
            element: h.button.class("idx-tab").attrs({
              type: "button",
              title: "Edit tab score",
              "aria-selected": String(popover.open),
            }),
          })
          .children("Score"),
        popover.portal(h.dialog.class("portal"))?.children(
          popover.positioner(h.div.class("positioner")).children(
            popover.popup(h.div.class("panel").attr("style", "width: 560px")).children(
              h.div.class("score-head").children(
                h.span.class("muted", "mono").children("TAB SCORE"),
                h.div.class("index-group").children(
                  h.button
                    .class("inst-trigger", "mini")
                    .attr("type", "button")
                    .on("click", TabPlayerMessage.LoadedPresetScore({ preset: "short" }))
                    .children("20-measure Study"),
                  h.button
                    .class("inst-trigger", "mini")
                    .attr("type", "button")
                    .on("click", TabPlayerMessage.LoadedPresetScore({ preset: "long" }))
                    .children("800-measure Long"),
                ),
              ),
              h.textarea
                .attrs({ "aria-label": "Score", spellcheck: "false", rows: "16" })
                .value(model.doc.score)
                .on("input", ({ value }) => TabPlayerMessage.UpdatedScore({ text: value })),
              error !== undefined && h.p.class("problem").children(error),
            ),
          ),
        ),
      ),
  });

const quiet = {
  Highlighted: () => undefined,
  RequestedQuery: () => undefined,
  Settled: () => undefined,
};

/**
 * Minimal hairline selection strip — only appears while a `BeatRange` is selected or an agent ask is active,
 * preserving tools, highlights, copy, loop, play, and agent prompts without any static toolbar or pill buttons.
 */
export const SelectionStrip = (
  h: H,
  options: {
    readonly model: TabPlayerModel;
    readonly timeline: Timeline;
    readonly range: BeatRange | null;
  },
) => {
  const { model, timeline, range } = options;

  if (!range && !model.asking && !model.ask) {
    return undefined;
  }

  return h.div
    .class("sel-strip")
    .attrs({ role: "group", "aria-label": "Selection" })
    .children(
      range && h.span.class("sel-span").children(`SPAN ${bareMeasuresOf(timeline, range)}`),
      range && h.span.class("deck-sep"),
      range &&
        h.button
          .class("inst-trigger", "mini")
          .attrs({ type: "button", title: "Loop selection (L)" })
          .on("click", TabPlayerMessage.ClickedLoopSelection())
          .children("LOOP"),
      range &&
        h.button
          .class("inst-trigger", "mini")
          .attrs({ type: "button", title: "Play from selection" })
          .on("click", TabPlayerMessage.ClickedPlaySelection())
          .children("PLAY"),
      range &&
        h.button
          .class("inst-trigger", "mini")
          .attrs({ type: "button", title: "Copy as tab text" })
          .on("click", TabPlayerMessage.ClickedCopySelection())
          .children("COPY"),
      range &&
        Menu(h, {
          key: "sel-tools",
          props: {
            open: model.popup === "tools",
            items: tools.map((tool) => ({ value: tool.id, label: tool.title })),
            align: "start",
            sideOffset: 6,
          },
          onEmit: {
            ...quiet,
            RequestedOpen: () => TabPlayerMessage.RequestedOpenToolsMenu(),
            RequestedClose: () => TabPlayerMessage.RequestedCloseToolsMenu(),
            Picked: ({ value }) => TabPlayerMessage.PickedToolsMenuItem({ value }),
          },
          view: (toolsMenu) =>
            h.div.class("popover").children(
              toolsMenu
                .trigger({
                  element: h.button.class("inst-trigger", "mini").attr("type", "button"),
                })
                .children("TOOLS"),
              toolsMenu.positioner(h.div.class("positioner")).children(
                toolsMenu
                  .popup(h.div.class("panel", "menu-panel").attr("style", "width: 280px"))
                  .children(
                    h.div.class("menu").children(
                      tools.map((tool) =>
                        toolsMenu
                          .item({
                            element: h.div.class("tool").attr("data-tool", tool.id),
                            value: tool.id,
                          })
                          .children(
                            h.span
                              .class("title")
                              .children(
                                tool.title,
                                h.kbd.children(
                                  bindings.tools.find((key) => key.id === tool.id)?.hint ?? "",
                                ),
                              ),
                          ),
                      ),
                    ),
                  ),
              ),
            ),
        }),
      range &&
        Menu(h, {
          key: "sel-highlight",
          props: {
            open: model.popup === "highlight",
            items: highlighters.map((hl) => ({ value: hl.id, label: hl.title })),
            align: "start",
            sideOffset: 6,
          },
          onEmit: {
            ...quiet,
            RequestedOpen: () => TabPlayerMessage.RequestedOpenHighlightMenu(),
            RequestedClose: () => TabPlayerMessage.RequestedCloseHighlightMenu(),
            Picked: ({ value }) => TabPlayerMessage.PickedHighlightMenuItem({ value }),
          },
          view: (hlMenu) =>
            h.div.class("popover").children(
              hlMenu
                .trigger({
                  element: h.button.class("inst-trigger", "mini").attr("type", "button"),
                })
                .children("HIGHLIGHT"),
              hlMenu.positioner(h.div.class("positioner")).children(
                hlMenu
                  .popup(h.div.class("panel", "menu-panel").attr("style", "width: 220px"))
                  .children(
                    h.div.class("menu").children(
                      highlighters.map((hl) =>
                        hlMenu
                          .item({
                            element: h.div.class("tool").attr("data-highlight", hl.id),
                            value: hl.id,
                          })
                          .children(h.span.class("title").children(hl.title)),
                      ),
                    ),
                  ),
              ),
            ),
        }),
      model.ask
        ? h.span
            .class("ask-status", "muted")
            .children(model.ask.status === "working" ? "Working…" : "Waiting for an agent…")
        : model.asking
          ? h.input
              .class("ask")
              .attrs({ "aria-label": "Ask agent", placeholder: "Ask an agent…" })
              .value(model.askText)
              .on("input", ({ value }) => TabPlayerMessage.UpdatedAskText({ text: value }))
              .on("keydown", ({ key }) =>
                key === "Enter" || key === "Escape"
                  ? TabPlayerMessage.PressedAskKey({ key })
                  : undefined,
              )
              .on("blur", TabPlayerMessage.BlurredAskField())
              .onMount(FocusField())
          : h.button
              .class("inst-trigger", "mini")
              .attrs({ type: "button", title: "Ask an agent" })
              .on("click", TabPlayerMessage.ClickedAskAgent())
              .children("ASK AGENT"),
      range &&
        h.button
          .class("inst-trigger", "mini", "sel-clear")
          .attrs({ type: "button", title: "Clear selection (Esc)" })
          .on("click", TabPlayerMessage.ClickedClearSelection())
          .children("CLEAR"),
    );
};

/**
 * Whisper-quiet hairline editorial index bar (zero pill trays, zero transport chrome, zero active-chord strip).
 */
export const IndexBar = (
  h: H,
  options: {
    readonly model: TabPlayerModel;
    readonly drawing: Drawing | undefined;
    readonly error: string | undefined;
  },
) => {
  const { model, drawing, error } = options;
  const keyLabel = drawing?.defaultKey ? ` (${drawing.defaultKey.name})` : "";
  const modes: ReadonlyArray<{ readonly id: InkMode; readonly label: string }> = [
    { id: "harmonic", label: "Harmonic Ink" },
    { id: "scale", label: `Key Degrees${keyLabel}` },
    { id: "clean", label: "Clean Ink" },
  ];

  return h.div.class("index-bar").children(
    h.div
      .class("index-group")
      .attrs({ role: "tablist", "aria-label": "Harmonic layer" })
      .children(
        modes.map((m) =>
          h.button
            .key(m.id)
            .class("idx-tab")
            .attrs({
              type: "button",
              role: "tab",
              "data-mode": m.id,
              "aria-selected": String(model.inkMode === m.id),
            })
            .on("click", TabPlayerMessage.SelectedInkMode({ mode: m.id }))
            .children(m.label),
        ),
      ),
    h.div.class("index-right").children(
      error !== undefined &&
        h.span.class("alert").attrs({ role: "alert", title: error }).children(h.i, error),
      h.div
        .class("index-group")
        .children(
          TuningPopover(h, model),
          LayersPopover(h, model, drawing?.timeline),
          ScorePopover(h, model, error),
        ),
      h.span.class("deck-sep"),
      h.div
        .class("index-group")
        .attrs({ role: "tablist", "aria-label": "Surface register" })
        .children(
          PALETTES.map((p) =>
            h.button
              .key(p.id)
              .class("idx-tab")
              .attrs({
                type: "button",
                role: "tab",
                "data-palette": p.id,
                "aria-selected": String(model.palette === p.id),
              })
              .on("click", TabPlayerMessage.SelectedPalette({ palette: p.id }))
              .children(
                h.span
                  .class("ink-chip")
                  .attr("style", `background:${p.bg};box-shadow:inset -3.5px 0 0 ${p.accent}`),
                p.label,
              ),
          ),
        ),
    ),
  );
};
