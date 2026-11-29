import { Data, Result } from "effect";
import { SceneError } from "svjeez/render";

/** An edit the page won't make, such as a tool by a name nothing registered, with why for the user or agent. */
export class EditRefused extends Data.TaggedError("EditRefused")<{ readonly message: string }> {}

/** Why an edit didn't happen: the page refused it, or @svjeez/tab couldn't take the score, tuning or edit. */
export type EditError = EditRefused | SceneError;

/**
 * Runs a call into @svjeez/tab. A score, tuning or edit it can't take throws a SceneError, which becomes the failure;
 * anything else it throws is a bug, and stays thrown.
 */
export const fromTab = <A>(run: () => A): Result.Result<A, SceneError> =>
  Result.try({
    try: run,
    catch: (cause) => {
      if (cause instanceof SceneError) {
        return cause;
      }
      throw cause;
    },
  });
