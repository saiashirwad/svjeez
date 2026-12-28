/** How long ago, in the units a person says it in. */
export const ago = (at: number) => {
  const seconds = Math.max(0, (Date.now() - at) / 1000);

  return seconds < 45
    ? "just now"
    : seconds < 3600
      ? `${Math.round(seconds / 60)}m ago`
      : seconds < 86_400
        ? `${Math.round(seconds / 3600)}h ago`
        : `${Math.round(seconds / 86_400)}d ago`;
};
