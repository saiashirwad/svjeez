import { strict as assert } from "node:assert";
import { spawn } from "node:child_process";
import { once } from "node:events";

const server = spawn("node_modules/.bin/svjeez-dev", ["scene.ts", "--port", "0"]);

try {
  let seen = "";
  let url;

  for await (const chunk of server.stdout) {
    seen += String(chunk);
    url = /at (http:\/\/localhost:\d+)/.exec(seen)?.[1];

    if (url) {
      break;
    }
  }

  assert.ok(url, "svjeez-dev did not say where it serves:\n" + seen);
  assert.equal((await fetch(url + "/")).status, 200);
  assert.equal((await fetch(url + "/client.js")).status, 200);

  const state = await (await fetch(url + "/api/state")).json();

  assert.match(state.svg ?? "", /<svg/, "the scene did not build: " + JSON.stringify(state.error));
  process.stdout.write("svjeez-dev served a scene from the installed package\n");
} finally {
  server.kill();
  await once(server, "exit");
}
