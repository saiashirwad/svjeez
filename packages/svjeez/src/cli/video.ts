import { basename, extname } from "node:path";
import { Console, Effect } from "effect";
import { Command, Flag } from "effect/cli";
import { validateSvg } from "../svg/validate";
import {
  PARAM_FLAGS,
  background,
  colorScheme,
  optional,
  out,
  scale,
  sceneFile,
  toggle,
} from "./flags";
import { build, loadOptional } from "./load";
import { attempt, usage, warnAll, writeOut } from "./runtime";

type Encode = (
  svg: string,
  options: {
    format: string;
    fps?: number;
    loops?: number;
    quality?: string;
    pages?: number;
    scale?: number;
    scheme?: string;
    background?: string;
  },
) => Promise<{
  bytes: Uint8Array;
  codec: string;
  frames: number;
  duration: number;
  scheme: string;
}>;

const VIDEO = "@svjeez/video";

const isEncode = (value: unknown): value is Encode => typeof value === "function";

export const video = Command.make(
  "video",
  {
    file: sceneFile,
    out: out("the file to write; the format follows its extension, else mp4"),
    format: optional(Flag.Literals("format", ["mp4", "webm"])),
    fps: optional(Flag.Finite("fps")),
    loops: optional(
      Flag.Int("loops").pipe(
        Flag.withDescription("how many loops of the scene to encode (default 1)"),
      ),
    ),
    quality: optional(Flag.Literals("quality", ["low", "medium", "high"])),
    pages: optional(
      Flag.Int("pages").pipe(
        Flag.withDescription(
          "browser tabs that capture frames at once (default 4): more is faster and uses more memory",
        ),
      ),
    ),
    scale: scale("video"),
    preview: toggle(
      "preview",
      "a fast, small render for review loops: fps 12, scale 1, quality low. --fps, --scale and --quality still win over it.",
    ),
    "color-scheme": colorScheme,
    background,
    ...PARAM_FLAGS,
  },
  Effect.fn("video")(function* (values) {
    const { file } = values;
    const extension = values.out ? extname(values.out).slice(1) : "";
    const named = extension === "mp4" || extension === "webm" ? extension : undefined;
    const format = values.format ?? named ?? "mp4";

    if (named && named !== format) {
      return yield* usage(
        `--format ${format} doesn't match --out ${values.out}. Pass one, or make them agree.`,
      );
    }

    const loaded = yield* loadOptional(VIDEO, "video");
    const encode =
      "video" in loaded && isEncode(loaded.video)
        ? loaded.video
        : yield* usage(`${VIDEO} has no video().`);
    const built = yield* build(file, values);

    yield* warnAll([...built.warnings, ...validateSvg(built.svg).warnings]);

    const encoded = yield* attempt(() =>
      encode(built.svg, {
        format,
        fps: values.fps ?? (values.preview ? 12 : undefined),
        loops: values.loops,
        quality: values.quality ?? (values.preview ? "low" : undefined),
        pages: values.pages,
        scale: values.scale ?? (values.preview ? 1 : undefined),
        scheme: values["color-scheme"],
        background: values.background,
      }),
    );
    const path = values.out ?? `${basename(file, extname(file))}.${format}`;

    yield* writeOut(path, encoded.bytes);
    yield* Console.log(
      `${path}: ${encoded.codec}, ${encoded.frames} frames, ${Number(encoded.duration.toFixed(3))}s, ${encoded.scheme}`,
    );
  }),
).pipe(Command.withDescription("Encode loops of the scene as MP4 or WebM, through @svjeez/video."));
