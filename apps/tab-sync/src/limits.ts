/** What one score room accepts. Every number a client can hit lives here, so a change is one edit. */
import type { Doc } from "./core.ts";

export const LIMITS = {
  /** Largest WebSocket message or POST body, in bytes. A bigger WebSocket frame closes the socket with 1009. */
  maxMessageBytes: 64 * 1024,
  /** Most measures a score may hold after an edit. */
  maxMeasures: 2000,
  /** Longest measure line, in characters. */
  maxLineLength: 2048,
  /** Most strings in a tuning. */
  maxTuningStrings: 12,
  /** Ops a connection may submit per second, refilling continuously. */
  opsPerSecond: 20,
  /** Ops a connection may submit at once before the rate applies. */
  opsBurst: 40,
  /** Most WebSockets open on one score. */
  maxSocketsPerScore: 32,
  /** A snapshot of the doc is stored every this many ops, so replaying history reads at most this many. */
  snapshotEvery: 200,
  /** Most missed ops a reconnecting client is sent one by one; further behind, it gets the Snapshot alone. */
  replayOps: 500,
  /** Least time between two R2 backups of a score. */
  backupIntervalMs: 10 * 60 * 1000,
  /** Entries per history page when the request says nothing, and the most it may ask for. */
  historyPage: 50,
  historyMaxPage: 200,
} as const;

/** Why `doc` is too big to keep, or undefined if it fits. */
export const overLimit = (doc: Doc): string | undefined => {
  if (doc.measures.length > LIMITS.maxMeasures) {
    return `a score holds at most ${LIMITS.maxMeasures} measures (this one would have ${doc.measures.length})`;
  }
  const long = doc.measures.findIndex((line) => line.length > LIMITS.maxLineLength);
  if (long !== -1) {
    return `measure ${long + 1} is longer than ${LIMITS.maxLineLength} characters`;
  }
  if (doc.tuning.length > LIMITS.maxTuningStrings) {
    return `a tuning has at most ${LIMITS.maxTuningStrings} strings (this one has ${doc.tuning.length})`;
  }
  return undefined;
};

/** A token bucket: `tokens` left as of time `at` (ms). */
export interface Bucket {
  readonly tokens: number;
  readonly at: number;
}

/** Spends one token of `bucket` (full if it is new) at time `now`, after refilling it for the time passed. */
export const take = (
  bucket: Bucket | undefined,
  now: number,
): { readonly allowed: boolean; readonly bucket: Bucket } => {
  const tokens = Math.min(
    LIMITS.opsBurst,
    (bucket?.tokens ?? LIMITS.opsBurst) +
      (bucket === undefined ? 0 : ((now - bucket.at) / 1000) * LIMITS.opsPerSecond),
  );
  return tokens >= 1
    ? { allowed: true, bucket: { tokens: tokens - 1, at: now } }
    : { allowed: false, bucket: { tokens, at: now } };
};
