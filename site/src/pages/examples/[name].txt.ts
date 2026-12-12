import type { GetStaticPaths } from "astro";
import { examples } from "../../examples";

const files = import.meta.glob<string>("../../../../examples/*/index.ts", {
  query: "?raw",
  import: "default",
  eager: true,
});

export const getStaticPaths = (() =>
  examples.map(({ name }) => ({
    params: { name },
    props: { source: files[`../../../../examples/${name}/index.ts`] },
  }))) satisfies GetStaticPaths;

export const GET = ({ props }: { props: { source: string } }) =>
  new Response(props.source, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
