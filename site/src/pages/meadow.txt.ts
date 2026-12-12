import source from "../scenes/meadow.ts?raw";

export const GET = () =>
  new Response(source, {
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });
