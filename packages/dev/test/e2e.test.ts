import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { chromium } from "playwright-core";
import type { Browser, Page } from "playwright-core";
import type { StateView } from "../src/api.ts";

declare global {
  interface Window {
    /** What the page exposes for scripts that drive it. */
    readonly svjeezDev: {
      readonly state: () => StateView | undefined;
      readonly commit: (key: string, value: number) => Promise<void>;
    };
  }
}

const fixture = new URL("./fixtures/pulse.ts", import.meta.url).pathname;
const main = new URL("../src/main.ts", import.meta.url).pathname;
const dir = new URL("./.e2e-" + process.pid + "/", import.meta.url).pathname;
const file = dir + "pulse.ts";

let original = "";
let server: Bun.Subprocess<"ignore", "pipe", "inherit">;
let browser: Browser;
let base = "";

/** The address the server says it listens at, from its log. */
const addressOf = async (stream: ReadableStream<Uint8Array>): Promise<string> => {
  const decoder = new TextDecoder();
  let seen = "";

  for await (const chunk of stream) {
    seen += decoder.decode(chunk);
    const found = /at (http:\/\/localhost:\d+)/.exec(seen);

    if (found?.[1]) {
      return found[1];
    }
  }

  throw new Error("The server stopped before it listened:\n" + seen);
};

/** The value the page shows for a control. */
const valueOn = (page: Page, key: string) =>
  page.evaluate(
    (key) => window.svjeezDev.state()?.controls.find((control) => control.key === key)?.value,
    key,
  );

const waitFor = (page: Page, key: string, value: number) =>
  page.waitForFunction(
    ([key, value]) =>
      window.svjeezDev.state()?.controls.find((control) => control.key === key)?.value === value,
    [key, value] as const,
  );

beforeAll(async () => {
  original = await Bun.file(fixture).text();
  await Bun.write(file, original);
  server = Bun.spawn(["bun", "--conditions", "@svjeez/source", main, file, "--port", "0"], {
    stdout: "pipe",
    stderr: "inherit",
  });
  base = await addressOf(server.stdout);
  browser = await chromium.launch();
});

afterAll(async () => {
  await browser?.close();
  server?.kill();
  await server?.exited;
  await Bun.$`rm -rf ${dir}`.quiet();
});

describe("the dev server in a browser", () => {
  test("a commit writes the file, every open page follows it, and undo puts it back", async () => {
    const page = await browser.newPage();
    const other = await browser.newPage();

    for (const each of [page, other]) {
      await each.goto(base);
      await each.waitForSelector("#art svg");
      await waitFor(each, "RADIUS", 24);
    }

    await page.evaluate(() => window.svjeezDev.commit("RADIUS", 30));
    expect(await Bun.file(file).text()).toBe(
      original.replace("const RADIUS = 24;", "const RADIUS = 30;"),
    );
    expect(await valueOn(page, "RADIUS")).toBe(30);
    await waitFor(other, "RADIUS", 30);

    await page.click("#undo");
    await waitFor(page, "RADIUS", 24);
    await waitFor(other, "RADIUS", 24);
    expect(await Bun.file(file).text()).toBe(original);
  });

  test("a file edited by hand reaches the page through the event stream", async () => {
    const page = await browser.newPage();

    await page.goto(base);
    await waitFor(page, "RADIUS", 24);
    await Bun.write(file, original.replace("const RADIUS = 24;", "const RADIUS = 18;"));
    await waitFor(page, "RADIUS", 18);
    await Bun.write(file, original);
    await waitFor(page, "RADIUS", 24);
  });
});
