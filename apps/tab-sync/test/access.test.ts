import { describe, expect, test } from "bun:test";
import { accessOf, verdict } from "../src/access.ts";

describe("accessOf", () => {
  const score = { owner: "ann" };

  test("the owner is the owner, whatever a grant says", () => {
    expect(accessOf(score, "ann", null)).toBe("owner");
    expect(accessOf(score, "ann", "viewer")).toBe("owner");
  });

  test("a grant gives its role", () => {
    expect(accessOf(score, "bob", "viewer")).toBe("viewer");
    expect(accessOf(score, "bob", "editor")).toBe("editor");
  });

  test("a stranger has no access", () => {
    expect(accessOf(score, "eve", null)).toBeUndefined();
  });
});

describe("verdict", () => {
  test("no access is missing, for reads and writes", () => {
    expect(verdict(undefined, "GET")).toBe("missing");
    expect(verdict(undefined, "POST")).toBe("missing");
  });

  test("a viewer reads but cannot write", () => {
    expect(verdict("viewer", "GET")).toBe("ok");
    expect(verdict("viewer", "POST")).toBe("forbidden");
    expect(verdict("viewer", "DELETE")).toBe("forbidden");
  });

  test("owners and editors do both", () => {
    for (const access of ["owner", "editor"] as const) {
      expect(verdict(access, "GET")).toBe("ok");
      expect(verdict(access, "POST")).toBe("ok");
    }
  });
});
