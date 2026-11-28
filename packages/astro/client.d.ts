/// <reference types="astro/client" />
/// <reference types="@svjeez/vite/client" />

declare module "virtual:svjeez/routes" {
  const routes: Array<string>;
  export default routes;
}

declare module "virtual:svjeez/og" {
  import type { OgCard } from "@svjeez/astro/og";
  const cards: Record<string, () => Promise<{ default: OgCard }>>;
  export default cards;
}
