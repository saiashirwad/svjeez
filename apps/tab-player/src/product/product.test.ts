import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Component } from "@effect/ui";
import { Story } from "@effect/ui/testing";
import { ToastProvider } from "@effect/ui-kit";
import { Effect } from "effect";
import { initialModel, TabPlayerMessage } from "../app/state.ts";
import { LoadFonts, LoadVariations, RestoreSound, TabPlayer } from "../app/TabPlayer.ts";
import { LocalFiles, LocalScore } from "./LocalScore.ts";
import { Call, Go, Product, SignIn, SyncLibrary } from "./Product.ts";
import { ProductMessage } from "./model.ts";

const score = (id: string, role: "owner" | "viewer", title = "Untitled") => ({
  id,
  title,
  tags: [],
  created: 1,
  updated: 2,
  role,
});

const library = replied2();
function replied2() {
  return { scores: [score("abc", "owner", "Riff"), score("xyz", "viewer")] };
}

const replied = (tag: string, data: unknown, status = 200, key = "") =>
  ProductMessage.Replied({ tag, key, status, data });

const loaded = (
  me: { id: string; name: string; email: string | null; anonymous: boolean } | null,
  scores: ReadonlyArray<ReturnType<typeof score>> | null,
  waiting = 0,
) => ProductMessage.Loaded({ me, scores, waiting });

const startPlayer = (props: {
  readOnly: boolean;
  preview: { seq: number; score: string; tuning: string } | null;
}) =>
  Effect.gen(function* () {
    const s = yield* Story.make(TabPlayer, props);

    s.resolve(LoadFonts, TabPlayerMessage.CompletedLoadFonts());
    s.resolve(RestoreSound, TabPlayerMessage.RestoredSound({ sound: null }));
    s.resolve(LoadVariations, TabPlayerMessage.LoadedVariations({ sets: [] }));

    return s;
  });

describe("a read-only TabPlayer", () => {
  test("takes the score text from the editor when it may", () =>
    Effect.gen(function* () {
      const s = yield* startPlayer({ readOnly: false, preview: null });

      s.send(TabPlayerMessage.UpdatedScore({ text: "q 1/1 |" }));
      expect(s.model.doc.score).toBe("q 1/1 |");
    }).pipe(Effect.scoped, Effect.runPromise));

  test("a viewer's edit goes nowhere, and says why", () =>
    Effect.gen(function* () {
      const s = yield* startPlayer({ readOnly: true, preview: null });
      const before = s.model.doc.score;

      s.send(TabPlayerMessage.UpdatedScore({ text: "q 1/1 |" }));
      s.sent(ToastProvider, {
        _tag: "RequestedAdd",
        toast: { id: "notice", title: "This score is view only", type: "info", timeout: 4000 },
      });
      s.send(TabPlayerMessage.ClickedTuningPreset({ notes: "D A D G B E" }));
      s.sent(ToastProvider, {
        _tag: "RequestedAdd",
        toast: { id: "notice", title: "This score is view only", type: "info", timeout: 4000 },
      });
      expect(s.model.doc.score).toBe(before);
      expect(s.model.tuning).toBe(initialModel().tuning);
    }).pipe(Effect.scoped, Effect.runPromise));

  test("a past version on show is read-only too", () =>
    Effect.gen(function* () {
      const s = yield* startPlayer({
        readOnly: false,
        preview: { seq: 1, score: "q 2/2 |", tuning: "E A D G B E" },
      });
      const before = s.model.doc.score;

      s.send(TabPlayerMessage.UpdatedScore({ text: "q 1/1 |" }));
      s.sent(ToastProvider, {
        _tag: "RequestedAdd",
        toast: {
          id: "notice",
          title: "Go back to the latest to edit",
          type: "info",
          timeout: 4000,
        },
      });
      expect(s.model.doc.score).toBe(before);
    }).pipe(Effect.scoped, Effect.runPromise));
});

describe("the library and account", () => {
  beforeAll(() => {
    // The page with a server: the library is the Worker's.
    process.env.VITE_TAB_SYNC_URL = "ws://localhost:1337";
    Object.defineProperty(globalThis, "location", {
      configurable: true,
      value: {
        search: "?score=abc",
        href: "http://localhost:5192/?score=abc",
        origin: "http://localhost:5192",
      },
    });
  });
  afterAll(() => {
    Reflect.deleteProperty(process.env, "VITE_TAB_SYNC_URL");
    Reflect.deleteProperty(globalThis, "location");
  });

  const start = Effect.gen(function* () {
    const s = yield* Story.make(Product, {});

    s.resolve(SyncLibrary, loaded(null, null));
    s.resolve(
      SyncLibrary,
      loaded({ id: "u", name: "Anonymous", email: null, anonymous: true }, library.scores),
    );

    return s;
  });

  test("loads who I am and my scores on start", () =>
    Effect.gen(function* () {
      const s = yield* start;

      expect(s.model.me?.anonymous).toBe(true);
      expect(s.model.scores?.map((item) => item.id)).toEqual(["abc", "xyz"]);
      expect(s.model.drawer).toBe(false);
    }).pipe(Effect.scoped, Effect.runPromise));

  test("a rename is a queued PATCH shown at once, and an empty or unchanged one is not", () =>
    Effect.gen(function* () {
      const s = yield* start;

      s.send(ProductMessage.StartedRename({ id: "abc", title: "Riff" }));
      s.send(ProductMessage.TypedRename({ text: "Blues" }));
      s.send(ProductMessage.CommittedRename())
        .expectExact(SyncLibrary.make({ mutation: { _tag: "Patch", id: "abc", title: "Blues" } }))
        .resolve(SyncLibrary, loaded(null, null, 1));
      expect(s.model.scores?.[0]?.title).toBe("Blues");
      expect(s.model.waiting).toBe(1);
      expect(s.model.rename).toBeNull();
      s.send(ProductMessage.StartedRename({ id: "abc", title: "Riff" }));
      s.send(ProductMessage.TypedRename({ text: "   " }));
      s.send(ProductMessage.CommittedRename());
      expect(s.model.rename).toBeNull();
    }).pipe(Effect.scoped, Effect.runPromise));

  test("a tag is added to the ones the score has", () =>
    Effect.gen(function* () {
      const s = yield* start;

      s.send(ProductMessage.StartedTag({ id: "abc" }));
      s.send(ProductMessage.TypedTag({ text: " Practice " }));
      s.send(ProductMessage.CommittedTag())
        .expectExact(
          SyncLibrary.make({ mutation: { _tag: "Patch", id: "abc", tags: ["practice"] } }),
        )
        .resolve(SyncLibrary, loaded(null, null));
      expect(s.model.scores?.[0]?.tags).toEqual(["practice"]);
    }).pipe(Effect.scoped, Effect.runPromise));

  test("delete asks first", () =>
    Effect.gen(function* () {
      const s = yield* start;

      s.send(ProductMessage.AskedDelete({ id: "abc" }));
      expect(s.model.deleting).toBe("abc");
      s.send(ProductMessage.CancelledDelete());
      expect(s.model.deleting).toBeNull();
      s.send(ProductMessage.AskedDelete({ id: "abc" }));
      s.send(ProductMessage.ConfirmedDelete())
        .expectExact(SyncLibrary.make({ mutation: { _tag: "Delete", id: "abc" }, go: "/" }))
        .resolve(SyncLibrary, loaded(null, null));
      expect(s.model.scores?.map((item) => item.id)).toEqual(["xyz"]);
    }).pipe(Effect.scoped, Effect.runPromise));

  test("a new score is made under an id of this page's own, and opened by the command", () =>
    Effect.gen(function* () {
      const s = yield* start;

      s.send(ProductMessage.ClickedNewScore())
        .expectExact(SyncLibrary.make({ create: "Untitled" }))
        .resolve(SyncLibrary, loaded(null, null, 1));
    }).pipe(Effect.scoped, Effect.runPromise));

  test("with no answer from the server the library stays as it was, and says what is waiting", () =>
    Effect.gen(function* () {
      const s = yield* start;

      s.send(loaded(null, null, 2));
      expect(s.model.scores?.map((item) => item.id)).toEqual(["abc", "xyz"]);
      expect(s.model.me?.anonymous).toBe(true);
      expect(s.model.waiting).toBe(2);
      s.send(ProductMessage.CameOnline())
        .expectExact(SyncLibrary.make({}))
        .resolve(SyncLibrary, loaded(null, library.scores, 0));
      expect(s.model.waiting).toBe(0);
    }).pipe(Effect.scoped, Effect.runPromise));

  test("a short password is refused before it is sent; a taken email is shown in the form", () =>
    Effect.gen(function* () {
      const s = yield* start;

      s.send(ProductMessage.ChoseMode({ mode: "upgrade" }));
      s.send(ProductMessage.TypedEmail({ text: "a@b.co" }));
      s.send(ProductMessage.TypedPassword({ text: "short" }));
      s.send(ProductMessage.SubmittedAuth());
      expect(s.model.problem).toContain("8 or more");
      expect(s.pending.length).toBe(0);
      s.send(ProductMessage.TypedPassword({ text: "long enough pw" }));
      s.send(ProductMessage.SubmittedAuth())
        .expectExact(
          Call.make({
            to: "POST /me/upgrade",
            tag: "upgraded",
            body: { email: "a@b.co", password: "long enough pw" },
          }),
        )
        .resolve(Call, replied("upgraded", { error: "that email has an account" }, 409));
      expect(s.model.problem).toBe("that email has an account");
      expect(s.model.busy).toBe(false);
    }).pipe(Effect.scoped, Effect.runPromise));

  test("a version is previewed, and the way back clears it; restore sends its seq", () =>
    Effect.gen(function* () {
      const s = yield* start;

      s.send(ProductMessage.ClickedVersion({ seq: 3 }))
        .expectExact(Call.make({ to: "GET /scores/abc/at/3", tag: "version" }))
        .resolve(
          Call,
          replied("version", {
            seq: 3,
            doc: { measures: ["q 1/1 |", "q 2/2 |"], tuning: ["E", "B", "G", "D", "A", "E"] },
          }),
        );
      expect(s.model.preview).toEqual({ seq: 3, score: "q 1/1 |\nq 2/2 |", tuning: "E B G D A E" });
      s.send(ProductMessage.ClickedRestore())
        .expectExact(
          Call.make({
            to: "POST /scores/abc/restore",
            tag: "restored",
            key: "3",
            body: { seq: 3 },
          }),
        )
        .resolve(Call, replied("restored", { seq: 9, restoredFrom: 3, applied: 1 }, 200, "3"));
      expect(s.model.preview).toBeNull();
      s.sent(ToastProvider, {
        _tag: "RequestedAdd",
        toast: { id: "notice", title: "Restored version 3", type: "info", timeout: 4000 },
      });
      s.resolve(Call, replied("history", { entries: [] }));
      s.send(ProductMessage.ClickedBackToLatest());
      expect(s.model.preview).toBeNull();
    }).pipe(Effect.scoped, Effect.runPromise));

  test("signing in is the SignIn command, then a reload, or the library when a seeded score was discarded", () =>
    Effect.gen(function* () {
      const s = yield* start;

      s.send(ProductMessage.ChoseMode({ mode: "signin" }));
      s.send(ProductMessage.TypedEmail({ text: "a@b.co" }));
      s.send(ProductMessage.TypedPassword({ text: "hunter22hunter22" }));
      s.send(ProductMessage.SubmittedAuth()).expectExact(
        SignIn.make({ email: "a@b.co", password: "hunter22hunter22" }),
      );
      s.resolve(SignIn, replied("signedin", {}, 200, "gone"));
      s.expectExact(Go.make({ href: "/" })).resolve(Go, Component.noop);
    }).pipe(Effect.scoped, Effect.runPromise));

  test("a wrong password stays in the form and reloads nothing", () =>
    Effect.gen(function* () {
      const s = yield* start;

      s.send(ProductMessage.ChoseMode({ mode: "signin" }));
      s.send(ProductMessage.TypedEmail({ text: "a@b.co" }));
      s.send(ProductMessage.TypedPassword({ text: "wrongpassword" }));
      s.send(ProductMessage.SubmittedAuth()).resolve(
        SignIn,
        replied("signedin", { error: "Invalid email or password" }, 401),
      );
      expect(s.model.problem).toBe("Invalid email or password");
      expect(s.model.busy).toBe(false);
    }).pipe(Effect.scoped, Effect.runPromise));

  test("a failed request is a toast, not a state change", () =>
    Effect.gen(function* () {
      const s = yield* start;

      s.send(replied("patched", { error: "only the owner can do that" }, 403));
      s.sent(ToastProvider, {
        _tag: "RequestedAdd",
        toast: { id: "notice", title: "only the owner can do that", type: "error", timeout: 6000 },
      });
      expect(s.model.scores?.length).toBe(2);
    }).pipe(Effect.scoped, Effect.runPromise));
});

describe("the library with no server", () => {
  beforeAll(() => {
    Object.defineProperty(globalThis, "location", {
      configurable: true,
      value: { search: "?score=abc", href: "http://localhost:5192/?score=abc" },
    });
  });
  afterAll(() => {
    Reflect.deleteProperty(globalThis, "location");
  });

  const start = Effect.gen(function* () {
    const s = yield* Story.make(Product, {});

    s.resolve(SyncLibrary, loaded(null, [score("abc", "owner", "Riff")]));

    return s;
  });

  test("history, a version and its restore are asked of this device, not the Worker", () =>
    Effect.gen(function* () {
      const s = yield* start;

      expect(s.model.local).toBe(true);
      s.send(ProductMessage.OpenedHistory())
        .expectExact(LocalScore.make({ what: "history", id: "abc" }))
        .resolve(LocalScore, replied("history", { entries: [] }));
      s.send(ProductMessage.ClickedVersion({ seq: 3 }))
        .expectExact(LocalScore.make({ what: "version", id: "abc", seq: 3 }))
        .resolve(
          LocalScore,
          replied("version", {
            seq: 3,
            doc: { measures: ["q 1/6 |"], tuning: ["E", "B", "G", "D", "A", "E"] },
          }),
        );
      expect(s.model.preview?.seq).toBe(3);
      s.send(ProductMessage.ClickedRestore())
        .expectExact(LocalScore.make({ what: "restore", id: "abc", seq: 3 }))
        .resolve(LocalScore, replied("restored", null, 200, "3"));
      // The restore says so, and the history is read again.
      s.sent(ToastProvider, {
        _tag: "RequestedAdd",
        toast: { id: "notice", title: "Restored version 3", type: "info", timeout: 4000 },
      });
      s.expectExact(LocalScore.make({ what: "history", id: "abc" })).resolve(
        LocalScore,
        replied("history", { entries: [] }),
      );
    }).pipe(Effect.scoped, Effect.runPromise));

  test("export, import and download are files on this device", () =>
    Effect.gen(function* () {
      const s = yield* start;

      s.send(ProductMessage.ClickedDownload())
        .expectExact(LocalFiles.make({ what: "download", id: "abc" }))
        .resolve(LocalFiles, ProductMessage.DownloadDone({ ok: true }));
      s.send(ProductMessage.ClickedExportAll())
        .expectExact(LocalFiles.make({ what: "backup" }))
        .resolve(LocalFiles, ProductMessage.DownloadDone({ ok: true }));
      const files = [{ name: "riff.txt", text: "q 1/6 |" }];

      s.send(ProductMessage.GotFiles({ files }))
        .expectExact(LocalFiles.make({ what: "import", files }))
        .resolve(LocalFiles, ProductMessage.DownloadDone({ ok: true }));
      s.send(ProductMessage.GotFiles({ files: [] }));
    }).pipe(Effect.scoped, Effect.runPromise));

  test("an import opens the score it made; one that failed says why", () =>
    Effect.gen(function* () {
      const s = yield* start;

      s.send(ProductMessage.ImportDone({ ok: true, message: "Imported riff", open: "new1" }))
        .expectExact(Go.make({ href: "/?score=new1" }))
        .resolve(Go, Component.noop);
      s.send(
        ProductMessage.ImportDone({
          ok: false,
          message: "bad.txt does not read as a tab",
          open: null,
        }),
      );
      s.sent(ToastProvider, {
        _tag: "RequestedAdd",
        toast: {
          id: "notice",
          title: "bad.txt does not read as a tab",
          type: "error",
          timeout: 6000,
        },
      });
    }).pipe(Effect.scoped, Effect.runPromise));
});
