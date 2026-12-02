import { describe, expect, test } from "bun:test";
import { hashPassword, hashToken, newToken, verifyPassword } from "../src/auth.ts";

describe("passwords", () => {
  test("a password verifies against its own hash only", async () => {
    const stored = await hashPassword("correct horse");
    expect(stored.startsWith("pbkdf2$100000$")).toBe(true);
    expect(await verifyPassword("correct horse", stored)).toBe(true);
    expect(await verifyPassword("correct horsf", stored)).toBe(false);
  });

  test("each hash has its own salt", async () => {
    expect(await hashPassword("same")).not.toBe(await hashPassword("same"));
  });

  test("a malformed stored hash never verifies", async () => {
    expect(await verifyPassword("x", "")).toBe(false);
    expect(await verifyPassword("x", "scrypt$1$2$3")).toBe(false);
  });
});

describe("tokens", () => {
  test("a token is unguessable and prefixed; only its hash is stored", async () => {
    const [a, b] = [newToken(), newToken()];
    expect(a).toMatch(/^tab_[0-9a-f]{48}$/);
    expect(a).not.toBe(b);
    const hash = await hashToken(a);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hash).not.toContain(a);
    expect(await hashToken(a)).toBe(hash);
  });
});
