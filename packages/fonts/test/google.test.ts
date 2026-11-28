import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import {
  copyFileSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { google } from "../src/index.ts";
import { fontFixture } from "../../../fixtures/fonts.ts";

const fixture = fontFixture("ABeeZee-Regular");

const online = await fetch("https://fonts.googleapis.com/", {
  method: "HEAD",
  signal: AbortSignal.timeout(3000),
}).then(
  () => true,
  () => false,
);

const realFetch = globalThis.fetch;
let cache: string;

const stubFetch = (stub: () => Promise<Response>) => {
  globalThis.fetch = Object.assign(stub, { preconnect: realFetch.preconnect });
};

beforeEach(() => {
  cache = mkdtempSync(join(tmpdir(), "svjeez-fonts-"));
  process.env.SVJEEZ_FONTS_CACHE = cache;
});

afterEach(() => {
  globalThis.fetch = realFetch;
  delete process.env.SVJEEZ_FONTS_CACHE;
  rmSync(cache, { recursive: true, force: true });
});

describe("google", () => {
  test("invalid family and weight are rejected before fetching", async () => {
    let calls = 0;
    stubFetch(async () => {
      calls++;
      throw new Error("unexpected network");
    });

    for (const weight of [0, -1, 1001, Number.NaN, Infinity]) {
      await expect(google("ABeeZee", { weight })).rejects.toThrow("weight between 1 and 1000");
    }
    await expect(google(" ")).rejects.toThrow("non-empty");
    // @ts-expect-error a family needs a non-empty list even for untyped callers
    await expect(google.family("ABeeZee", [])).rejects.toThrow("at least one face");
    expect(calls).toBe(0);
  });

  test("a cached font loads with no network", async () => {
    copyFileSync(fixture, join(cache, "ABeeZee-400-normal.ttf"));
    stubFetch(() => {
      throw new Error("network used");
    });

    const abeezee = await google("ABeeZee", { fallback: ["serif"] });

    expect(abeezee.family).toBe("ABeeZee");
    expect(abeezee.weight).toBe(400);
    expect(abeezee.fallback).toEqual(["serif"]);
    expect(abeezee.measure("Hello", 20)).toBeGreaterThan(0);
  });

  test.skipIf(!online)("an unknown family names itself and carries Google's message", async () => {
    await expect(google("Nopeface Not A Font")).rejects.toThrow(
      /"Nopeface Not A Font" at weight 400.*400.*Font family not found/,
    );
    expect(readdirSync(cache)).toEqual([]);
  });

  test("families that differ only in punctuation get their own cache files", async () => {
    stubFetch(() => Promise.reject(new TypeError("fetch failed")));

    for (const family of ["Open Sans", "Open-Sans", "Open_Sans"]) {
      await google(family).catch(() => {});
    }

    const paths = new Set<string>();

    for (const family of ["Open Sans", "Open-Sans", "Open_Sans"]) {
      await google(family).catch((error: unknown) => {
        if (!(error instanceof Error)) {
          throw error;
        }
        paths.add(/(\S+\.ttf)/.exec(error.message)![1]!);
      });
    }

    expect(paths.size).toBe(3);
  });

  test("a torn cached file is fetched again and replaced", async () => {
    const whole = readFileSync(fixture);
    writeFileSync(join(cache, "ABeeZee-400-normal.ttf"), whole.subarray(0, whole.length >> 1));
    stubFetch(async () => new Response(whole));
    globalThis.fetch = Object.assign(
      async (url: string | URL | Request) =>
        String(url).includes("googleapis")
          ? new Response("@font-face { src: url(https://fonts.gstatic.com/a.ttf) }")
          : new Response(whole),
      { preconnect: realFetch.preconnect },
    );

    const abeezee = await google("ABeeZee");

    expect(abeezee.measure("Hello", 20)).toBeGreaterThan(0);
    expect(readFileSync(join(cache, "ABeeZee-400-normal.ttf")).length).toBe(whole.length);
  });

  test("two loads of one font at once share a download", async () => {
    const whole = readFileSync(fixture);
    let fetches = 0;

    globalThis.fetch = Object.assign(
      async (url: string | URL | Request) => {
        fetches++;

        return String(url).includes("googleapis")
          ? new Response("@font-face { src: url(https://fonts.gstatic.com/a.ttf) }")
          : new Response(whole);
      },
      { preconnect: realFetch.preconnect },
    );

    await Promise.all([google("ABeeZee"), google("ABeeZee", { fallback: ["serif"] })]);

    expect(fetches).toBe(2);
    expect(readdirSync(cache)).toEqual(["ABeeZee-400-normal.ttf"]);
  });

  test("when Google serves WOFF2, as it does to a browser, the TTF comes from Fontsource", async () => {
    const whole = readFileSync(fixture);
    const asked: Array<string> = [];

    globalThis.fetch = Object.assign(
      async (url: string | URL | Request) => {
        asked.push(String(url));

        if (String(url).includes("googleapis")) {
          return new Response("@font-face { src: url(https://fonts.gstatic.com/a.woff2) }");
        }

        return String(url).includes("gstatic")
          ? new Response("wOF2 not a ttf")
          : new Response(whole);
      },
      { preconnect: realFetch.preconnect },
    );

    const mono = await google("Geist Mono", { weight: 600 });

    expect(mono.measure("Hello", 20)).toBeGreaterThan(0);
    expect(asked.at(-1)).toBe(
      "https://cdn.jsdelivr.net/fontsource/fonts/geist-mono@latest/latin-600-normal.ttf",
    );
    expect(readdirSync(cache)).toEqual(["Geist-Mono-600-normal.ttf"]);
  });

  test("when the fallback has no TTF either, the error names its URL", async () => {
    globalThis.fetch = Object.assign(
      async (url: string | URL | Request) => {
        if (String(url).includes("googleapis")) {
          return new Response("@font-face { src: url(https://fonts.gstatic.com/a.woff2) }");
        }

        return String(url).includes("gstatic")
          ? new Response("wOF2 not a ttf")
          : new Response("Not Found", { status: 404 });
      },
      { preconnect: realFetch.preconnect },
    );

    await expect(google("ABeeZee")).rejects.toThrow(
      /not a font, and the TTF fallback https:\/\/cdn\.jsdelivr\.net\/fontsource\/fonts\/abeezee@latest\/latin-400-normal\.ttf answered HTTP 404/,
    );
    expect(readdirSync(cache)).toEqual([]);
  });

  test("a failed network on a cold cache names the family and the cache path", async () => {
    stubFetch(() => Promise.reject(new TypeError("fetch failed")));

    await expect(google("ABeeZee")).rejects.toThrow(
      new RegExp(
        `"ABeeZee".*${join(cache, "ABeeZee-400-normal.ttf").replaceAll(".", String.raw`\.`)}`,
      ),
    );
  });

  test.skipIf(!online)(
    "a real load measures text, caches the file, and groups into a family",
    async () => {
      const family = await google.family("ABeeZee", [
        { weight: 400 },
        { weight: 400, italic: true },
      ]);

      expect(family.face(400).measure("Hello", 20)).toBeGreaterThan(0);
      expect(readdirSync(cache).sort()).toEqual([
        "ABeeZee-400-italic.ttf",
        "ABeeZee-400-normal.ttf",
      ]);
    },
  );
});
