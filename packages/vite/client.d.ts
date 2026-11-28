declare module "*?svjeez" {
  import type { SceneModule } from "@svjeez/vite";
  const scene: SceneModule;
  export default scene;
}

declare module "*?svjeez&inline" {
  import type { SceneModule } from "@svjeez/vite";
  const scene: SceneModule & Required<Pick<SceneModule, "svg">>;

  export default scene;
}

declare module "*?svjeez&posters" {
  import type { SceneModule } from "@svjeez/vite";
  const scene: SceneModule & Required<Pick<SceneModule, "posters">>;

  export default scene;
}

declare module "*?svjeez&posters&inline" {
  import type { SceneModule } from "@svjeez/vite";
  const scene: SceneModule & Required<Pick<SceneModule, "svg" | "posters">>;

  export default scene;
}

declare module "*?svjeez&inline&posters" {
  import type { SceneModule } from "@svjeez/vite";
  const scene: SceneModule & Required<Pick<SceneModule, "svg" | "posters">>;

  export default scene;
}
