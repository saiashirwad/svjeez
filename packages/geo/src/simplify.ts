export const simplifyPoints = <Point>(
  points: ReadonlyArray<Point>,
  epsilon: number,
  distanceFrom: (from: Point, to: Point) => (point: Point) => number,
): Array<Point> => {
  if (points.length < 3) {
    return [...points];
  }
  const keep = new Uint8Array(points.length);
  const stack: Array<[number, number]> = [[0, points.length - 1]];
  keep[0] = keep[points.length - 1] = 1;

  while (stack.length > 0) {
    // oxlint-disable-next-line typescript/no-non-null-assertion -- Stack intervals are seeded within points and split only at an interior point index.
    const [first, last] = stack.pop()!;
    // oxlint-disable-next-line typescript/no-non-null-assertion -- Stack intervals are seeded within points and split only at an interior point index.
    const distance = distanceFrom(points[first]!, points[last]!);
    let far = 0;
    let index = 0;

    for (let i = first + 1; i < last; i++) {
      // oxlint-disable-next-line typescript/no-non-null-assertion -- Stack intervals are seeded within points and split only at an interior point index.
      const score = distance(points[i]!);

      if (score > far) {
        [far, index] = [score, i];
      }
    }

    if (far > epsilon) {
      keep[index] = 1;
      stack.push([first, index], [index, last]);
    }
  }

  return points.filter((_, i) => keep[i]);
};
