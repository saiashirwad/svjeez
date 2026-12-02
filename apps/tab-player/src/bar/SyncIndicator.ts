import type { Html } from "@effect/ui/html";
import type { TabPlayerMessage } from "../app/state.ts";
import type { SyncState } from "../sync/sync.ts";

type H = Html.H<TabPlayerMessage>;

const LABELS = {
  connecting: "Connecting…",
  synced: "Synced",
  syncing: "Syncing…",
  offline: "Offline",
} as const;

/** Where the score syncs and how it is going, in the bar; "via other tab" when another tab holds the connection. */
export const SyncIndicator = (h: H, sync: SyncState) =>
  h.span
    .class("sync", sync.status)
    .attrs({
      role: "status",
      title: `Score "${sync.id}"${sync.leader ? "" : ", through another tab of this browser"}`,
      "data-leader": String(sync.leader),
    })
    .children(h.span.class("dot"), LABELS[sync.status], sync.leader ? "" : " via other tab");
