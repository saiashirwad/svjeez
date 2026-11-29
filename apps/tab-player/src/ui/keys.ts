/** Which way an arrow key moves a value: 1 for right or up, -1 for left or down, 0 for any other key. */
export const stepOf = (key: string): -1 | 0 | 1 =>
  key === "ArrowRight" || key === "ArrowUp"
    ? 1
    : key === "ArrowLeft" || key === "ArrowDown"
      ? -1
      : 0;
