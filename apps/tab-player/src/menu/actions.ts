import type { TabTool } from "@svjeez/tab";
import { bindings, hintOf } from "../stage/bindings.ts";
import type { IconName } from "../ui/icons.ts";
import type { Highlighter } from "../registry.ts";

/** What picking an entry does. Data, so the menu can be drawn from the Model and `update` can act on a pick. */
export type Intent =
  | { readonly _tag: "PlayFromHere" }
  | { readonly _tag: "LoopSelection" }
  | { readonly _tag: "RunTool"; readonly id: string }
  | { readonly _tag: "AddLayer"; readonly id: string }
  | { readonly _tag: "Copy" }
  | { readonly _tag: "Ask" }
  | { readonly _tag: "Undo" }
  | { readonly _tag: "Redo" }
  | { readonly _tag: "Clear" };

/** One entry of a menu: something to do, or a group of entries. `id` is unique in the whole tree. */
export interface Action {
  readonly id: string;
  readonly label: string;
  /** Entries with the same group sit together between separators. */
  readonly group: string;
  readonly icon?: IconName;
  readonly shortcut?: string;
  readonly disabled?: boolean;
  readonly intent?: Intent;
  readonly children?: ReadonlyArray<Action>;
}

/** What the menu can offer: the registries, and whether history can move. */
export interface Offer {
  readonly tools: ReadonlyArray<TabTool>;
  readonly customTools: ReadonlyArray<TabTool>;
  readonly highlighters: ReadonlyArray<Highlighter>;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
}

/** The library tools that come as a pair of directions, under one entry: [entry, icon, [tool id, label]...]. */
const FAMILIES: ReadonlyArray<
  readonly [string, IconName, ReadonlyArray<readonly [string, string]>]
> = [
  [
    "Transpose",
    "transpose",
    [
      ["transpose+1", "Up a semitone"],
      ["transpose-1", "Down a semitone"],
    ],
  ],
  [
    "Octave",
    "octave",
    [
      ["octave-up", "Up"],
      ["octave-down", "Down"],
    ],
  ],
  [
    "Invert",
    "invert",
    [
      ["invert-up", "Up"],
      ["invert-down", "Down"],
    ],
  ],
  [
    "Fingering",
    "fingering",
    [
      ["refinger-next", "Next"],
      ["refinger-previous", "Previous"],
    ],
  ],
];

const toolAction = (
  offer: Offer,
  id: string,
  label: string,
  icon?: IconName,
): ReadonlyArray<Action> => {
  if (!offer.tools.some((tool) => tool.id === id)) {
    return [];
  }
  const shortcut = hintOf(id);

  return [
    {
      id: `tool:${id}`,
      label,
      group: "edit",
      intent: { _tag: "RunTool", id },
      ...(icon && { icon }),
      ...(shortcut !== undefined && { shortcut }),
    },
  ];
};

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
  ...FAMILIES.flatMap(([label, icon, members]): ReadonlyArray<Action> => {
    const children = members.flatMap(([id, name]) => toolAction(offer, id, name));

    return children.length === 0 ? [] : [{ id: label, label, group: "edit", icon, children }];
  }),
  ...toolAction(offer, "name-chords", "Name chords", "name"),
  ...toolAction(offer, "reverse", "Play backwards", "reverse"),
  ...offer.customTools.map((custom): Action => ({
    id: `tool:${custom.id}`,
    label: custom.title,
    group: "custom",
    icon: "wand",
    intent: { _tag: "RunTool", id: custom.id },
  })),
  {
    id: "Highlight",
    label: "Highlight",
    group: "highlight",
    icon: "highlight",
    children: offer.highlighters.map((highlighter): Action => ({
      id: `highlight:${highlighter.id}`,
      label: highlighter.title,
      group: "highlight",
      intent: { _tag: "AddLayer", id: highlighter.id },
    })),
  },
  { id: "copy", label: "Copy as tab", group: "other", icon: "copy", intent: { _tag: "Copy" } },
  { id: "ask", label: "Ask agent…", group: "other", icon: "sparkle", intent: { _tag: "Ask" } },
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

const enabled = (action: Action) => action.disabled !== true;

/** Every runnable entry of the tree as one list, with its path in the label: "Invert Up". */
const flatten = (actions: ReadonlyArray<Action>): ReadonlyArray<Action> =>
  actions.flatMap((action) =>
    action.children
      ? action.children.map((child) => ({ ...child, label: `${action.label} ${child.label}` }))
      : [action],
  );

/** The runnable entries whose label holds every word of `query`, for typing to filter. */
export const matching = (actions: ReadonlyArray<Action>, query: string): ReadonlyArray<Action> => {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);

  return flatten(actions).filter(
    (action) =>
      enabled(action) &&
      action.intent?._tag !== "Ask" &&
      words.every((word) => action.label.toLowerCase().includes(word)),
  );
};

/** The entry with `id`, at any depth. */
export const actionOf = (actions: ReadonlyArray<Action>, id: string): Action | undefined =>
  actions.find((action) => action.id === id) ??
  actions.flatMap((action) => action.children ?? []).find((action) => action.id === id);
