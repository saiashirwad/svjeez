import { required } from "./required";
import type { ExampleName } from "./examples";

const files = import.meta.glob<string>("../../examples/*/index.ts", {
  query: "?raw",
  import: "default",
  eager: true,
});

export const exampleSource = (name: ExampleName) =>
  required(files[`../../examples/${name}/index.ts`]);
