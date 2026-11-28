import { loadTypeGpu } from "svjeez/render";

await loadTypeGpu(import.meta.dir, {
  include:
    /\/examples\/(?:gpu-card\/(?!.*\/node_modules\/).*\.[cm]?[jt]sx?|field-site\/scenes\/fields\.tsx)$/,
});
