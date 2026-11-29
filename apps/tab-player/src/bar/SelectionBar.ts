import type { Html } from "@effect/ui/html";
import { Menu } from "@effect/ui-kit";
import type { BeatRange, Timeline } from "@svjeez/tab";
import { bindings } from "../stage/bindings.ts";
import { Icon } from "../ui/icons.ts";
import { highlighters, tools } from "../registry.ts";
import { TabPlayerMessage } from "../app/state.ts";
import type { TabPlayerModel } from "../app/state.ts";
import { FocusField, IconButton } from "../ui/IconButton.ts";

type H = Html.H<TabPlayerMessage>;

/** "m. 3", or "m. 3–5" across measures. */
export const measuresOf = (timeline: Timeline, { from, to }: BeatRange) => {
  const a = (timeline.beats[from]?.measure ?? 0) + 1;
  const b = (timeline.beats[to]?.measure ?? 0) + 1;

  return a === b ? `m. ${a}` : `m. ${a}–${b}`;
};

const quiet = {
  Highlighted: () => undefined,
  RequestedQuery: () => undefined,
  Settled: () => undefined,
};

const ToolsMenu = (h: H, open: boolean) =>
  Menu(h, {
    key: "tools",
    props: {
      open,
      items: tools.map((tool) => ({ value: tool.id, label: tool.title })),
      align: "start",
      sideOffset: 8,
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
            element: h.button
              .class("ib")
              .attrs({ type: "button", title: "Tools", "aria-label": "Tools" }),
          })
          .children(Icon(h, "wand")),
        toolsMenu.positioner(h.div.class("positioner")).children(
          toolsMenu
            .popup(h.div.class("panel", "menu-panel").attr("style", "width: 300px"))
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
  });

const HighlightMenu = (h: H, open: boolean) =>
  Menu(h, {
    key: "highlight",
    props: {
      open,
      items: highlighters.map((highlighter) => ({
        value: highlighter.id,
        label: highlighter.title,
      })),
      align: "start",
      sideOffset: 8,
    },
    onEmit: {
      ...quiet,
      RequestedOpen: () => TabPlayerMessage.RequestedOpenHighlightMenu(),
      RequestedClose: () => TabPlayerMessage.RequestedCloseHighlightMenu(),
      Picked: ({ value }) => TabPlayerMessage.PickedHighlightMenuItem({ value }),
    },
    view: (highlightMenu) =>
      h.div.class("popover").children(
        highlightMenu
          .trigger({
            element: h.button
              .class("ib")
              .attrs({ type: "button", title: "Highlight", "aria-label": "Highlight" }),
          })
          .children(Icon(h, "highlight")),
        highlightMenu.positioner(h.div.class("positioner")).children(
          highlightMenu
            .popup(h.div.class("panel", "menu-panel").attr("style", "width: 220px"))
            .children(
              h.div.class("menu").children(
                highlighters.map((highlighter) =>
                  highlightMenu
                    .item({
                      element: h.div.class("tool").attr("data-highlight", highlighter.id),
                      value: highlighter.id,
                    })
                    .children(h.span.class("title").children(highlighter.title)),
                ),
              ),
            ),
        ),
      ),
  });

const AskField = (h: H, model: TabPlayerModel) =>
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
      : IconButton(h, {
          label: "Ask an agent",
          icon: "sparkle",
          onClick: TabPlayerMessage.ClickedAskAgent(),
        });

/** What can be done with the selected beats. */
export const SelectionBar = (
  h: H,
  options: {
    readonly model: TabPlayerModel;
    readonly timeline: Timeline;
    readonly range: BeatRange;
  },
) =>
  h.div
    .class("group", "sel")
    .attrs({ role: "group", "aria-label": "Selection" })
    .children(
      h.b.children(measuresOf(options.timeline, options.range)),
      IconButton(h, {
        label: "Loop the selection (L)",
        icon: "repeat",
        onClick: TabPlayerMessage.ClickedLoopSelection(),
      }),
      IconButton(h, {
        label: "Play from the selection",
        icon: "play",
        onClick: TabPlayerMessage.ClickedPlaySelection(),
      }),
      IconButton(h, {
        label: "Copy as tab text",
        icon: "copy",
        onClick: TabPlayerMessage.ClickedCopySelection(),
      }),
      ToolsMenu(h, options.model.popup === "tools"),
      HighlightMenu(h, options.model.popup === "highlight"),
      AskField(h, options.model),
      IconButton(h, {
        label: "Clear selection (Esc)",
        icon: "x",
        onClick: TabPlayerMessage.ClickedClearSelection(),
      }),
    );
