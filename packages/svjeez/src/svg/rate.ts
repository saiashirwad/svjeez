export const RATE_ATTR = "data-playback-rate";

export const rateOf = (svg: string): number => {
  const rate = Number.parseFloat(
    new RegExp(`\\s${RATE_ATTR}="([\\d.]+)"`).exec(/<svg\b[^>]*>/.exec(svg)?.[0] ?? "")?.[1] ?? "",
  );

  return rate > 0 ? rate : 1;
};

/** What to say beside a time in a scene that plays faster or slower: the time is the scene's own, not the viewer's clock. */
export const rateNote = (duration: number, rate: number): string =>
  `scene time; plays at ×${rate}, loop ${Number((duration / rate).toFixed(2))} s`;
