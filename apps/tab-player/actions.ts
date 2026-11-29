import type { BeatRange, TabTool } from "@svjeez/tab";
import type { ComponentType } from "react";
import { bindings } from "./bindings.ts";
import {
  CopyIcon,
  FingeringIcon,
  HighlightIcon,
  InvertIcon,
  NameIcon,
  OctaveIcon,
  PlayIcon,
  RedoIcon,
  RepeatIcon,
  ReverseIcon,
  SparkleIcon,
  TransposeIcon,
  UndoIcon,
  WandIcon,
  XIcon,
} from "./icons.tsx";
import type { Highlighter } from "./registry.ts";

/** One entry of a menu: something to run, a group of entries, or a field. */
export interface Action {
  readonly id: string;
  readonly label: string;
  /** Entries with the same group sit together between separators. */
  readonly group: string;
  readonly icon?: ComponentType;
  readonly shortcut?: string;
  readonly disabled?: boolean;
  readonly run?: () => void;
  readonly children?: ReadonlyArray<Action>;
  /** A one-line text field instead of a button; `run` is not used. */
  readonly field?: { readonly placeholder: string; readonly submit: (text: string) => void };
}

/** What the actions do: the same functions the buttons and key bindings use. */
export interface Doing {
  readonly range: BeatRange;
  readonly tools: ReadonlyArray<TabTool>;
  readonly customTools: ReadonlyArray<TabTool>;
  readonly highlighters: ReadonlyArray<Highlighter>;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  playFromHere: () => void;
  loopSelection: () => void;
  applyTool: (tool: TabTool) => void;
  addLayer: (id: string) => void;
  copy: () => void;
  ask: (instruction: string) => void;
  undo: () => void;
  redo: () => void;
  clear: () => void;
}

const hintOf = (id: string) => bindings.tools.find((t) => t.id === id)?.hint;

/** The library tools that come as a pair of directions, under one entry: [entry, icon, [tool id, label]...]. */
const FAMILIES: ReadonlyArray<
  readonly [string, ComponentType, ReadonlyArray<readonly [string, string]>]
> = [
  [
    "Transpose",
    TransposeIcon,
    [
      ["transpose+1", "Up a semitone"],
      ["transpose-1", "Down a semitone"],
    ],
  ],
  [
    "Octave",
    OctaveIcon,
    [
      ["octave-up", "Up"],
      ["octave-down", "Down"],
    ],
  ],
  [
    "Invert",
    InvertIcon,
    [
      ["invert-up", "Up"],
      ["invert-down", "Down"],
    ],
  ],
  [
    "Fingering",
    FingeringIcon,
    [
      ["refinger-next", "Next"],
      ["refinger-previous", "Previous"],
    ],
  ],
];

/** Everything the context menu offers, derived from the registries and the same commands as the rest of the page. */
export const actionsFor = (doing: Doing): ReadonlyArray<Action> => {
  const tool = (id: string) => doing.tools.find((t) => t.id === id);
  const toolAction = (id: string, label: string, icon?: ComponentType): ReadonlyArray<Action> => {
    const found = tool(id);

    return found
      ? [
          {
            id,
            label,
            group: "edit",
            icon,
            shortcut: hintOf(id),
            run: () => doing.applyTool(found),
          },
        ]
      : [];
  };

  return [
    { id: "play", label: "Play from here", group: "play", icon: PlayIcon, run: doing.playFromHere },
    {
      id: "loop",
      label: "Loop selection",
      group: "play",
      icon: RepeatIcon,
      shortcut: bindings.hints.loopSelection,
      run: doing.loopSelection,
    },
    ...FAMILIES.flatMap(([label, icon, members]): ReadonlyArray<Action> => {
      const children = members.flatMap(([id, name]) => toolAction(id, name));

      return children.length === 0 ? [] : [{ id: label, label, group: "edit", icon, children }];
    }),
    ...toolAction("name-chords", "Name chords", NameIcon),
    ...toolAction("reverse", "Play backwards", ReverseIcon),
    ...doing.customTools.map((custom): Action => ({
      id: custom.id,
      label: custom.title,
      group: "custom",
      icon: WandIcon,
      run: () => doing.applyTool(custom),
    })),
    {
      id: "highlight",
      label: "Highlight",
      group: "highlight",
      icon: HighlightIcon,
      children: doing.highlighters.map((h): Action => ({
        id: h.id,
        label: h.title,
        group: "highlight",
        run: () => doing.addLayer(h.id),
      })),
    },
    { id: "copy", label: "Copy as tab", group: "other", icon: CopyIcon, run: doing.copy },
    {
      id: "ask",
      label: "Ask agent…",
      group: "other",
      icon: SparkleIcon,
      field: { placeholder: "Ask agent…", submit: doing.ask },
    },
    {
      id: "undo",
      label: "Undo",
      group: "history",
      icon: UndoIcon,
      shortcut: bindings.hints.undo,
      disabled: !doing.canUndo,
      run: doing.undo,
    },
    {
      id: "redo",
      label: "Redo",
      group: "history",
      icon: RedoIcon,
      shortcut: bindings.hints.redo,
      disabled: !doing.canRedo,
      run: doing.redo,
    },
    { id: "clear", label: "Clear selection", group: "history", icon: XIcon, run: doing.clear },
  ];
};
