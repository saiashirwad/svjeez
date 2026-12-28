import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Effect, ManagedRuntime, Schema } from "effect";
import { HttpServer } from "effect/http";
import { ZERO } from "../model/piece.ts";
import type { Piece } from "../model/piece.ts";
import { ClientFrame, LogPage, PieceExport, PieceSummary, ServerFrame } from "../model/protocol.ts";
import type { ClientMessage, ServerMessage } from "../model/protocol.ts";
import { serve } from "./app.ts";

const runtime = ManagedRuntime.make(serve({ port: 0, db: ":memory:" }));
let base = "";

beforeAll(async () => {
  const address = await runtime.runPromise(
    Effect.gen(function* () {
      return (yield* HttpServer.HttpServer).address;
    }),
  );
  base = "port" in address ? `localhost:${address.port}` : "";
});
afterAll(() => runtime.dispose());

const decode = Schema.decodeUnknownSync(ServerFrame);
const encode = Schema.encodeSync(ClientFrame);

const api = async (method: string, path: string, body?: unknown) => {
  const response = await fetch(`http://${base}/api${path}`, {
    method,
    headers: { "content-type": "application/json" },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });
  const text = await response.text();
  const json: unknown = text === "" ? undefined : JSON.parse(text);

  return { status: response.status, json };
};
const summaryOf = Schema.decodeUnknownSync(PieceSummary);
const exportOf = async (id: string) =>
  Schema.decodeUnknownSync(PieceExport)((await api("GET", `/pieces/${id}/export`)).json);

/** A page: a socket on one piece, with everything the server sent it. */
const page = async (piece: string, tab: string) => {
  const socket = new WebSocket(`ws://${base}/ws`);
  const inbox: Array<ServerMessage> = [];
  let seen = 0;
  socket.addEventListener("message", (event) => inbox.push(decode(String(event.data))));
  await new Promise((resolve) => {
    socket.addEventListener("open", resolve);
  });
  const send = (message: ClientMessage) => socket.send(encode(message));
  /** The next message, after those already taken, that `match` accepts. */
  const next = async <T extends ServerMessage["_tag"]>(
    tag: T,
    match: (message: Extract<ServerMessage, { _tag: T }>) => boolean = () => true,
  ): Promise<Extract<ServerMessage, { _tag: T }>> => {
    const is = (message: ServerMessage): message is Extract<ServerMessage, { _tag: T }> =>
      message._tag === tag;
    for (let waited = 0; waited < 3000; waited += 10) {
      for (; seen < inbox.length; seen++) {
        const message = inbox[seen];
        if (message !== undefined && is(message) && match(message)) {
          seen++;
          return message;
        }
      }
      await Bun.sleep(10);
    }
    throw new Error(`no ${tag} came`);
  };
  send({ _tag: "Hello", piece, tab });
  const snapshot = await next("Snapshot");

  return { socket, send, next, snapshot, close: () => socket.close() };
};

/** A chord mark at the start of a measure, as a one-op submission. */
const chord = (piece: Piece, measure: number, name: string, opId: string, at: number) => ({
  _tag: "Submit" as const,
  opId,
  group: opId,
  label: "",
  base: at,
  ops: [
    {
      _tag: "SetHarmony" as const,
      measure: piece.measures[measure]?.id ?? piece.measures[0]!.id,
      at: ZERO,
      chord: name,
    },
  ],
});

const Reply = Schema.Struct({
  result: Schema.optionalKey(
    Schema.Struct({
      content: Schema.optionalKey(Schema.Array(Schema.Struct({ text: Schema.String }))),
      isError: Schema.optionalKey(Schema.Boolean),
      tools: Schema.optionalKey(Schema.Array(Schema.Struct({ name: Schema.String }))),
    }),
  ),
});
const decodeReply = Schema.decodeUnknownSync(Reply);

/** A JSON-RPC request to the MCP endpoint, in a session once there is one. */
const post = async (body: Schema.Json, session?: string) => {
  const response = await fetch(`http://${base}/mcp`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      ...(session !== undefined && {
        "mcp-session-id": session,
        "mcp-protocol-version": "2025-06-18",
      }),
    },
    body: JSON.stringify(body),
  });
  const text = await response.text();

  return {
    session: response.headers.get("mcp-session-id") ?? "",
    reply: text === "" ? {} : decodeReply(JSON.parse(text)),
  };
};

/** An MCP client: initialized once, then tool calls by name. */
const mcp = async () => {
  const { session } = await post({
    jsonrpc: "2.0",
    id: 0,
    method: "initialize",
    params: {
      protocolVersion: "2025-06-18",
      capabilities: {},
      clientInfo: { name: "test", version: "1" },
    },
  });
  await post({ jsonrpc: "2.0", method: "notifications/initialized" }, session);
  let id = 1;

  return {
    list: async () =>
      (
        (await post({ jsonrpc: "2.0", id: id++, method: "tools/list" }, session)).reply.result
          ?.tools ?? []
      ).map((tool) => tool.name),
    call: async (name: string, args: { readonly [key: string]: Schema.Json }) => {
      const { reply } = await post(
        { jsonrpc: "2.0", id: id++, method: "tools/call", params: { name, arguments: args } },
        session,
      );

      return {
        text: reply.result?.content?.[0]?.text ?? "",
        error: reply.result?.isError === true,
      };
    },
  };
};

const newPiece = async (title: string) =>
  summaryOf(
    (
      await api("POST", "/pieces", {
        _tag: "FromText",
        title,
        text: "q 0/1 2/1 3/1 5/1 |\nq 5/2 3/2 1/2 0/2 |\nh 0/3 2/3 |",
      })
    ).json,
  ).id;

describe("the socket", () => {
  test("two pages' concurrent edits converge", async () => {
    const id = await newPiece("Concurrent");
    const [a, b] = [await page(id, "a"), await page(id, "b")];
    a.send(chord(a.snapshot.piece, 0, "Dm7", "a1", 0));
    b.send(chord(b.snapshot.piece, 1, "G7", "b1", 0));
    for (const p of [a, b]) {
      await p.next("Entries", (m) => m.entries.some((e) => e.opId === "a1"));
    }
    for (const p of [a, b]) {
      await p.next("Entries", (m) => m.entries.some((e) => e.opId === "b1"));
    }
    const body = await exportOf(id);
    expect(body.piece.measures.map((m) => m.harmony[0]?.chord)).toEqual(["Dm7", "G7", undefined]);
    expect(body.log.map((e) => e.seq)).toEqual([1, 2]);
    a.close();
    b.close();
  });

  test("undo takes back only this tab's group", async () => {
    const id = await newPiece("Undo");
    const [a, b] = [await page(id, "a"), await page(id, "b")];
    a.send(chord(a.snapshot.piece, 0, "Dm7", "a1", 0));
    await b.next("Entries");
    b.send(chord(b.snapshot.piece, 1, "G7", "b1", 1));
    await a.next("Entries", (m) => m.entries.some((e) => e.opId === "b1"));
    a.send({ _tag: "Undo", opId: "a-undo" });
    const undone = await b.next("Entries", (m) => m.entries.some((e) => e.opId === "a-undo"));
    expect(undone.entries[0]?.undoes).toBe("a1");
    expect(undone.entries[0]?.label).toBe("Undo: Dm7 in m. 1");
    const body = await exportOf(id);
    expect(body.piece.measures[0]?.harmony).toEqual([]);
    expect(body.piece.measures[1]?.harmony[0]?.chord).toBe("G7");
    a.send({ _tag: "Undo", opId: "a-undo-2" });
    expect((await a.next("Rejected")).reason).toBe("Nothing to undo.");
    a.close();
    b.close();
  });

  test("a resent submission gets the entries it made, and logs nothing new", async () => {
    const id = await newPiece("Resend");
    const a = await page(id, "a");
    const submit = chord(a.snapshot.piece, 0, "Dm7", "same", 0);
    a.send(submit);
    const first = await a.next("Entries");
    a.send(submit);
    const again = await a.next("Entries");
    expect(again.entries).toEqual(first.entries);
    expect(
      Schema.decodeUnknownSync(LogPage)((await api("GET", `/pieces/${id}/log`)).json).entries,
    ).toHaveLength(1);
    a.close();
  });

  test("a take proposed by an agent is kept as one group", async () => {
    const id = await newPiece("Takes");
    const a = await page(id, "a");
    const agent = await mcp();
    const proposed = await agent.call("tab_propose", {
      piece: id,
      measures: "2",
      takes: [{ label: "Bebop", notes: "@G7 e G3 B3 D4 F4 A4 G4 F4 D4 |" }],
    });
    expect(proposed.error).toBe(false);
    const { takes } = await a.next("Takes");
    expect(takes.map((t) => t.label)).toEqual(["Bebop"]);
    a.send({ _tag: "KeepTake", opId: "keep", group: "keep", take: takes[0]!.id });
    const kept = await a.next("Entries");
    expect(kept.entries.every((e) => e.label === "Kept take 'Bebop' for m. 2")).toBe(true);
    const body = await exportOf(id);
    expect(body.piece.measures[1]?.beats).toHaveLength(8);
    expect(body.piece.measures[1]?.harmony[0]?.chord).toBe("G7");
    a.close();
  });
});

describe("the library", () => {
  test("creates, renames, exports, imports and deletes", async () => {
    const id = await newPiece("Library");
    const renamed = await api("PATCH", `/pieces/${id}`, { title: "Renamed" });
    expect(summaryOf(renamed.json)).toMatchObject({ id, title: "Renamed", measures: 3, seq: 1 });
    const listed = Schema.decodeUnknownSync(Schema.Struct({ pieces: Schema.Array(PieceSummary) }))(
      (await api("GET", "/pieces")).json,
    );
    expect(listed.pieces.some((p) => p.id === id)).toBe(true);
    const copy = summaryOf(
      (await api("POST", "/pieces/import", (await api("GET", `/pieces/${id}/export`)).json)).json,
    );
    expect(copy).toMatchObject({ title: "Renamed", measures: 3, seq: 1 });
    expect(copy.id).not.toBe(id);
    expect((await api("DELETE", `/pieces/${id}`)).status).toBe(204);
    expect((await api("GET", `/pieces/${id}/export`)).status).toBe(404);
    expect((await api("POST", "/pieces", { _tag: "FromText", text: "q 0/9 |" })).status).toBe(422);
  });

  test("a blank piece is one measure of rests in its meter", async () => {
    const made = await api("POST", "/pieces", { _tag: "Blank", meter: { beats: 3, unit: 4 } });
    const body = await exportOf(summaryOf(made.json).id);
    expect(body.piece.measures[0]?.beats).toHaveLength(3);
  });
});

describe("MCP", () => {
  test("lists the tools", async () => {
    const tools = await (await mcp()).list();
    expect(tools).toEqual([
      "tab_pieces",
      "tab_read",
      "tab_analyze",
      "tab_propose",
      "tab_apply",
      "tab_run",
      "tab_new_piece",
      "tab_set",
      "tab_drill",
      "tab_next_message",
      "tab_reply",
      "tab_save_tool",
    ]);
  });

  test("tab_apply edits the piece as one agent group the page sees", async () => {
    const id = await newPiece("Apply");
    const a = await page(id, "a");
    const agent = await mcp();
    const applied = await agent.call("tab_apply", {
      piece: id,
      measures: "1",
      text: "@Cmaj7 h 3/5+2/4 h 0/3 |",
      label: "Voicing",
    });
    expect(applied.error).toBe(false);
    expect(applied.text).toContain("# m.1");
    const entries = (await a.next("Entries")).entries;
    expect(entries[0]).toMatchObject({ author: "agent", label: "Voicing" });
    const read = await agent.call("tab_read", { piece: id, measures: "1" });
    expect(read.text).toContain("@Cmaj7 h 3/5+2/4 0/3 | # m.1");
    a.close();
  });

  test("tab_set retunes, keeping pitches", async () => {
    const id = await newPiece("Retune");
    const agent = await mcp();
    await agent.call("tab_set", { piece: id, tuning: ["D", "B", "G", "D", "A", "D"] });
    const read = await agent.call("tab_read", { piece: id, measures: "1" });
    expect(read.text).toContain("Tuning: D B G D A D");
    expect(read.text).toContain("q 2/1 4/1 5/1 7/1 | # m.1");
  });

  test("a message from the page reaches tab_next_message, and tab_reply answers it", async () => {
    const id = await newPiece("Talk");
    const a = await page(id, "a");
    const agent = await mcp();
    const waiting = agent.call("tab_next_message", { timeout_s: 5 });
    await Bun.sleep(50);
    expect((await a.next("Presence", (m) => m.agents.length > 0)).agents[0]?.name).toBe("test");
    const span = {
      from: { measure: a.snapshot.piece.measures[1]!.id, at: ZERO },
      to: { measure: a.snapshot.piece.measures[1]!.id, at: "end" as const },
    };
    a.send({ _tag: "Say", id: "m1", text: "Make it swing", span });
    const asked = Schema.decodeSync(
      Schema.fromJsonString(
        Schema.Struct({
          message: Schema.String,
          piece: Schema.String,
          measures: Schema.NullOr(Schema.String),
          text: Schema.String,
          passage: Schema.NullOr(Schema.String),
        }),
      ),
    )((await waiting).text);
    expect(asked).toMatchObject({ message: "m1", piece: id, measures: "2", text: "Make it swing" });
    expect(asked.passage).toContain("# m.2");
    const replied = await agent.call("tab_reply", {
      message: "m1",
      text: "Here you go",
      take_ids: [],
    });
    expect(replied.text).toBe("Sent.");
    const { messages } = await a.next("Messages", (m) => m.messages.length === 2);
    expect(messages.map((m) => [m.from, m.text])).toEqual([
      ["you", "Make it swing"],
      ["agent", "Here you go"],
    ]);
    a.close();
  });

  test("tab_run's changed measures become a take", async () => {
    const id = await newPiece("Run");
    const agent = await mcp();
    const ran = await agent.call("tab_run", {
      piece: id,
      measures: "2",
      code: "const beats = tab.beatsIn(score, range).map((b) => ({ ...b, notes: b.notes.map((n) => ({ ...n, fret: n.fret + 2 })) })); return tab.replaceBeats(score, range, beats).score;",
    });
    expect(ran.text).toContain("for m. 2 (1 measure)");
    const body = await exportOf(id);
    expect(body.takes).toHaveLength(1);
    expect(body.log).toHaveLength(0);
  });
});
