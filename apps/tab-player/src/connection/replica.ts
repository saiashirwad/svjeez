/**
 * The page's copy of a piece and what the server keeps next to it, and the edits the page made that the server has not
 * ordered yet. Pure: the connection (./Connection.ts) feeds it what the socket says and reads the piece to show from it.
 */
import { Result } from "effect";
import { apply, rebase } from "../../model/ops.ts";
import type { Op } from "../../model/ops.ts";
import type { LogEntry } from "../../model/log.ts";
import type { Drill, Message, Take } from "../../model/passage.ts";
import type { Piece } from "../../model/piece.ts";
import type { Agent, ServerMessage } from "../../model/protocol.ts";

/** One gesture the page made and sent, waiting for the server to order it. */
export interface Pending {
  readonly opId: string;
  readonly group: string;
  readonly label: string;
  /** The seq it was made at, or rebased to. */
  readonly base: number;
  readonly ops: ReadonlyArray<Op>;
}

export interface Replica {
  /** The piece as the server ordered it, at `seq`; none until the first snapshot. */
  readonly piece: Piece | undefined;
  readonly seq: number;
  /** The log's tail, oldest first, at most `LOG_KEPT` entries. */
  readonly log: ReadonlyArray<LogEntry>;
  readonly pending: ReadonlyArray<Pending>;
  readonly takes: ReadonlyArray<Take>;
  readonly drills: ReadonlyArray<Drill>;
  readonly messages: ReadonlyArray<Message>;
  readonly agents: ReadonlyArray<Agent>;
}

export const EMPTY: Replica = {
  piece: undefined,
  seq: 0,
  log: [],
  pending: [],
  takes: [],
  drills: [],
  messages: [],
  agents: [],
};

/** How many log entries the page keeps: what the History panel lists. */
export const LOG_KEPT = 500;

/** What a server message did to the replica: the replica after it, something to tell the person, and whether entries went missing. */
export interface Received {
  readonly replica: Replica;
  readonly notice?: string;
  /** Entries came with a gap before them: the page should say `Hello` again with what it has. */
  readonly behind?: boolean;
}

/**
 * Takes in one server message. A snapshot replaces everything and forgets the pending edits it already logged. New
 * entries are applied to the server's piece; the page's own end their pending edit, and everyone else's rebase the
 * pending edits still waiting over them. A rejection drops its pending edit and says why.
 */
export const receive = (replica: Replica, message: ServerMessage): Received => {
  switch (message._tag) {
    case "Snapshot": {
      const logged = new Set(message.log.map((entry) => entry.opId));

      return {
        replica: {
          piece: message.piece,
          seq: message.seq,
          log: message.log.slice(-LOG_KEPT),
          pending: replica.pending.filter((p) => !logged.has(p.opId)),
          takes: message.takes,
          drills: message.drills,
          messages: message.messages,
          agents: message.agents,
        },
      };
    }
    case "Entries": {
      const fresh = message.entries.filter((entry) => entry.seq > replica.seq);
      const first = fresh[0];

      if (!replica.piece || first === undefined) {
        return { replica };
      }
      if (first.seq !== replica.seq + 1) {
        return { replica, behind: true };
      }
      const mine = new Set(replica.pending.map((p) => p.opId));
      const others = fresh.filter((entry) => !mine.has(entry.opId)).map((entry) => entry.op);
      const done = new Set(fresh.map((entry) => entry.opId));
      const piece = fresh.reduce<Piece>(
        (current, entry) => Result.getOrElse(apply(current, entry.op), () => current),
        replica.piece,
      );
      const seq = fresh.at(-1)?.seq ?? replica.seq;

      return {
        replica: {
          ...replica,
          piece,
          seq,
          log: [...replica.log, ...fresh].slice(-LOG_KEPT),
          pending: replica.pending.flatMap((p) => {
            if (done.has(p.opId)) {
              return [];
            }
            const ops = others.length === 0 ? p.ops : rebase(p.ops, others);

            return ops.length === 0 ? [] : [{ ...p, ops, base: seq }];
          }),
        },
      };
    }
    case "Rejected": {
      const dropped = replica.pending.find((p) => p.opId === message.opId);

      return {
        replica: { ...replica, pending: replica.pending.filter((p) => p.opId !== message.opId) },
        notice: dropped ? `"${dropped.label}" was not applied: ${message.reason}` : message.reason,
      };
    }
    case "Takes":
      return { replica: { ...replica, takes: message.takes } };
    case "Drills":
      return { replica: { ...replica, drills: message.drills } };
    case "Messages":
      return { replica: { ...replica, messages: message.messages } };
    case "Presence":
      return { replica: { ...replica, agents: message.agents } };
    case "Problem":
      return { replica, notice: message.message };
  }
};

/**
 * The piece the page shows: the server's with the pending edits applied over it, in order. An op that no longer
 * applies is passed over; the server will say what became of it.
 */
export const pieceOf = (replica: Replica): Piece | undefined =>
  replica.piece &&
  replica.pending
    .flatMap((p) => p.ops)
    .reduce<Piece>(
      (current, op) => Result.getOrElse(apply(current, op), () => current),
      replica.piece,
    );
