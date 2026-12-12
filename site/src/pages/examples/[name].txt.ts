import type { GetStaticPaths } from "astro";
import { examples } from "../../examples";

import { exampleSource } from "../../exampleSources";

export const getStaticPaths = (() =>
  examples.map(({ name }) => ({
    params: { name },
    props: { source: exampleSource(name) },
  }))) satisfies GetStaticPaths;

export const GET = ({ props }: { props: { source: string } }) =>
  new Response(props.source, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
