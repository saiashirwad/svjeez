import type { Html } from "@effect/ui/html";
import type { TabPlayerMessage } from "../app/state.ts";

type H = Html.H<TabPlayerMessage>;

/** Shown only while the page is offline: how many of its edits wait for the server. */
export const SyncIndicator = (
  h: H,
  model: { readonly online: boolean; readonly waiting: number },
) =>
  !model.online &&
  h.span
    .class("sync", "offline")
    .attrs({ role: "status", title: "Edits are kept here and sent when the server is back" })
    .children(
      h.span.class("dot"),
      h.span
        .class("sync-text")
        .children(
          model.waiting === 0
            ? "Offline"
            : `Offline — ${model.waiting} ${model.waiting === 1 ? "change" : "changes"} waiting`,
        ),
    );
