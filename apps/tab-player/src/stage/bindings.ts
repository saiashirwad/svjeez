/** A key press as the page hears it. */
export interface KeyPress {
  readonly key: string;
  readonly shift: boolean;
  readonly ctrl: boolean;
  readonly meta: boolean;
  readonly alt: boolean;
}

/** Every key and pointer gesture the player answers to. Swap a binding here and the rest of the code follows. */
export const bindings = {
  /** The pointer gesture that starts a selection on the tab instead of a scrub. */
  select: (event: { readonly shiftKey: boolean }): boolean => event.shiftKey,
  /** History. */
  undo: (press: KeyPress): boolean =>
    (press.meta || press.ctrl) && !press.shift && press.key.toLowerCase() === "z",
  redo: (press: KeyPress): boolean =>
    (press.meta || press.ctrl) &&
    ((press.shift && press.key.toLowerCase() === "z") || press.key.toLowerCase() === "y"),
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
    {
      id: "invert-up",
      hint: "I",
      match: (press: KeyPress) => press.key.toLowerCase() === "i" && !press.shift,
    },
    {
      id: "invert-down",
      hint: "Shift I",
      match: (press: KeyPress) => press.key.toLowerCase() === "i" && press.shift,
    },
    { id: "refinger-next", hint: "F", match: (press: KeyPress) => press.key.toLowerCase() === "f" },
    {
      id: "transpose+1",
      hint: "=",
      match: (press: KeyPress) => press.key === "=" || press.key === "+",
    },
    { id: "transpose-1", hint: "-", match: (press: KeyPress) => press.key === "-" },
  ],
};
