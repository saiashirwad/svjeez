import { expect } from "bun:test";

const server = Bun.spawn(["node_modules/.bin/svjeez-dev", "scene.ts", "--port", "0"], {
  stdout: "pipe",
});

try {
  let seen = "";
  let url: string | undefined;

  for await (const chunk of server.stdout.pipeThrough(new TextDecoderStream())) {
    seen += chunk;
    url = /at (http:\/\/localhost:\d+)/.exec(seen)?.[1];

    if (url) {
      break;
    }
  }

  if (!url) {
    throw new Error("svjeez-dev did not say where it serves:\n" + seen);
  }
  expect((await fetch(url + "/")).status).toBe(200);
  expect((await fetch(url + "/client.js")).status).toBe(200);

  const state: { svg?: string; error?: string } = await (await fetch(url + "/api/state")).json();

  if (!state.svg?.includes("<svg")) {
    throw new Error("The scene did not build: " + state.error);
  }
  console.log("svjeez-dev served a scene from the installed package");
} finally {
  server.kill();
  await server.exited;
}
