import type { Seconds } from "./model/time";

export const seek = (
  time: Seconds,
  root: Document | Element = document,
  clock?: SVGSVGElement,
): void => {
  // oxlint-disable-next-line unicorn/consistent-function-scoping -- seek is serialized by Playwright, so it must carry its own helpers.
  const rateAt = (svg: Element | null | undefined): number =>
    Number.parseFloat(svg?.getAttribute("data-playback-rate") ?? "") || 1;

  // oxlint-disable-next-line unicorn/consistent-function-scoping -- This type guard must travel with the serialized seek function.
  const isKeyframeEffect = (effect: AnimationEffect): effect is KeyframeEffect =>
    "target" in effect;
  // oxlint-disable-next-line unicorn/consistent-function-scoping -- This type guard must travel with the serialized seek function.
  const isSvgRoot = (element: Document | Element): element is SVGSVGElement =>
    "namespaceURI" in element &&
    element.namespaceURI === "http://www.w3.org/2000/svg" &&
    element.localName === "svg";

  const clockTime = clock ? time / rateAt(clock) : undefined;

  const animations =
    "closest" in root ? root.getAnimations({ subtree: true }) : root.getAnimations();

  for (const animation of animations) {
    const target =
      animation.effect && isKeyframeEffect(animation.effect) ? animation.effect.target : null;
    animation.pause();
    animation.currentTime = (clockTime ?? time / rateAt(target?.closest("svg"))) * 1000;
  }

  const svgs = clock
    ? [clock]
    : [...root.querySelectorAll("svg"), ...(isSvgRoot(root) ? [root] : [])];

  for (const svg of svgs) {
    svg.pauseAnimations();
    svg.setCurrentTime(clockTime ?? time / rateAt(svg));
  }
};
