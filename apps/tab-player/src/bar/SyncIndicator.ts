import type { Html } from "@effect/ui/html";
import type { TabPlayerMessage } from "../app/state.ts";
import { server } from "../product/api.ts";
import type { SyncState } from "../sync/sync.ts";

type H = Html.H<TabPlayerMessage>;

const LABELS = {
  connecting: "Connecting…",
  synced: "Synced",
  syncing: "Syncing…",
  offline: "Offline",
} as const;

/** The same on this device, where nothing is far away: saved, or saving. */
const LOCAL = {
  connecting: "Saved",
  synced: "Saved",
  syncing: "Saving…",
  offline: "Saved",
} as const;

/**
 * Where the score syncs and how it is going, in the bar; "via other tab" when another tab holds the connection. With
 * no server it says only whether the score is saved on this device.
 */
export const SyncIndicator = (h: H, sync: SyncState) => {
  const local = server() === undefined;

  return h.span
    .class("sync", sync.status)
    .attrs({
      role: "status",
      title: local
        ? "Saved on this device"
        : `Score "${sync.id}"${sync.leader ? "" : ", through another tab of this browser"}`,
      "data-leader": String(sync.leader),
    })
    .children(
      h.span.class("dot"),
      (local ? LOCAL : LABELS)[sync.status],
      sync.leader || local ? "" : " via other tab",
    );
};
