import { Effect } from "effect";

/** The tab-sync Worker over http: the page's websocket url with its scheme swapped. */
export const base = (import.meta.env.VITE_TAB_SYNC_URL ?? "ws://localhost:1337").replace(
  /^ws/,
  "http",
);

/** What the Worker answered: the status (0 if it was not reached) and its JSON (or text) body. */
export interface Reply {
  readonly status: number;
  readonly data: unknown;
}

const send = (method: string, path: string, body: unknown) =>
  fetch(`${base}${path}`, {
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
