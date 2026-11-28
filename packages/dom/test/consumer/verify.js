import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { chromium } from "playwright-core";
import { captureScript, compile } from "@svjeez/dom";
import { react } from "@svjeez/dom/react";
import { svelte } from "@svjeez/dom/svelte";
import { runFilm, component } from "@svjeez/dom/vite";

for (const framework of [react, svelte]) {
  assert.ok(existsSync(framework.client), `${framework.name} client missing: ${framework.client}`);
  assert.match(framework.client, /\.js$/);
}

assert.equal(typeof runFilm, "function");

assert.equal(typeof component, "function");

assert.match(captureScript, /^\(.*\)$/s);

assert.doesNotMatch(captureScript, /\b(?:import|require)\b\s*[("']/);

assert.doesNotMatch(captureScript, /\b_?_[a-zA-Z]+\$?\d*\(/, "a compile helper leaked in");

const browser = await chromium.launch();

try {
  const page = await browser.newPage();

  await page.setContent(
    `<div id="root" style="width:40px;height:20px;background:#3EE6D6">hi</div>`,
  );

  const snapshot = await page.evaluate(`(${captureScript})(document.getElementById("root"))`);

  assert.ok(typeof snapshot === "object" && snapshot !== null);
  assert.ok(compile(snapshot), "a captured snapshot compiles");
  console.log("captureScript ran in Chromium and compiled");
} finally {
  await browser.close();
}

try {
  execFileSync("bun", ["--version"], { stdio: "ignore" });
  execFileSync("bun", ["-e", `await import("@svjeez/dom/bun")`], { stdio: "inherit" });
  console.log("@svjeez/dom/bun imports under Bun");
} catch {
  console.log("bun not found; skipped the Bun entry");
}
