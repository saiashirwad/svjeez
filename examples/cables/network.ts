import type { LonLat } from "@svjeez/geo";

export interface Station {
  readonly at: LonLat;
  /** Where its name sits beside its dot. Without one the dot goes unnamed, which keeps busy coasts readable. */
  readonly label?: "left" | "above" | "below" | "above-left" | "above-right" | "below-left";
}

const stations = {
  "Virginia Beach": { at: [-75.98, 36.85] },
  Bilbao: { at: [-2.93, 43.4] },
  "New York": { at: [-72.9, 40.8], label: "above-left" },
  Bude: { at: [-4.55, 50.83] },
  Fortaleza: { at: [-38.5, -3.7], label: "below-left" },
  Lisbon: { at: [-9.3, 38.7] },
  Luanda: { at: [13.2, -8.8] },
  "Boca Raton": { at: [-80.1, 26.35] },
  "Cape Town": { at: [18.44, -33.6], label: "left" },
  Marseille: { at: [5.37, 43.3], label: "above-right" },
  Singapore: { at: [103.8, 1.3], label: "below-left" },
  Mumbai: { at: [72.8, 19], label: "above" },
  Mombasa: { at: [39.7, -4.05], label: "above-left" },
  Durban: { at: [31.8, -28.95] },
  Tokyo: { at: [139.9, 34.95], label: "above" },
  Oregon: { at: [-124, 45.2] },
  Perth: { at: [115.8, -31.95] },
  Sydney: { at: [151.2, -33.9], label: "below" },
  "Los Angeles": { at: [-118.4, 33.9], label: "above-left" },
  Valparaíso: { at: [-71.6, -33] },
} satisfies Record<string, Station>;

export type City = keyof typeof stations;

/** Where the cables land, in the order their dots appear. */
export const STATIONS: Readonly<Record<City, Station>> = stations;

export interface Cable {
  readonly name: string;
  /** Its landings, and the points at sea between them that take it around the land. */
  readonly route: ReadonlyArray<City | LonLat>;
}

/** All in service in December 2026, by submarinecablemap.com. They land where they really do; the way between is rough. */
export const CABLES: ReadonlyArray<Cable> = [
  { name: "MAREA", route: ["Virginia Beach", [-40, 41], "Bilbao"] },
  { name: "Grace Hopper", route: ["New York", [-30, 47.5], "Bude"] },
  { name: "EllaLink", route: ["Fortaleza", [-25, 15], [-18, 30], "Lisbon"] },
  { name: "SACS", route: ["Fortaleza", [-15, -7], "Luanda"] },
  {
    name: "Monet",
    route: ["Fortaleza", [-40, 2], [-50, 8], [-58, 14], [-65, 21], [-75, 27], "Boca Raton"],
  },
  {
    name: "Equiano",
    route: [
      "Lisbon",
      [-11, 33],
      [-19, 22],
      [-20, 13],
      [-19, 7],
      [-10, 1],
      [3.4, 6.4], // Lagos
      [5, -5],
      [10, -20],
      "Cape Town",
    ],
  },
  {
    name: "SEA-ME-WE 4",
    route: [
      "Marseille",
      [10, 38],
      [20, 34.5],
      [32.3, 31.3],
      [32.55, 29.95],
      [34.5, 27],
      [38.5, 21],
      [43, 13],
      [50, 12.5],
      [60, 15],
      "Mumbai",
      [73, 8],
      [80, 5.3],
      [94, 6.5],
      [97.5, 5.5],
      [100.5, 2.5],
      "Singapore",
    ],
  },
  { name: "2Africa", route: ["Mumbai", [60, 8], [52, 1], "Mombasa"] },
  { name: "Seacom", route: ["Mombasa", [42.5, -15], [36, -27], "Durban"] },
  {
    name: "APG",
    route: [
      "Singapore",
      [109, 5],
      [113, 15],
      [114.2, 22.2], // Hong Kong
      [123, 24],
      [128, 29],
      [135, 32.5],
      "Tokyo",
    ],
  },
  { name: "JUPITER", route: ["Tokyo", [160, 44], [-160, 47], "Oregon"] },
  {
    name: "Indigo",
    route: [
      "Singapore",
      [105, -1],
      [106.6, -3.5],
      [105.7, -6.1],
      [104, -8],
      [108, -14],
      [110, -25],
      "Perth",
    ],
  },
  {
    name: "JGA",
    route: ["Tokyo", [144.8, 13.4], [149, 3], [158, -3], [157, -14], [156, -25], "Sydney"],
  },
  {
    name: "Southern Cross",
    route: ["Sydney", [165, -30], [178, -16.5], [-158, 21.3], "Los Angeles"],
  },
  {
    name: "Curie",
    route: [
      "Los Angeles",
      [-120, 28],
      [-108, 15],
      [-95, 8],
      [-84, -2],
      [-82, -10],
      [-76, -25],
      "Valparaíso",
    ],
  },
];
