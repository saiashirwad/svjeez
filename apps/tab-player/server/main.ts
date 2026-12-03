#!/usr/bin/env bun
// The tab player's one server: the library, the page's socket and agents' MCP. TAB_PORT (5300) and TAB_DB pick where.
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { BunRuntime } from "@effect/platform-bun";
import { Layer } from "effect";
import { serve } from "./app.ts";

const db = process.env["TAB_DB"] ?? join(import.meta.dir, "..", ".data", "tabs.sqlite");

mkdirSync(dirname(db), { recursive: true });
Layer.launch(serve({ port: Number(process.env["TAB_PORT"] ?? 5300), db })).pipe(BunRuntime.runMain);
