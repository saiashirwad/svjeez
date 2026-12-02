// Signing in for the tests that run against `bun run dev`: a guest account, its cookie, and scores made through the API.
export const ORIGIN = "http://localhost:5192";

import { Schema } from "effect";

/** The `name=value` of every cookie a response set. */
const cookiesOf = (response: Response) =>
  response.headers
    .getSetCookie()
    .map((cookie) => cookie.slice(0, cookie.indexOf(";")))
    .join("; ");

/** A JSON response, decoded: a body of the wrong shape fails the test where it was read. */
export const read = async <A>(response: Response, schema: Schema.Decoder<A>) =>
  Schema.decodeUnknownSync(schema)(await response.json());

const Created = Schema.Struct({ id: Schema.String });
const SignedIn = Schema.Struct({ user: Created });

export interface Session {
  readonly user: string;
  /** Sent as `cookie` (and an allowed `origin`), as the page's browser would. */
  readonly headers: Record<string, string>;
  readonly fetch: (url: string, init?: RequestInit) => Promise<Response>;
  /** A new score owned by this session; returns its id. */
  readonly create: (title?: string) => Promise<string>;
}

const sessionOf = (base: string, cookie: string, user: string): Session => {
  const headers = { cookie, origin: ORIGIN };
  /** The session's headers, under any the request sets itself. */
  const sent = (own: HeadersInit | undefined) => {
    const merged = new Headers(headers);
    new Headers(own).forEach((value, name) => merged.set(name, value));
    return merged;
  };
  const fetchAs: Session["fetch"] = (url, init) =>
    fetch(url, { ...init, headers: sent(init?.headers) });
  return {
    user,
    headers,
    fetch: fetchAs,
    create: async (title = "test score") => {
      const made = await fetchAs(`${base}/scores`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ title }),
      });
      if (made.status !== 201) {
        throw new Error(`POST /scores answered ${made.status}`);
      }
      return (await read(made, Created)).id;
    },
  };
};

/** A WebSocket that sends `headers` on its upgrade (a browser sends the cookie by itself; bun needs telling). */
export const openSocket = (url: string, headers: Record<string, string>) =>
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- bun's WebSocket takes headers; the DOM typings do not know
  new WebSocket(url, { headers } as never);

/** A new guest account. */
export const guest = async (base: string) => {
  const response = await fetch(`${base}/auth/sign-in/anonymous`, {
    method: "POST",
    headers: { origin: ORIGIN },
  });
  if (!response.ok) {
    throw new Error(`sign-in/anonymous answered ${response.status}`);
  }
  const { user } = await read(response, SignedIn);
  return sessionOf(base, cookiesOf(response), user.id);
};

/** Signs in to an existing email account. */
export const signIn = async (base: string, email: string, password: string) => {
  const response = await fetch(`${base}/auth/sign-in/email`, {
    method: "POST",
    headers: { origin: ORIGIN, "content-type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  if (!response.ok) {
    throw new Error(`sign-in/email answered ${response.status}`);
  }
  const { user } = await read(response, SignedIn);
  return sessionOf(base, cookiesOf(response), user.id);
};
