import type { Vec } from "svjeez";

export interface Place {
  readonly name: string;
  readonly at: Vec;
  readonly side: "left" | "right" | "above" | "below";
  readonly kind: "town" | "tower" | "port";
}

export const PLACES = {
  bramblecott: { name: "Bramblecott", at: [236, 231.1], side: "below", kind: "town" },
  ford: { name: "Ford of Glass", at: [333, 293], side: "left", kind: "town" },
  elder: { name: "Elderhall", at: [452, 330.2], side: "below", kind: "town" },
  pass: { name: "Gate of Teeth", at: [590, 285.9], side: "above", kind: "tower" },
  ashfall: { name: "Ashfall", at: [690, 328.4], side: "below", kind: "tower" },
  westhaven: { name: "Westhaven", at: [160, 285.9], side: "below", kind: "port" },
  northmark: { name: "Northmark", at: [470, 130.2], side: "above", kind: "town" },
  gull: { name: "Gullreach", at: [700, 404.5], side: "right", kind: "port" },
} as const satisfies Record<string, Place>;

/** The middle of Mount Cinder's foot, where the road ends. */
export const CINDER: Vec = [772, 271.8];
