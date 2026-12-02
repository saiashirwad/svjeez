import type { View } from "@effect/ui";
import type { Html } from "@effect/ui/html";
import { FocusField } from "../ui/IconButton.ts";
import { Icon } from "../ui/icons.ts";
import { ago, ProductMessage } from "./model.ts";
import type { Entry, ProductModel, ScoreItem } from "./model.ts";

type H = Html.H<ProductMessage>;
type Role = ScoreItem["role"];

/** Where a share link opens: this page, with the token. */
const linkOf = (token: string) => `${location.origin}/?share=${token}`;

/** The MCP server for this score, as `claude --mcp-config` takes it. */
const mcpCommand = (scoreId: string | null, token: string) =>
  `claude --mcp-config '${JSON.stringify({
    mcpServers: {
      tab: {
        command: "bun",
        args: ["apps/tab-player/mcp/server.ts"],
        env: {
          TAB_SYNC_URL: (import.meta.env.VITE_TAB_SYNC_URL ?? "ws://localhost:1337").replace(
            /^ws/,
            "http",
          ),
          TAB_SCORE: scoreId ?? "<score id>",
          TAB_TOKEN: token,
        },
      },
    },
  })}'`;

const describe = (entry: Entry) =>
  entry.op._tag === "SetTuning"
    ? `Tuning ${entry.op.notes.join(" ")}`
    : entry.op.removed === 0
      ? `Added ${entry.op.inserted === 1 ? "m." : "ms."} ${entry.op.from + 1}${entry.op.inserted > 1 ? `–${entry.op.from + entry.op.inserted}` : ""}`
      : entry.op.inserted === 0
        ? `Removed ${entry.op.removed === 1 ? "m." : "ms."} ${entry.op.from + 1}${entry.op.removed > 1 ? `–${entry.op.from + entry.op.removed}` : ""}`
        : `Edited m. ${entry.op.from + 1}${entry.op.removed > 1 ? `–${entry.op.from + entry.op.removed}` : ""}`;

/** The panel of a bar popover, with a scrim that closes it on a click elsewhere. */
const Drop = (h: H, open: boolean, width: number, body: View.Content<ProductMessage>) =>
  open && [
    h.div.class("scrim").on("click", ProductMessage.ClosedPanel()),
    h.div
      .class("panel", "drop")
      .attrs({ role: "dialog", style: `width: ${width}px` })
      .children(body),
  ];

const Field = (
  h: H,
  options: {
    label: string;
    type: string;
    value: string;
    onInput: (text: string) => ProductMessage;
    autofocus?: boolean;
  },
) =>
  h.input
    .class("field", "plain")
    .attrs({
      "aria-label": options.label,
      placeholder: options.label,
      type: options.type,
      spellcheck: "false",
      autocomplete: options.type === "password" ? "current-password" : "email",
    })
    .value(options.value)
    .on("input", ({ value }) => options.onInput(value))
    .on("keydown", ({ key }) => (key === "Enter" ? ProductMessage.SubmittedAuth() : undefined));

const Account = (h: H, model: ProductModel) => {
  const { me } = model;
  const guest = me?.anonymous ?? true;
  const back = h.button
    .class("link")
    .attrs({ type: "button" })
    .on("click", ProductMessage.ChoseMode({ mode: "menu" }))
    .children("← Back");

  if (model.mode === "upgrade" || model.mode === "signin") {
    const upgrading = model.mode === "upgrade";

    return h.div.class("stack-v").children(
      back,
      h.b.children(upgrading ? "Save your work" : "Sign in"),
      h.p
        .class("muted", "note")
        .children(
          upgrading
            ? "Add an email and password and these scores stay yours on any device."
            : "Your guest scores move into the account you sign in to.",
        ),
      Field(h, {
        label: "Email",
        type: "email",
        value: model.email,
        onInput: (text) => ProductMessage.TypedEmail({ text }),
      }).onMount(FocusField()),
      Field(h, {
        label: "Password",
        type: "password",
        value: model.password,
        onInput: (text) => ProductMessage.TypedPassword({ text }),
      }),
      model.problem !== null && h.p.class("problem").children(model.problem),
      h.button
        .class("btn", "primary")
        .attrs({ type: "button", disabled: model.busy ? "" : undefined })
        .on("click", ProductMessage.SubmittedAuth())
        .children(upgrading ? "Save" : "Sign in"),
    );
  }
  if (model.mode === "tokens") {
    return h.div.class("stack-v").children(
      back,
      h.b.children("Agent tokens"),
      h.p.class("muted", "note").children("A token lets an agent edit your scores over MCP."),
      model.minted !== null &&
        h.div.class("minted").children(
          h.p.class("note").children("Copy it now: it is shown once."),
          h.code.class("mono", "token").children(model.minted),
          h.button
            .class("btn")
            .attrs({ type: "button" })
            .on("click", ProductMessage.ClickedCopy({ text: model.minted }))
            .children(Icon(h, "copy"), "Copy token"),
          h.code.class("mono", "token", "cmd").children(mcpCommand(model.scoreId, model.minted)),
          h.button
            .class("btn")
            .attrs({ type: "button" })
            .on(
              "click",
              ProductMessage.ClickedCopy({ text: mcpCommand(model.scoreId, model.minted) }),
            )
            .children(Icon(h, "copy"), "Copy command"),
        ),
      model.tokens.map((token) =>
        h.div
          .key(token.id)
          .class("line")
          .children(
            h.span.children(token.name),
            h.span.class("muted").children(ago(token.created)),
            h.button
              .class("link")
              .attrs({ type: "button" })
              .on("click", ProductMessage.ClickedRevokeToken({ id: token.id }))
              .children("Revoke"),
          ),
      ),
      model.tokens.length === 0 && h.p.class("muted", "note").children("No tokens yet."),
      h.button
        .class("btn", "primary")
        .attrs({ type: "button" })
        .on("click", ProductMessage.ClickedMint())
        .children("New token"),
    );
  }

  return h.div.class("stack-v").children(
    h.div
      .class("who")
      .children(
        h.span
          .class("avatar", guest && "guest")
          .children(guest ? "G" : (me?.email?.[0]?.toUpperCase() ?? "?")),
        h.div.children(
          h.b.children(guest ? "Guest" : (me?.email ?? "")),
          h.div
            .class("muted", "note")
            .children(guest ? "Scores live in this browser" : "Signed in"),
        ),
      ),
    guest &&
      h.button
        .class("row")
        .attrs({ type: "button" })
        .on("click", ProductMessage.ChoseMode({ mode: "upgrade" }))
        .children("Save your work"),
    h.button
      .class("row")
      .attrs({ type: "button" })
      .on("click", ProductMessage.ChoseMode({ mode: "signin" }))
      .children(guest ? "Sign in to an account" : "Switch account"),
    h.button
      .class("row")
      .attrs({ type: "button" })
      .on("click", ProductMessage.ChoseMode({ mode: "tokens" }))
      .children("Agent tokens"),
    h.button
      .class("row")
      .attrs({ type: "button" })
      .on("click", ProductMessage.OpenedHistory())
      .children("History", h.kbd.children("⇧⌘H")),
    h.button
      .class("row")
      .attrs({ type: "button" })
      .on("click", ProductMessage.ClickedSignOut())
      .children("Sign out"),
  );
};

const Sharing = (h: H, model: ProductModel) =>
  h.div.class("stack-v").children(
    h.b.children("Share"),
    h.div.class("duo").children(
      h.button
        .class("btn")
        .attrs({ type: "button" })
        .on("click", ProductMessage.ClickedCreateShare({ role: "viewer" }))
        .children("New viewer link"),
      h.button
        .class("btn")
        .attrs({ type: "button" })
        .on("click", ProductMessage.ClickedCreateShare({ role: "editor" }))
        .children("New editor link"),
    ),
    model.shares.length === 0 &&
      h.p.class("muted", "note").children("No links yet. Anyone with a link can open the score."),
    model.shares.map((share) =>
      h.div
        .key(share.token)
        .class("line")
        .children(
          h.span.children(
            share.role === "editor" ? "Editor" : "Viewer",
            h.span.class("muted").children(` · ${ago(share.created)}`),
          ),
          h.button
            .class("link")
            .attrs({ type: "button", "data-url": linkOf(share.token) })
            .on("click", ProductMessage.ClickedCopy({ text: linkOf(share.token) }))
            .children("Copy link"),
          h.button
            .class("link")
            .attrs({ type: "button" })
            .on("click", ProductMessage.ClickedRevokeShare({ token: share.token }))
            .children("Revoke"),
        ),
    ),
  );

const Versions = (h: H, model: ProductModel, role: Role | undefined) =>
  h.div.class("stack-v").children(
    h.b.children("History"),
    model.entries.length === 0 && h.p.class("muted", "note").children("No edits yet."),
    h.div.class("versions").children(
      model.entries.map((entry) =>
        h.button
          .key(String(entry.seq))
          .class("version", model.preview?.seq === entry.seq && "on")
          .attrs({ type: "button" })
          .on("click", ProductMessage.ClickedVersion({ seq: entry.seq }))
          .children(
            h.span.class("mono", "muted").children(`#${entry.seq}`),
            h.span.children(describe(entry)),
            h.span
              .class("muted")
              .children(
                `${model.local || entry.user === model.me?.id ? "You" : entry.user === "" ? "Earlier" : "Someone"} · ${ago(entry.at)}`,
              ),
          ),
      ),
    ),
    role === "viewer" &&
      h.p.class("muted", "note").children("Viewers can look back but not restore."),
    model.local &&
      h.p
        .class("muted", "note")
        .children("Edits made on this device. The last 2000 of each score are kept."),
  );

const Scoremenu = (h: H, local: boolean) =>
  h.div.class("stack-v", "tight").children(
    h.button
      .class("row")
      .attrs({ type: "button" })
      .on("click", ProductMessage.OpenedHistory())
      .children(Icon(h, "history"), "History", h.kbd.children("⇧⌘H")),
    h.button
      .class("row")
      .attrs({ type: "button" })
      .on("click", ProductMessage.ClickedDownload())
      .children(Icon(h, "download"), "Download .txt"),
    local && [
      h.button
        .class("row")
        .attrs({ type: "button" })
        .on("click", ProductMessage.OpenedChanges())
        .children("New from changes"),
      h.button
        .class("row")
        .attrs({ type: "button" })
        .on("click", ProductMessage.ClickedImport({ accept: ".txt,.tab,text/plain" }))
        .children("Import .txt"),
      h.button
        .class("row")
        .attrs({ type: "button" })
        .on("click", ProductMessage.ClickedExportAll())
        .children("Export all"),
      h.button
        .class("row")
        .attrs({ type: "button" })
        .on("click", ProductMessage.ClickedImport({ accept: ".json,application/json" }))
        .children("Import backup"),
    ],
  );

/** The left of the bar: the library and the score's name. */
export const Lead = (h: H, model: ProductModel) =>
  h.div.class("lead").children(
    h.button
      .class("ib")
      .attrs({
        type: "button",
        title: "Library (⌘O)",
        "aria-label": "Library",
        "aria-pressed": String(model.drawer),
      })
      .on("click", ProductMessage.ToggledDrawer())
      .children(Icon(h, "library")),
    h.button
      .class("score-name")
      .attrs({ type: "button", title: "Library (⌘O)" })
      .on("click", ProductMessage.ToggledDrawer())
      .children(
        model.scores?.find((score) => score.id === model.scoreId)?.title ||
          (model.scoreId === null ? "Not saved" : "Untitled"),
      ),
  );

/** The right of the bar: view-only, share, the score's menu and the account. */
export const Tail = (h: H, model: ProductModel, role: Role | undefined) => {
  const open = model.panel;
  const guest = model.me?.anonymous ?? true;

  return h.div.class("tail").children(
    role === "viewer" && h.span.class("badge", "view-only").children("View only"),
    !model.local &&
      model.scoreId !== null &&
      role === "owner" &&
      h.div.class("popover").children(
        h.button
          .class("chip")
          .attrs({ type: "button", title: "Share" })
          .on("click", ProductMessage.TogglePanel({ panel: "share" }))
          .children(Icon(h, "share"), "Share"),
        Drop(h, open === "share", 360, Sharing(h, model)),
      ),
    model.scoreId !== null &&
      h.div.class("popover").children(
        h.button
          .class("ib")
          .attrs({
            type: "button",
            title: "Score menu",
            "aria-label": "Score menu",
            "aria-pressed": String(open === "score" || open === "history"),
          })
          .on("click", ProductMessage.TogglePanel({ panel: "score" }))
          .children(Icon(h, "more")),
        Drop(h, open === "score", 220, Scoremenu(h, model.local)),
        Drop(h, open === "history", 360, Versions(h, model, role)),
      ),
    !model.local &&
      h.div.class("popover").children(
        h.button
          .class("avatar", guest && "guest")
          .attrs({
            type: "button",
            title: "Account",
            "aria-label": "Account",
            "aria-expanded": String(open === "account"),
          })
          .on("click", ProductMessage.TogglePanel({ panel: "account" }))
          .children(guest ? "G" : (model.me?.email?.[0]?.toUpperCase() ?? "?")),
        Drop(h, open === "account", 300, Account(h, model)),
      ),
  );
};

/** What the preview says, with the way out. */
export const Banner = (h: H, model: ProductModel, role: Role | undefined) =>
  model.preview !== null &&
  h.div
    .class("banner")
    .attrs({ role: "status" })
    .children(
      h.span.children(`Viewing version ${model.preview.seq}`),
      role !== "viewer" &&
        h.button
          .class("btn", "primary")
          .attrs({ type: "button" })
          .on("click", ProductMessage.ClickedRestore())
          .children("Restore"),
      h.button
        .class("btn")
        .attrs({ type: "button" })
        .on("click", ProductMessage.ClickedBackToLatest())
        .children("Back to latest"),
    );

/** Shown over the page when the score in the address is not in the library. */
export const Missing = (h: H, model: ProductModel) =>
  model.scores !== null &&
  model.scoreId !== null &&
  !model.scores.some((score) => score.id === model.scoreId) &&
  h.div
    .class("missing")
    .attrs({ role: "alert" })
    .children(
      h.div
        .class("panel")
        .children(
          h.b.children("This score doesn't exist or isn't shared with you"),
          h.button
            .class("btn", "primary")
            .attrs({ type: "button" })
            .on("click", ProductMessage.ToggledDrawer())
            .children("Open the library"),
        ),
    );
