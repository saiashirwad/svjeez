import type { TabTool } from "@svjeez/tab";
import { bindings } from "../stage/bindings.ts";
import type { IconName } from "../ui/icons.ts";

/** What picking an entry does. Data, so the menu can be drawn from the Model and `update` can act on a pick. */
export type Intent =
  | { readonly _tag: "PlayFromHere" }
  | { readonly _tag: "LoopSelection" }
  | { readonly _tag: "Vamp" }
  | { readonly _tag: "RunTool"; readonly id: string }
  | { readonly _tag: "Copy" }
  | { readonly _tag: "Undo" }
  | { readonly _tag: "Redo" }
  | { readonly _tag: "Clear" };

/** One entry of a menu. `id` is unique in the whole tree. */
export interface Action {
  readonly id: string;
  readonly label: string;
  /** Entries with the same group sit together between separators. */
  readonly group: string;
  readonly icon?: IconName;
  readonly shortcut?: string;
  readonly disabled?: boolean;
  readonly intent?: Intent;
}

/** What the menu can offer: the agent-written tools, and whether history can move. */
export interface Offer {
  readonly customTools: ReadonlyArray<TabTool>;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
}

/** Everything the context menu offers, derived from the registries. */
export const actionsFor = (offer: Offer): ReadonlyArray<Action> => [
  {
    id: "play",
    label: "Play from here",
    group: "play",
    icon: "play",
    intent: { _tag: "PlayFromHere" },
  },
  {
    id: "loop",
    label: "Loop selection",
    group: "play",
    icon: "repeat",
    shortcut: bindings.hints.loopSelection,
    intent: { _tag: "LoopSelection" },
  },
  {
    id: "vamp",
    label: "Vamp on this chord",
    group: "play",
    icon: "repeat",
    shortcut: bindings.hints.vamp,
    intent: { _tag: "Vamp" },
  },
  ...offer.customTools.map((custom): Action => ({
    id: `tool:${custom.id}`,
    label: custom.title,
    group: "custom",
    icon: "wand",
    intent: { _tag: "RunTool", id: custom.id },
  })),
  { id: "copy", label: "Copy as tab", group: "other", icon: "copy", intent: { _tag: "Copy" } },
  {
    id: "undo",
    label: "Undo",
    group: "history",
    icon: "undo",
    shortcut: bindings.hints.undo,
    disabled: !offer.canUndo,
    intent: { _tag: "Undo" },
  },
  {
    id: "redo",
    label: "Redo",
    group: "history",
    icon: "redo",
    shortcut: bindings.hints.redo,
    disabled: !offer.canRedo,
    intent: { _tag: "Redo" },
  },
  { id: "clear", label: "Clear selection", group: "history", icon: "x", intent: { _tag: "Clear" } },
];

/** The runnable entries whose label holds every word of `query`, for typing to filter. */
export const matching = (actions: ReadonlyArray<Action>, query: string): ReadonlyArray<Action> => {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);

  return actions.filter(
    (action) =>
      action.disabled !== true && words.every((word) => action.label.toLowerCase().includes(word)),
  );
};
