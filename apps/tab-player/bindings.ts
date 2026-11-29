import type { PointerEvent as ReactPointerEvent } from "react";

const mod = (event: KeyboardEvent) => event.metaKey || event.ctrlKey;
const key = (event: KeyboardEvent) => event.key.toLowerCase();

/** Every key and pointer gesture the player answers to. Swap a binding here and the rest of the code follows. */
export const bindings = {
  /** The pointer gesture that starts a selection on the tab instead of a scrub. */
  select: (event: PointerEvent | ReactPointerEvent): boolean => event.shiftKey,
  /** History. */
  undo: (event: KeyboardEvent): boolean => mod(event) && !event.shiftKey && key(event) === "z",
  redo: (event: KeyboardEvent): boolean =>
    mod(event) && ((event.shiftKey && key(event) === "z") || key(event) === "y"),
  keys: {
    togglePlay: " ",
    stepBack: "ArrowLeft",
    stepForward: "ArrowRight",
    clearSelection: "Escape",
    loopSelection: "l",
    loopStart: "[",
    loopEnd: "]",
  },
  /** What menus show next to an action. */
  hints: { loopSelection: "L", undo: "⌘Z", redo: "⇧⌘Z" },
  /** Keys that run a tool on the selection, by tool id. */
  tools: [
    { id: "invert-up", hint: "I", match: (e: KeyboardEvent) => key(e) === "i" && !e.shiftKey },
    {
      id: "invert-down",
      hint: "Shift I",
      match: (e: KeyboardEvent) => key(e) === "i" && e.shiftKey,
    },
    { id: "refinger-next", hint: "F", match: (e: KeyboardEvent) => key(e) === "f" },
    { id: "transpose+1", hint: "=", match: (e: KeyboardEvent) => e.key === "=" || e.key === "+" },
    { id: "transpose-1", hint: "-", match: (e: KeyboardEvent) => e.key === "-" },
  ],
};
