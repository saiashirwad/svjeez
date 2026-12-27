import { motions } from "./timeline";

export default motions({
  size: [358, 504],
  divider: [
    [0, 212],
    [358, 212],
  ],
  type: { at: [16, 48], size: 9, lineHeight: 1.72 },
  stage: { at: [20, 202], size: [318, 96] },
  names: 24,
  start: [90, 338],
  second: 60,
  pitch: 36,
  highlight: [
    [1, 1, 0.4, 0.6],
    [1, 1, 1.4, 0.4],
    [2, 2, 2.2, 0.4],
    [3, 7, 2.7, 0.4],
  ],
});
