import { describe, expect, test } from "bun:test";
import { Schema } from "effect";
import { guest, read } from "./session.ts";

const BASE = "http://localhost:1337";
const up = await fetch(`${BASE}/me`).then(
  () => true,
  () => false,
);
const Score = Schema.Struct({
  id: Schema.String,
  title: Schema.String,
  tags: Schema.Array(Schema.String),
  role: Schema.String,
});
const Library = Schema.Struct({ scores: Schema.Array(Score) });
const fresh = () => crypto.randomUUID().replaceAll("-", "").slice(0, 12);
const put = (session: Awaited<ReturnType<typeof guest>>, id: string, body: unknown = {}) =>
  session.fetch(`${BASE}/scores/${id}`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });

// These run against `bun run dev` (the Worker on :1337), as the other session tests do; without it they are skipped.
describe.skipIf(!up)("PUT /scores/:id, a score made under the client's own id", () => {
  test("makes it, owned by the caller, and answers the same again", async () => {
    const ann = await guest(BASE);
    const id = fresh();
    const made = await put(ann, id, { title: "Offline riff", tags: ["a"] });

    expect(made.status).toBe(201);
    expect((await read(made, Score)).role).toBe("owner");
    const again = await put(ann, id, { title: "Another title" });

    expect(again.status).toBe(200);
    expect((await read(again, Score)).title).toBe("Offline riff");
    const listed = await read(await ann.fetch(`${BASE}/scores`), Library);

    expect(listed.scores.filter((score) => score.id === id)).toHaveLength(1);
    expect((await ann.fetch(`${BASE}/scores/${id}`)).status).toBe(200);
  });

  test("an id that is someone else's is a conflict, and stays theirs", async () => {
    const [ann, bob] = [await guest(BASE), await guest(BASE)];
    const id = fresh();

    expect((await put(ann, id, { title: "Ann's" })).status).toBe(201);
    expect((await put(bob, id, { title: "Bob's" })).status).toBe(409);
    expect((await bob.fetch(`${BASE}/scores/${id}`)).status).toBe(404);
    expect((await read(await ann.fetch(`${BASE}/scores`), Library)).scores[0]?.title).toBe("Ann's");
  });

  test("a bad id or body is refused, and a made id is not another route's", async () => {
    const ann = await guest(BASE);

    expect((await put(ann, "not-an-id")).status).toBe(400);
    expect((await put(ann, fresh(), { title: "" })).status).toBe(400);
    expect((await put(ann, fresh(), { tags: "x" })).status).toBe(400);
    expect((await fetch(`${BASE}/scores/${fresh()}`, { method: "PUT" })).status).toBe(401);
  });

  test("the queued rename, tag and delete that follow it each work, twice", async () => {
    const ann = await guest(BASE);
    const id = fresh();
    const json = { "content-type": "application/json" };

    await put(ann, id, { title: "Untitled" });
    for (let run = 0; run < 2; run++) {
      const patched = await ann.fetch(`${BASE}/scores/${id}`, {
        method: "PATCH",
        headers: json,
        body: JSON.stringify({ title: "Blues", tags: ["x"] }),
      });

      expect(patched.status).toBe(200);
    }
    const mine = (await read(await ann.fetch(`${BASE}/scores`), Library)).scores[0];

    expect([mine?.title, mine?.tags]).toEqual(["Blues", ["x"]]);
    expect((await ann.fetch(`${BASE}/scores/${id}`, { method: "DELETE" })).status).toBe(200);
    expect((await ann.fetch(`${BASE}/scores/${id}`, { method: "DELETE" })).status).toBe(404);
  });
});
