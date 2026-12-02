import { Effect } from "effect";

/**
 * The tab-sync Worker's websocket url, from `VITE_TAB_SYNC_URL`. Without it the page is local: the library and every
 * score live in this browser's IndexedDB, and nothing here talks to a server. Read when asked, so a test can set it.
 */
export const server = (): string | undefined => import.meta.env.VITE_TAB_SYNC_URL || undefined;

/** The Worker over http: its websocket url with the scheme swapped. */
export const base = () => server()?.replace(/^ws/, "http") ?? "";

/** What the Worker answered: the status (0 if it was not reached) and its JSON (or text) body. */
export interface Reply {
  readonly status: number;
  readonly data: unknown;
}

const send = (method: string, path: string, body: unknown) =>
  fetch(`${base()}${path}`, {
    method,
    credentials: "include",
    headers: body === undefined ? {} : { "content-type": "application/json" },
    body: body === undefined ? null : JSON.stringify(body),
  });

/**
 * One request with the session cookie. A 401 on anything but sign-in signs in as a guest and asks again once, so a
 * lost session never shows as an error. Never fails: an unreachable Worker is status 0.
 */
export const call = (method: string, path: string, body?: unknown): Effect.Effect<Reply> =>
  Effect.tryPromise(async () => {
    // A local page never asks.
    if (server() === undefined) {
      return { status: 0, data: null };
    }
    let response = await send(method, path, body);

    if (response.status === 401 && !path.startsWith("/auth")) {
      await send("POST", "/auth/sign-in/anonymous", {});
      response = await send(method, path, body);
    }
    const text = await response.text();
    let data: unknown = text;

    try {
      data = text === "" ? null : JSON.parse(text);
    } catch {
      // A text body, such as an export.
    }

    return { status: response.status, data };
  }).pipe(Effect.orElseSucceed((): Reply => ({ status: 0, data: null })));
