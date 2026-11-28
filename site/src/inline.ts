import { emitSvg } from "svjeez/render";

/**
 * A scene's SVG to inline in the page, so it paints with the page's colors: its `ink` is currentColor and its `bg`, if it
 * has one, the page's. The prefix keeps its ids apart from other inlined scenes'.
 */
export const inline = (scene: Parameters<typeof emitSvg>[0], prefix: string) =>
  emitSvg(scene, {
    prefix,
    resolve: { ink: "currentColor", ...("bg" in scene.tokens && { bg: "inherit" }) },
  });
