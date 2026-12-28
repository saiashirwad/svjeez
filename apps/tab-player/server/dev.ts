#!/usr/bin/env bun
// `bun run dev`: the server and Vite together, in one terminal. Ctrl-C stops both; either one exiting stops the other.
const children = [
  Bun.spawn(["bun", "--conditions", "@svjeez/source", "server/main.ts"], {
    cwd: `${import.meta.dir}/..`,
    stdio: ["inherit", "inherit", "inherit"],
  }),
  Bun.spawn(["bunx", "vite", "--port", process.env["VITE_PORT"] ?? "5190"], {
    cwd: `${import.meta.dir}/..`,
    stdio: ["inherit", "inherit", "inherit"],
  }),
];
const stop = () => {
  for (const child of children) {
    child.kill();
  }
};

process.on("SIGINT", stop);
process.on("SIGTERM", stop);
await Promise.race(children.map((child) => child.exited));
stop();
process.exitCode = Math.max(...(await Promise.all(children.map((child) => child.exited))));
