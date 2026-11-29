import { SceneError } from "../model/scene-error";
import { traced } from "./identity";
import { checkName } from "./names";
import { centered } from "./layout";
import type { Child, Common, SceneElement } from "./nodes";

export interface SlotProps extends Common {
  /** The name page code finds the slot by, with `scene.slot(name)`. Each slot in a scene has its own. */
  readonly name: string;
  readonly width: number;
  readonly height: number;
}

const isLength = (value: number) => value > 0 && Number.isFinite(value);

const makeSlot = (
  who: string,
  { name, width, height, ...props }: SlotProps,
  children?: Child,
): Extract<SceneElement, { readonly type: "group" }> => {
  checkName(
    name,
    who,
    `${who === "shader()" ? "shader" : "slot"}({ name: "field", width: 240, height: 160 })`,
  );

  if (!isLength(width) || !isLength(height)) {
    throw new SceneError(
      `${who} named "${name}" needs a width and a height above 0, got ${width} by ${height}.`,
      "Give it the size of the box the page fills.",
    );
  }

  return { ...centered(who)({ ...props, width, height }, children), slot: name };
};

export const shaderSlot = (
  props: SlotProps,
  children?: Child,
): Extract<SceneElement, { readonly type: "group" }> => makeSlot("shader()", props, children);

/**
 * A box of `width` by `height` that page code can fill with its own HTML, such as a canvas: `scene.slot(name).host(node)`
 * puts the node in the box, where the scene's layout, motion and clocks move it. It lays out like a `center()` of that
 * size, and draws its children until the page hosts something. It is written as a `<g data-slot="name"
 * data-slot-box="x y width height">` around the children, the box in the group's own units.
 */
export const slot = (props: SlotProps, children?: Child): SceneElement =>
  traced(makeSlot("slot()", props, children), "slot");
