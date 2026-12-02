import type { Html } from "@effect/ui/html";
import { TabPlayerMessage } from "../app/state.ts";
import { IconButton } from "../ui/IconButton.ts";

/** The chord being vamped on, with a button to stop. */
export const VampChip = (h: Html.H<TabPlayerMessage>, symbol: string) =>
  h.div
    .class("group", "vamp")
    .attrs({ role: "group", "aria-label": "Vamp" })
    .children(
      h.span.class("vamp-label").children(`Vamp · ${symbol}`),
      IconButton(h, {
        label: "Stop vamping (Esc)",
        icon: "x",
        small: true,
        onClick: TabPlayerMessage.ClickedStopVamp(),
      }),
    );
