// Astro's content mapper otherwise picks Svelte's legacy constructor signature.
// Each lab mounts without props. svelte-check checks the components themselves.
declare module "@lab/*.svelte" {
  import type { JSX } from "astro/jsx-runtime";
  const island: (props: JSX.AstroComponentDirectives) => JSX.Element;
  export default island;
}
