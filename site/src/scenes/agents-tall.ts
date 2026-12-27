import { desktop } from "./agents";

export default desktop({
  size: [358, 578],
  duration: 14,
  menus: ["Shell", "Edit"],
  terminal: { at: [12, 44], size: [334, 160] },
  agent: { at: [12, 216], size: [334, 346] },
  fontSize: 11,
  report: ["The arc closes at 2s and", "the loop is seamless."],
  gap: 14,
});
