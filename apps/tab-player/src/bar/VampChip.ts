import type { Html } from "@effect/ui/html";
import { TabPlayerMessage } from "../app/state.ts";
import { chordText } from "../doc/score.ts";
import { IconButton } from "../ui/IconButton.ts";
import { Icon } from "../ui/icons.ts";

/** The chord being vamped on, after a small loop sign, with a button to stop. What it is says itself on hover. */
export const VampChip = (h: Html.H<TabPlayerMessage>, symbol: string) => {
  const label = `Vamping on ${chordText(symbol)}: click × or press Esc to stop`;

  return h.div
    .class("group", "vamp")
    .attrs({ role: "group", "aria-label": label, title: label })
    .children(
      Icon(h, "repeat"),
      h.span.class("vamp-label").children(chordText(symbol)),
      IconButton(h, {
        label: "Stop vamping (Esc)",
        icon: "x",
        small: true,
        onClick: TabPlayerMessage.ClickedStopVamp(),
      }),
    );
};
