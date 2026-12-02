/** Who may do what to a score. Pure: the worker looks the rows up and asks here. */
import { Schema } from "effect";

/** What a share link or a grant gives. */
export const ShareRole = Schema.Literals(["viewer", "editor"]);
export type ShareRole = typeof ShareRole.Type;

export type Access = "owner" | ShareRole;

/** The caller's access to a score, or undefined if it is not theirs and was not shared with them. */
export const accessOf = (
  score: { readonly owner: string },
  user: string,
  grant: ShareRole | null,
): Access | undefined => (score.owner === user ? "owner" : (grant ?? undefined));

/**
 * What the worker does with a request to `/scores/:id/...`: reads (GET) need any access, everything else needs owner or
 * editor. No access at all answers "missing", as a score that does not exist would, so ids do not leak.
 */
export const verdict = (
  access: Access | undefined,
  method: string,
): "ok" | "missing" | "forbidden" =>
  access === undefined
    ? "missing"
    : access === "viewer" && method !== "GET" && method !== "HEAD"
      ? "forbidden"
      : "ok";
