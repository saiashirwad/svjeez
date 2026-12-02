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
  /** Opens the command bar, anywhere. */
  commandBar: (press: KeyPress): boolean =>
    (press.meta || press.ctrl) && !press.shift && !press.alt && press.key.toLowerCase() === "k",
  /** Opens or closes the practice panel. */
  practicePanel: (press: KeyPress & { readonly editable?: boolean }): boolean =>
    !press.ctrl && !press.meta && !press.alt && !press.shift && press.key === "p",
  keys: {
    togglePlay: " ",
    stepBack: "ArrowLeft",
    stepForward: "ArrowRight",
    clearSelection: "Escape",
    loopSelection: "l",
    loopStart: "[",
    loopEnd: "]",
    /** Plays the backing and click and mutes the tab, so you play the part. */
    practice: "b",
    /** Shows or hides the fretboard under the bar; with Shift, the next mode. */
    fretboard: "n",
  },
  /** What menus show next to an action. */
  hints: { practicePanel: "P", loopSelection: "L", practice: "B", undo: "⌘Z", redo: "⇧⌘Z" },
  /** Keys that run a tool on the selection, by tool id. */
  tools: [
    {
      id: "invert-up",
      match: (press: KeyPress) => press.key.toLowerCase() === "i" && !press.shift,
    },
    {
      id: "invert-down",
      match: (press: KeyPress) => press.key.toLowerCase() === "i" && press.shift,
    },
    { id: "refinger-next", match: (press: KeyPress) => press.key.toLowerCase() === "f" },
    {
      id: "transpose+1",
      match: (press: KeyPress) => press.key === "=" || press.key === "+",
    },
    { id: "transpose-1", match: (press: KeyPress) => press.key === "-" },
  ],
};
