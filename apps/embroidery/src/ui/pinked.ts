/** Pinking-shear edges, as a clip-path: `segments` teeth along each side, each cut `depth` percent into the cloth. */
export const pinked = (segments: number, depth: number) => {
  const points: Array<string> = [];
  const side = (at: (t: number, d: number) => string) => {
    for (let i = 0; i <= segments; i++) {
      points.push(at(i / segments, i % 2 ? depth : 0));
    }
  };
  side((t, d) => `${t * 100}% ${d}%`);
  side((t, d) => `${100 - d}% ${t * 100}%`);
  side((t, d) => `${100 - t * 100}% ${100 - d}%`);
  side((t, d) => `${d}% ${100 - t * 100}%`);
  return `polygon(${points.join(",")})`;
};
