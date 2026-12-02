/**
 * A client of a score's Durable Object, as a pure state machine: `local` makes an edit, `receive` takes what the
 * server sent, `next` says what to send, `undoOrRedo` takes a tab's own last edit back or again. `./replica.ts` runs
 * it over a WebSocket, persists it and shares it between the tabs of one browser.
 *
 * Edits are sent one at a time: the oldest unconfirmed one, with the seq the client had seen. So the server only ever
 * rebases an op over edits that came from others, and the rest wait, rebased by `receive` over each Applied from
 * others, until their turn.
 *
 * Undo is selective and per tab: a tab takes back only its own edits. Each edit leaves a step on its tab's undo stack,
 * the ops that invert it, and every later change to the view (an edit from anyone, another tab's or this one's, an
 * undo) rebases the steps with `transform`, so a step always applies to the view as it is now. Undoing applies the
 * top step as a new edit; one that others' edits have made a no-op is passed over.
 */
import { Schema } from "effect";
import { apply, diffOps, Doc, invert, Op, transform } from "./core.ts";
import type { ServerMessage, Submit } from "./protocol.ts";

/** An edit made here that the server has not confirmed, and the tab that made it. */
export const Pending = Schema.Struct({ id: Schema.String, op: Op, tab: Schema.String });
export type Pending = typeof Pending.Type;

/**
 * One of a tab's edits as ops that take it back (on the undo stack) or make it again (on redo), in the order they
 * apply, on the view as it is now. `group` is the typing burst it belongs to: the edits of one burst make one step.
 * A step whose ops others' edits removed is empty.
 */
export const Step = Schema.Struct({
  ops: Schema.Array(Op),
  group: Schema.UndefinedOr(Schema.Finite),
});
export type Step = typeof Step.Type;

/** What one tab did to the score: its own undo and redo stacks, and its requests. */
export const History = Schema.Struct({
  /** The tab's edits, newest last, to take back. */
  undo: Schema.Array(Step),
  /** Steps taken back, newest last, to make again. A new edit of the tab clears them. */
  redo: Schema.Array(Step),
  /** How many edits and undos the tab made. A view carries it, so a page can tell one made before its last edit was in. */
  made: Schema.Int,
  /** The ids of the tab's last requests that were carried out, so one resent to a new leader tab is not made twice. */
  answered: Schema.Array(Schema.String),
});
export type History = typeof History.Type;

export const State = Schema.Struct({
  /** The server's doc as of `seq`. */
  confirmed: Doc,
  /** The last server seq seen; -1 before the first Snapshot. */
  seq: Schema.Int,
  /** Edits made here that the server has not confirmed, oldest first. */
  pending: Schema.Array(Pending),
  /** The id of the pending edit sent on this connection, if any. */
  sent: Schema.UndefinedOr(Schema.String),
  /** Each tab's history, by tab id, the one used last last. */
  tabs: Schema.Record(Schema.String, History),
});
export type State = typeof State.Type;

/** An edit that did not make it, why, and the tab that made it. */
export const Dropped = Schema.Struct({ ...Pending.fields, reason: Schema.String });
export type Dropped = typeof Dropped.Type;

export const Direction = Schema.Literals(["undo", "redo"]);
export type Direction = typeof Direction.Type;

export const SyncStatus = Schema.Literals(["connecting", "synced", "syncing", "offline"]);
export type SyncStatus = typeof SyncStatus.Type;

/** The socket: not yet opened for the first time, open, or closed (and being reopened after a backoff). */
export const Link = Schema.Literals(["connecting", "open", "closed"]);
export type Link = typeof Link.Type;

/** What the client reports: from its socket and its state alone. */
export const statusOf = (state: State, link: Link): SyncStatus =>
  link === "closed"
    ? "offline"
    : link === "connecting" || state.seq < 0
      ? "connecting"
      : state.pending.length > 0
        ? "syncing"
        : "synced";

/** A client that has seen nothing yet. */
export const initial = (): State => ({
  confirmed: { measures: [], tuning: [] },
  seq: -1,
  pending: [],
  sent: undefined,
  tabs: {},
});

/** A tab that has done nothing yet. */
export const fresh: History = { undo: [], redo: [], made: 0, answered: [] };

/** How many tabs' histories a state keeps: the ones used last. */
const TABS = 16;

/** `tabs` with `tab`'s history set to `history` and moved last, as the one used last; the oldest beyond `TABS` go. */
const withTab = (tabs: State["tabs"], tab: string, history: History): State["tabs"] => ({
  ...Object.fromEntries(
    Object.entries(tabs)
      .filter(([each]) => each !== tab)
      .slice(1 - TABS),
  ),
  [tab]: history,
});

/** What the client shows: the server's doc with the pending edits on it, in order, skipping any that do not apply. */
export const view = (state: State): Doc => {
  let doc = state.confirmed;

  for (const { op } of state.pending) {
    const applied = apply(doc, op);

    if (applied.ok) {
      doc = applied.doc;
    }
  }

  return doc;
};

/**
 * `steps` rebased past `op`, which just changed the view they apply to: each op of a step over `op`, and `op` over
 * that op before the next, since the next applies after it. An op that `transform` drops leaves its step. When `op`
 * is someone else's (`theirs`), a step op it clashes with leaves too, so undo never takes back what others changed
 * since: a tuning, or measures that `op` removed some of.
 */
const rebase = (steps: ReadonlyArray<Step>, op: Op, theirs: boolean): ReadonlyArray<Step> =>
  steps.map((step) => {
    let over: Op | undefined = op;
    const ops: Array<Op> = [];

    for (const each of step.ops) {
      const clash =
        theirs &&
        over !== undefined &&
        (each._tag === "SetTuning" || over._tag === "SetTuning"
          ? each._tag === over._tag
          : each.count > 0 &&
            over.from < each.from + each.count &&
            over.from + over.count > each.from);
      const moved = over === undefined ? each : clash ? undefined : transform(each, over);

      if (moved !== undefined) {
        ops.push(moved);
      }
      over = over && transform(over, each);
    }

    return { ...step, ops };
  });

/** Every tab's stacks rebased past `ops`, as `rebase` does; `theirs` says for which tabs the ops are someone else's. */
const rebaseTabs = (
  tabs: State["tabs"],
  ops: ReadonlyArray<Op>,
  theirs: (tab: string) => boolean,
): State["tabs"] =>
  Object.fromEntries(
    Object.entries(tabs).map(([tab, history]) => {
      let { undo, redo } = history;

      for (const op of ops) {
        undo = rebase(undo, op, theirs(tab));
        redo = rebase(redo, op, theirs(tab));
      }

      return [tab, { ...history, undo, redo }];
    }),
  );

/**
 * Makes an edit here, in `tab`. Its inverse goes on the tab's undo stack, merged into the top step when both are of
 * one `group` (a typing burst), and the tab's redo stack is cleared. Other tabs' stacks take it as someone else's.
 */
export const local = (state: State, tab: string, id: string, op: Op, group?: number): State => {
  const before = view(state);
  const applied = apply(before, op);
  const pending = [...state.pending, { id, op, tab }];

  // The view passes over it, as it does any pending edit that does not apply; there is nothing to undo.
  if (!applied.ok) {
    return { ...state, pending };
  }
  const inverse = invert(before, op, applied.doc);
  const tabs = rebaseTabs(state.tabs, [op], (each) => each !== tab);
  const own = state.tabs[tab] ?? fresh;
  const top = own.undo.at(-1);

  if (top === undefined || group === undefined || top.group !== group) {
    return {
      ...state,
      pending,
      tabs: withTab(tabs, tab, {
        ...own,
        undo: [...rebase(own.undo, op, false), { ops: inverse, group }],
        redo: [],
      }),
    };
  }
  // The top step's ops apply after the inverse, so they stay as they are. Typing in one measure replaces what the
  // step's first op writes: the two make one op.
  const [head, ...tail] = top.ops;
  const last = inverse.at(-1);
  const ops =
    head?._tag === "ReplaceMeasures" &&
    last?._tag === "ReplaceMeasures" &&
    head.from <= last.from &&
    last.from + last.lines.length <= head.from + head.count
      ? [
          ...inverse.slice(0, -1),
          { ...head, count: head.count - last.lines.length + last.count },
          ...tail,
        ]
      : [...inverse, ...top.ops];

  return {
    ...state,
    pending,
    tabs: withTab(tabs, tab, {
      ...own,
      undo: [...rebase(own.undo.slice(0, -1), op, false), { ops, group }],
      redo: [],
    }),
  };
};

/**
 * Makes a tab's edits here: `edits`, made one after another on `base`, the doc the page last took from the view.
 * When the view has moved on since (others' edits came in while the page held text of its own), each is first
 * rebased over the difference, so it lands on the measures it was made on. One edit that the difference already
 * removed is not made. Counts one in the tab's `made`.
 */
export const edit = (
  state: State,
  tab: string,
  base: Doc,
  edits: ReadonlyArray<{ readonly id: string; readonly op: Op }>,
  group?: number,
): State => {
  let next = state;
  let before = base;

  for (const { id, op } of edits) {
    let moved: Op | undefined = op;

    for (const each of diffOps(before, view(next))) {
      moved = moved && transform(moved, each);
    }
    const made = apply(before, op);

    before = made.ok ? made.doc : before;
    next = moved === undefined ? next : local(next, tab, id, moved, group);
  }
  const own = next.tabs[tab] ?? fresh;

  return { ...next, tabs: withTab(next.tabs, tab, { ...own, made: own.made + 1 }) };
};

export interface Undone {
  readonly state: State;
  /** Whether a step was taken back (or made again). */
  readonly done: boolean;
  /** Steps passed over on the way: others' edits had already taken them back, or they no longer apply. */
  readonly skipped: number;
}

/**
 * Takes `tab`'s last edit back (`undo`) or makes the last one it took back again (`redo`): the top step's ops,
 * rebased over everything since, become new pending edits, `${id}:0`, `${id}:1`..., and their inverse goes on the
 * other stack. A step that changes nothing or does not apply is passed over and counted in `skipped`. Counts one in
 * the tab's `made`, done or not.
 */
export const undoOrRedo = (state: State, tab: string, direction: Direction, id: string): Undone => {
  const other = direction === "undo" ? "redo" : "undo";
  const current = view(state);
  const own = state.tabs[tab] ?? fresh;
  let stack = own[direction];
  let skipped = 0;

  for (let step = stack.at(-1); step !== undefined; step = stack.at(-1)) {
    stack = stack.slice(0, -1);
    let doc: Doc | undefined = current;
    const back: Array<ReadonlyArray<Op>> = [];

    for (const op of step.ops) {
      const applied: ReturnType<typeof apply> | undefined = doc && apply(doc, op);

      back.unshift(applied?.ok && doc ? invert(doc, op, applied.doc) : []);
      doc = applied?.ok ? applied.doc : undefined;
    }
    if (doc === undefined || JSON.stringify(doc) === JSON.stringify(current)) {
      skipped++;
      continue;
    }
    let rest = stack;
    let others = own[other];

    for (const op of step.ops) {
      rest = rebase(rest, op, false);
      others = rebase(others, op, false);
    }

    return {
      state: {
        ...state,
        pending: [...state.pending, ...step.ops.map((op, n) => ({ id: `${id}:${n}`, op, tab }))],
        tabs: withTab(
          rebaseTabs(state.tabs, step.ops, (each) => each !== tab),
          tab,
          {
            ...own,
            undo: direction === "undo" ? rest : [...others, { ops: back.flat(), group: undefined }],
            redo: direction === "redo" ? rest : [...others, { ops: back.flat(), group: undefined }],
            made: own.made + 1,
          },
        ),
      },
      done: true,
      skipped,
    };
  }

  return {
    state: {
      ...state,
      tabs: withTab(state.tabs, tab, {
        ...own,
        undo: direction === "undo" ? stack : own.undo,
        redo: direction === "redo" ? stack : own.redo,
        made: own.made + 1,
      }),
    },
    done: false,
    skipped,
  };
};

/** An edit of a replica with no server, made final: the seq it got, the op, and the ops that take it back. */
export interface Settled {
  readonly seq: number;
  readonly op: Op;
  readonly undo: ReadonlyArray<Op>;
}

/**
 * Makes every pending edit final, as a server would: each applies to the confirmed doc in turn and takes the next seq.
 * One that does not apply is dropped (the view had passed over it already). The view, and so the undo stacks, do not
 * change. For a replica with no server to confirm anything.
 */
export const settle = (state: State) => {
  let { confirmed, seq } = state;
  const settled: Array<Settled> = [];

  for (const { op } of state.pending) {
    const applied = apply(confirmed, op);

    if (applied.ok) {
      seq++;
      settled.push({ seq, op, undo: invert(confirmed, op, applied.doc) });
      confirmed = applied.doc;
    }
  }

  return { state: { ...state, confirmed, seq, pending: [], sent: undefined }, settled };
};

export interface Sending {
  readonly state: State;
  readonly submit: typeof Submit.Type | undefined;
}

export interface Received {
  readonly state: State;
  readonly dropped: ReadonlyArray<Dropped>;
}

/** The Submit to send now, if the oldest pending edit is not on its way, and the state that notes it is. */
export const next = (state: State): Sending => {
  const head = state.pending[0];

  if (state.seq < 0 || head === undefined || state.sent === head.id) {
    return { state, submit: undefined };
  }

  return {
    state: { ...state, sent: head.id },
    submit: { _tag: "Submit", id: head.id, base: state.seq, op: head.op },
  };
};

/**
 * `pending`, made on `before`, rebased to land on `after`, which `ops` from others made of it. Under the first edit
 * that is `ops` themselves, transformed just as the server transforms them, since the edit may be on its way. Under
 * each later one it is the difference between the doc it was made on and the one it now lands on: `transform` is not
 * symmetric, so the ops rebased past an edit are not always what the docs say. `over` is what changed under the
 * view, for the undo steps.
 */
const rebasePending = (
  pending: ReadonlyArray<Pending>,
  before: Doc,
  after: Doc,
  ops: ReadonlyArray<Op>,
) => {
  const dropped: Array<Dropped> = [];
  const rebased: Array<Pending> = [];
  let made = before;
  let landed = after;
  let over = ops;

  for (const edit of pending) {
    let moved: Op | undefined = edit.op;

    for (const op of over) {
      moved = moved && transform(moved, op);
    }
    if (moved === undefined) {
      dropped.push({ ...edit, reason: "superseded by another edit" });
    } else {
      rebased.push({ ...edit, op: moved });
    }
    const onMade = apply(made, edit.op);
    const onLanded = moved && apply(landed, moved);

    made = onMade.ok ? onMade.doc : made;
    landed = onLanded?.ok ? onLanded.doc : landed;
    over = diffOps(made, landed);
  }

  return { pending: rebased, dropped, over };
};

/**
 * Takes a message from the server. Edits that are gone from the pending list because of it are in `dropped`. The undo
 * and redo steps are rebased over the change to the view: what others did as it lands after the pending edits, or,
 * for a Rejected, the difference between the views.
 *
 * A Snapshot after the first is a reconnect. The server sends the ops missed while the socket was down first, as
 * Applied, when it still can; then the Snapshot is the doc the client already has. Otherwise the difference between
 * the confirmed doc and the Snapshot's is what others did, and the pending edits are rebased over it.
 */
export const receive = (state: State, message: ServerMessage): Received => {
  if (message._tag === "Rejected") {
    const next: State = {
      ...state,
      pending: state.pending.filter(({ id }) => id !== message.id),
      sent: state.sent === message.id ? undefined : state.sent,
    };

    // A Rejected takes back an edit made here.
    return {
      state: {
        ...next,
        tabs: rebaseTabs(next.tabs, diffOps(view(state), view(next)), () => false),
      },
      dropped: state.pending
        .filter(({ id }) => id === message.id)
        .map((each) => ({ ...each, reason: message.reason })),
    };
  }
  if (message._tag === "Snapshot") {
    const taken: State = { ...state, confirmed: message.doc };
    // Before the first Snapshot the pending edits (kept from the last visit) were made on a doc this client does not
    // know: they are taken as made on this one.
    const rebased =
      state.seq < 0
        ? { pending: state.pending, dropped: [], over: diffOps(view(state), view(taken)) }
        : rebasePending(
            state.pending,
            state.confirmed,
            message.doc,
            diffOps(state.confirmed, message.doc),
          );

    return {
      // The pending edits are sent again; `sent` is per connection.
      state: {
        ...taken,
        seq: message.seq,
        pending: rebased.pending,
        sent: undefined,
        tabs: rebaseTabs(state.tabs, rebased.over, () => true),
      },
      dropped: rebased.dropped,
    };
  }
  const mine = state.pending.some(({ id }) => id === message.id);
  const rest = state.pending.filter(({ id }) => id !== message.id);
  const sent = state.sent === message.id ? undefined : state.sent;

  // Already in the Snapshot, as a resent edit's answer is.
  if (message.seq <= state.seq) {
    return { state: { ...state, pending: rest, sent }, dropped: [] };
  }
  // The socket delivers in order, so a gap is a bug on the server; wait for the next Snapshot.
  if (message.seq > state.seq + 1) {
    return { state, dropped: [] };
  }
  const applied = apply(state.confirmed, message.op);
  const confirmed = applied.ok ? applied.doc : state.confirmed;

  if (mine) {
    return { state: { ...state, confirmed, seq: message.seq, pending: rest, sent }, dropped: [] };
  }
  const rebased = rebasePending(rest, state.confirmed, confirmed, [message.op]);

  return {
    state: {
      ...state,
      confirmed,
      seq: message.seq,
      pending: rebased.pending,
      sent: rebased.pending.some(({ id }) => id === sent) ? sent : undefined,
      tabs: rebaseTabs(state.tabs, rebased.over, () => true),
    },
    dropped: rebased.dropped,
  };
};
