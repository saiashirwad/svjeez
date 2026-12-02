/** Better Auth on D1: email + password and anonymous accounts, plus the personal access tokens agents send as a bearer. */
import { betterAuth } from "better-auth";
import { anonymous } from "better-auth/plugins";
import type { RawD1 } from "./library.ts";

const encoder = new TextEncoder();
const hex = (bytes: ArrayBuffer | Uint8Array) =>
  Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, "0")).join("");
const unhex = (text: string) =>
  Uint8Array.from(text.match(/../g) ?? [], (pair) => Number.parseInt(pair, 16));

/** Workers cap PBKDF2 at 100,000 iterations, and scrypt (Better Auth's default) blows a Worker's CPU budget. */
const ITERATIONS = 100_000;

const pbkdf2 = async (password: string, salt: Uint8Array<ArrayBuffer>, iterations: number) =>
  new Uint8Array(
    await crypto.subtle.deriveBits(
      { name: "PBKDF2", hash: "SHA-256", salt, iterations },
      await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, [
        "deriveBits",
      ]),
      256,
    ),
  );

/** `pbkdf2$<iterations>$<salt hex>$<hash hex>`. */
export const hashPassword = async (password: string) => {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return `pbkdf2$${ITERATIONS}$${hex(salt)}$${hex(await pbkdf2(password, salt, ITERATIONS))}`;
};

export const verifyPassword = async (password: string, stored: string) => {
  const [scheme, iterations, salt, hash] = stored.split("$");
  if (scheme !== "pbkdf2" || !iterations || !salt || !hash) {
    return false;
  }
  const expected = unhex(hash);
  const actual = await pbkdf2(password, unhex(salt), Number(iterations));
  // Compare all of it, so the time does not say how much matched.
  let diff = expected.length ^ actual.length;
  for (const [index, byte] of actual.entries()) {
    diff |= byte ^ (expected[index] ?? 0);
  }
  return diff === 0;
};

/** A new personal access token. Only `hashToken` of it is stored; the caller shows it once. */
export const newToken = () => `tab_${hex(crypto.getRandomValues(new Uint8Array(24)))}`;

export const hashToken = async (token: string) =>
  hex(await crypto.subtle.digest("SHA-256", encoder.encode(token)));

export interface AuthOptions {
  readonly secret: string;
  /** The Worker's own origin: Better Auth builds its callback and cookie URLs from it. */
  readonly baseURL: string;
  /** Local dev: plain-http cookies and the Vite apps' origins. A deployed worker needs both changed. */
  readonly local: boolean;
  /** An anonymous user signed in to (or signed up as) another account: move what they had to it. */
  readonly onLinkAccount: (link: { anonymous: string; account: string }) => Promise<void>;
}

/**
 * The page is on localhost:5192 and the worker on localhost:1337: the same site, so a `Lax` cookie rides along on
 * credentialed fetches and on the WebSocket. Across sites (a deployed page on another domain) it would need
 * `SameSite=None; Secure`.
 */
export const makeAuth = (d1: RawD1, options: AuthOptions) =>
  betterAuth({
    database: d1,
    secret: options.secret,
    baseURL: options.baseURL,
    basePath: "/auth",
    trustedOrigins: options.local ? ["http://localhost:*", "http://127.0.0.1:*"] : [],
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 8,
      password: {
        hash: hashPassword,
        verify: ({ password, hash }) => verifyPassword(password, hash),
      },
    },
    plugins: [
      anonymous({
        onLinkAccount: ({ anonymousUser, newUser }) =>
          options.onLinkAccount({ anonymous: anonymousUser.user.id, account: newUser.user.id }),
      }),
    ],
    advanced: {
      defaultCookieAttributes: { httpOnly: true, sameSite: "lax", secure: !options.local },
    },
  });

export type Auth = ReturnType<typeof makeAuth>;
