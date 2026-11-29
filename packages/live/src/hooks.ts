import type { Effect } from "effect";
import type { Denied, Rejected, StorageError } from "./schema.ts";
import type { State } from "./session.ts";
import type { Edit } from "./schema.ts";

/**
 * What a host adds around every edit, undo and redo: `beforeEdit` may deny or rewrite one, `validate` may refuse the
 * state the edits produce (after building, before it is kept), and `afterEdit` takes what was kept, to persist it or
 * broadcast it. A `sync` runs none of them: its files are already where the host keeps them.
 * Failing `afterEdit` (with `StorageError`, `Denied` or `Rejected`) keeps the old state. Once it has started the
 * session finishes the batch, whatever interrupts the call, so a host that has stored the change has it published.
 * Hooks may need services (`R`); `Session.layer` asks for them once and provides them to every call.
 */
export interface Hooks<R = never> {
  readonly beforeEdit?: (edit: Edit, state: State) => Effect.Effect<Edit, Denied, R>;
  readonly validate?: (state: State) => Effect.Effect<void, Rejected, R>;
  /** `next` carries `files`, `revision` and `requestIds`: store them together and pass them back as `SessionOptions`. */
  readonly afterEdit?: (
    next: State,
    change: {
      readonly diff: string;
      readonly edits: ReadonlyArray<Edit>;
      readonly requestId?: string;
    },
  ) => Effect.Effect<void, Denied | Rejected | StorageError, R>;
}
