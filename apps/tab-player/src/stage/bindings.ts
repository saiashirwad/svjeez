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
  /** History. */
  undo: (press: KeyPress): boolean =>
    (press.meta || press.ctrl) && !press.shift && press.key.toLowerCase() === "z",
  redo: (press: KeyPress): boolean =>
    (press.meta || press.ctrl) &&
    ((press.shift && press.key.toLowerCase() === "z") || press.key.toLowerCase() === "y"),
  /** Opens or closes the History panel, anywhere. */
  history: (press: KeyPress): boolean =>
    (press.meta || press.ctrl) && press.shift && press.key.toLowerCase() === "h",
  /** Opens the command bar, anywhere. */
  commandBar: (press: KeyPress): boolean =>
    (press.meta || press.ctrl) && !press.shift && !press.alt && press.key.toLowerCase() === "k",
  /** Opens or closes the drills panel, ready to drill the passage. */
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
    /** While the passage has takes, ← and → audition them instead of stepping; Enter keeps one, Backspace discards it. */
    keepTake: "Enter",
    discardTake: "Backspace",
    /** Loops the chord at the cursor, or at the start of the selection, for you to practice over; again, stops. */
    vamp: "v",
    /** Shows or hides the fretboard at the top of the page; with Shift, the next mode. */
    fretboard: "n",
    /** Shows or hides the whole chord chart over the footer. */
    chart: "g",
    /** Opens the study view on the measure the sidebar's Harmony tab is on; again, closes it. */
    study: "s",
  },
  /** What menus show next to an action. */
  hints: {
    practicePanel: "P",
    loopSelection: "L",
    practice: "B",
    vamp: "V",
    chart: "G",
    study: "S",
    undo: "⌘Z",
    redo: "⇧⌘Z",
    history: "⇧⌘H",
    ask: "⌘K",
  },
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
