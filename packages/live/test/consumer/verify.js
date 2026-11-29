import { strict as assert } from "node:assert";
import { BrowserRunner, Builder, Session, compile, edit, parse } from "@svjeez/live";
import { Effect } from "effect";

const scene = `import { scene, shape } from "svjeez";

export default scene({ size: [100, 80] }, () => shape({ id: "bg", fill: "#fff", width: 30 }));
`;

const parsed = Effect.runSync(parse({ "scene.ts": scene }));

const { files } = Effect.runSync(
  edit(parsed, [{ op: "set", target: "bg", prop: "width", value: 40 }]),
);

assert.equal(files["scene.ts"], scene.replace("width: 30", "width: 40"));

for (const value of [BrowserRunner, Builder, Session, compile]) {
  assert.ok(value);
}

process.stdout.write("parsed a scene and edited it with a minimal diff\n");
