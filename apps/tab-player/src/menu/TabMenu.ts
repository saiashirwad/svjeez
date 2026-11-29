import type { Html } from "@effect/ui/html";
import { Menu } from "@effect/ui-kit";
import type { BeatRange } from "@svjeez/tab";
import { actionsFor, matching } from "./actions.ts";
import type { Action } from "./actions.ts";
import type { Drawing } from "../queries/DrawTab.ts";
import { Icon } from "../ui/icons.ts";
import { customTools, highlighters, tools } from "../registry.ts";
import { Stage } from "../stage/Stage.ts";
import type { TabFact } from "../stage/Stage.ts";
import { TabPlayerMessage } from "../app/state.ts";
import type { TabPlayerModel } from "../app/state.ts";
import { targetLabel } from "./targets.ts";

type H = Html.H<TabPlayerMessage>;

/** The value of the entry that sends what was typed in the filter to an agent. */
export const ASK_TYPED = "ask-typed";

/** Everything the menu offers right now. */
export const menuActions = (model: TabPlayerModel): ReadonlyArray<Action> =>
  actionsFor({
    tools,
    customTools,
    highlighters,
    canUndo: model.history.past.length > 0,
    canRedo: model.history.future.length > 0,
  });

const quiet = { Highlighted: () => undefined, Settled: () => undefined };

const itemOf = (action: Action) => ({
  value: action.id,
  label: action.label,
  ...(action.disabled !== undefined && { disabled: action.disabled }),
});

const Row = (h: H, action: Action, iconless: boolean) => [
  !iconless && h.span.class("cm-icon").children(action.icon && Icon(h, action.icon)),
  h.span.class("cm-label").children(action.label),
  action.shortcut !== undefined && h.kbd.class("cm-kbd").children(action.shortcut),
  action.children && h.span.class("cm-chev").children(Icon(h, "chevronRight")),
];

const factOf = (fact: TabFact): TabPlayerMessage =>
  fact._tag === "Drew"
    ? TabPlayerMessage.DrewTab()
    : fact._tag === "Selected"
      ? TabPlayerMessage.DraggedSelection({ range: fact.range })
      : TabPlayerMessage.ContextClickedTab({ range: fact.range });

/**
 * The tab, and the menu a right click on it opens, in the style of a command palette: rows with icons and shortcut
 * chips, submenus that open on hover or the right arrow, and typing to filter over the whole tree, where what was
 * typed can also go to an agent.
 */
export const TabMenu = (
  h: H,
  options: {
    readonly model: TabPlayerModel;
    readonly drawing: Drawing | undefined;
    /** The selection, when its beats are in the drawing. */
    readonly range: BeatRange | null;
  },
) => {
  const { model, drawing, range } = options;
  const { menu } = model;
  const actions = menuActions(model);
  const filtering = menu.query.trim() !== "";
  const found = filtering ? matching(actions, menu.query) : [];
  const shown = filtering ? found : actions;
  const items = [
    ...shown.map(itemOf),
    ...(filtering ? [{ value: ASK_TYPED, label: `Ask agent: ${menu.query}` }] : []),
  ];
  const target = menu.target ?? range;
  const iconless = !shown.some((action) => action.icon);
  const color = model.look.selection?.color ?? "var(--select)";

  return Menu(h, {
    key: "context",
    props: { open: menu.open, items, query: menu.query, filter: null },
    onEmit: {
      ...quiet,
      RequestedOpen: () => TabPlayerMessage.RequestedOpenContextMenu(),
      RequestedClose: () => TabPlayerMessage.RequestedCloseContextMenu(),
      Picked: ({ value }) => TabPlayerMessage.PickedContextMenuItem({ value }),
      RequestedQuery: ({ query }) => TabPlayerMessage.RequestedContextMenuQuery({ query }),
    },
    view: (contextMenu) => {
      const entry = (action: Action, index: number) => {
        const before = shown[index - 1];
        const separator =
          !filtering &&
          before !== undefined &&
          before.group !== action.group &&
          contextMenu.separator(h.div.class("cm-sep"));

        if (!action.children || filtering) {
          return [
            separator,
            contextMenu
              .item({ element: h.div.class("cm-item"), value: action.id })
              .children(Row(h, action, iconless)),
          ];
        }
        const children = action.children;

        return [
          separator,
          Menu(h, {
            key: action.id,
            props: {
              open: menu.submenu === action.id,
              items: children.map(itemOf),
              parentItem: action.id,
            },
            onEmit: {
              ...quiet,
              RequestedQuery: () => undefined,
              RequestedOpen: () => TabPlayerMessage.RequestedOpenContextSubmenu({ id: action.id }),
              RequestedClose: () =>
                TabPlayerMessage.RequestedCloseContextSubmenu({ id: action.id }),
              Picked: ({ value }) => TabPlayerMessage.PickedContextMenuItem({ value }),
            },
            view: (submenu) =>
              h.div.class("cm-group").children(
                contextMenu
                  .item({
                    element: submenu.submenuTrigger(h.div.class("cm-item")),
                    value: action.id,
                  })
                  .children(Row(h, action, iconless)),
                submenu
                  .positioner(h.div.class("positioner"))
                  .children(
                    submenu
                      .popup(h.div.class("cm"))
                      .children(
                        children.map((child) =>
                          submenu
                            .item({ element: h.div.class("cm-item"), value: child.id })
                            .children(Row(h, child, true)),
                        ),
                      ),
                  ),
              ),
          }),
        ];
      };

      return h.div.children(
        contextMenu.contextTrigger(h.div.class("tab-area")).children(
          Stage(h, {
            drawing,
            selection: range,
            color,
            opacity: model.look.selection?.opacity ?? 0.16,
            onFact: factOf,
          }),
        ),
        contextMenu
          .positioner(h.div.class("positioner"))
          .children(
            contextMenu
              .popup(h.div.class("cm"))
              .children(
                drawing &&
                  target &&
                  h.div.class("cm-head").children(targetLabel(drawing.timeline, target)),
                contextMenu.input(
                  h.input
                    .class("cm-filter")
                    .attrs({ placeholder: "Filter…", "aria-label": "Filter" }),
                ),
                shown.flatMap(entry),
                filtering && found.length === 0 && h.div.class("cm-empty").children("No matches"),
                filtering &&
                  contextMenu
                    .item({ element: h.div.class("cm-item"), value: ASK_TYPED })
                    .children(
                      h.span.class("cm-icon").children(Icon(h, "sparkle")),
                      h.span.class("cm-label").children(`Ask agent: “${menu.query.trim()}”`),
                    ),
              ),
          ),
      );
    },
  });
};
