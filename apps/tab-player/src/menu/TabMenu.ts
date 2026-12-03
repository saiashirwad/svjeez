import type { Html } from "@effect/ui/html";
import { Menu } from "@effect/ui-kit";
import type { BeatRange } from "@svjeez/tab";
import { actionsFor, matching } from "./actions.ts";
import type { Action } from "./actions.ts";
import type { Drawing } from "../queries/DrawTab.ts";
import { Icon } from "../ui/icons.ts";
import { customTools } from "../registry.ts";
import type { NoteMark } from "../stage/notes.ts";
import { Stage } from "../stage/Stage.ts";
import { positionsOf, positionsRoomOf } from "../study/StudyShapes.ts";
import { redoFor, undoFor } from "../../model/log.ts";
import { TAB } from "../connection/Connection.ts";
import { TabPlayerMessage } from "../app/state.ts";
import type { TabPlayerModel } from "../app/state.ts";
import { targetLabel } from "./targets.ts";

type H = Html.H<TabPlayerMessage>;

/** The value of the entry that sends what was typed in the filter to an agent. */
export const ASK_TYPED = "ask-typed";

/** Everything the menu offers right now: undo and redo as this tab's log has them. */
export const menuActions = (model: TabPlayerModel): ReadonlyArray<Action> =>
  actionsFor({
    customTools,
    canUndo: undoFor(model.log, TAB) !== undefined,
    canRedo: redoFor(model.log, TAB) !== undefined,
  });

const itemOf = (action: Action) => ({
  value: action.id,
  label: action.label,
  ...(action.disabled !== undefined && { disabled: action.disabled }),
});

const Row = (h: H, action: Action, iconless: boolean) => [
  !iconless && h.span.class("cm-icon").children(action.icon && Icon(h, action.icon)),
  h.span.class("cm-label").children(action.label),
  action.shortcut !== undefined && h.kbd.class("cm-kbd").children(action.shortcut),
];

/**
 * The tab, and the menu a right click on it opens, in the style of a command palette: rows with icons and shortcut
 * chips, and typing to filter, where what was typed can also go to an agent.
 */
export const TabMenu = (
  h: H,
  options: {
    readonly model: TabPlayerModel;
    readonly drawing: Drawing | undefined;
    /** The selection, when its beats are in the drawing. */
    readonly range: BeatRange | null;
    /** What the drawing shows, which the sound is made from. */
    readonly score: string;
    readonly tuning: ReadonlyArray<string>;
    /** Notes the sidebar's Harmony tab lights over the tab. */
    readonly marks: ReadonlyArray<NoteMark>;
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
      Highlighted: () => undefined,
      Settled: () => undefined,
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

        return [
          separator,
          contextMenu
            .item({ element: h.div.class("cm-item"), value: action.id })
            .children(Row(h, action, iconless)),
        ];
      };

      return h.div.children(
        contextMenu.contextTrigger(h.div.class("tab-area")).children(
          Stage(h, {
            drawing,
            score: options.score,
            tuning: options.tuning,
            selection: range,
            vamp: model.vamp?.beat ?? null,
            brackets:
              drawing && positionsRoomOf(model.layers) > 0
                ? positionsOf(options.score, options.tuning, drawing.timeline)
                : [],
            marks: options.marks,
            color,
            opacity: model.look.selection?.opacity ?? 0.16,
            onFact: (fact): TabPlayerMessage =>
              fact._tag === "Drew"
                ? TabPlayerMessage.DrewTab()
                : fact._tag === "Selected"
                  ? TabPlayerMessage.DraggedSelection({ range: fact.range })
                  : fact._tag === "ChordClicked"
                    ? TabPlayerMessage.ClickedChord({ beat: fact.beat })
                    : fact._tag === "StudyAsked"
                      ? TabPlayerMessage.ClickedStudyMeasure({ measure: fact.measure })
                      : fact._tag === "Clicked"
                        ? TabPlayerMessage.ClickedTab()
                        : fact._tag === "NoteHovered"
                          ? TabPlayerMessage.HoveredScoreNote({ note: fact.note })
                          : fact._tag === "NoteClicked"
                            ? TabPlayerMessage.ClickedScoreNote(fact.note)
                            : TabPlayerMessage.ContextClickedTab({ range: fact.range }),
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
