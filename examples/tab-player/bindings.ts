import type { PointerEvent as ReactPointerEvent } from "react";

/** Every key and pointer gesture the player answers to. Swap a binding here and the rest of the code follows. */
export const bindings = {
  /** The pointer gesture that starts a selection on the tab instead of a scrub. */
  select: (event: PointerEvent | ReactPointerEvent): boolean => event.shiftKey,
  keys: {
    togglePlay: " ",
    stepBack: "ArrowLeft",
    stepForward: "ArrowRight",
    clearSelection: "Escape",
    loopSelection: "l",
    loopStart: "[",
    loopEnd: "]",
  },
};
