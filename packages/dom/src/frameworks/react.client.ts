import { createElement } from "react";
import type { ComponentClass, ComponentType, ReactNode } from "react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { isFunction, withCallbacks } from "../callbacks.ts";
import type { BrowserAdapter } from "../framework.ts";
import type { Bag } from "../props.ts";
import { reactIdentify } from "./react.identify.ts";

/** A React component as a value: a function, or a `memo`/`forwardRef` object around one (`type` / `render`). */
interface Wrapped {
  type?: ComponentType<Bag>;
  render?: ComponentType<Bag>;
}

const isClass = (component: ComponentType<Bag>): component is ComponentClass<Bag> => {
  const prototype: unknown = component.prototype;
  return typeof prototype === "object" && prototype !== null && "isReactComponent" in prototype;
};

/**
 * `component`, called with props whose missing callbacks are no-ops. React copies the props it is given, so the proxy
 * has to go in at the component's own call. Class components cannot be called, so they keep their props as they are.
 */
const forgiving = (component: ComponentType<Bag>): ComponentType<Bag> => {
  if (isFunction(component)) {
    if (isClass(component)) {
      return component;
    }

    const render: (props: Bag, ...rest: Array<unknown>) => ReactNode | Promise<ReactNode> =
      component;
    const call = (props: Bag, ...rest: Array<unknown>) => render(withCallbacks(props), ...rest);

    // SAFETY: a function component stays one, with the original's statics (`displayName`, `defaultProps`).
    return Object.assign(call, component);
  }

  // SAFETY: a component that is not a function is a memo or forwardRef object, with the inner one under `type` or `render`.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- React types exotic components as callable, although memo/forwardRef are wrapper objects at runtime.
  const wrapped = component as Wrapped;

  for (const key of ["type", "render"] as const) {
    const inner = wrapped[key];

    if (!isFunction(inner)) {
      continue;
    }

    // SAFETY: `inner` is a component function (`isFunction`); the rewrapped object is the same kind of component as `component`.
    const rewrapped = { ...component, [key]: forgiving(inner) };

    // SAFETY: as above.
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- React's exotic component call signature is supplied by React, not by the wrapper object.
    return rewrapped as ComponentType<Bag>;
  }

  return component;
};

let root: Root | undefined;
let current: ComponentType<Bag> | undefined;

const adapter: BrowserAdapter<ComponentType<Bag>> = {
  mount(component, props, el) {
    const mountedComponent = forgiving(component);
    const mountedRoot = createRoot(el);
    current = mountedComponent;
    root = mountedRoot;
    flushSync(() => mountedRoot.render(createElement(mountedComponent, props)));
  },
  update(props) {
    const mounted = root;
    const component = current;
    if (!mounted || !component) {
      throw new Error("React adapter: update before mount");
    }
    flushSync(() => mounted.render(createElement(component, props)));
  },
  unmount() {
    root?.unmount();
  },
  identify: reactIdentify,
};

export default adapter;
