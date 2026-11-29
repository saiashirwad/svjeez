import { dirname, join } from "node:path";
import { createRequire } from "node:module";
import type {
  BufferTarget,
  Output,
  OutputFormat,
  VideoSampleSource,
  VideoSample,
  Mp4OutputFormat,
  WebMOutputFormat,
  canEncodeVideo,
  QUALITY_LOW,
  QUALITY_MEDIUM,
  QUALITY_HIGH,
} from "mediabunny";
import type { Seconds } from "svjeez";
import { openScene } from "svjeez/frames";
import { UsageError } from "svjeez/render";
import type { Scheme, CaptureOptions } from "svjeez/frames";

const FORMATS = {
  mp4: { mime: "video/mp4", codecs: ["avc", "hevc", "vp9", "av1"], alpha: false },
  webm: { mime: "video/webm", codecs: ["vp9", "vp8", "av1"], alpha: true },
} as const;

export type VideoFormat = keyof typeof FORMATS;

export type VideoCodec<F extends VideoFormat = VideoFormat> = (typeof FORMATS)[F]["codecs"][number];

const QUALITIES = { low: "QUALITY_LOW", medium: "QUALITY_MEDIUM", high: "QUALITY_HIGH" } as const;

export type VideoQuality = keyof typeof QUALITIES;

export type VideoOptions = CaptureOptions & {
  readonly fps?: number;
  readonly loops?: number;
  readonly quality?: VideoQuality;
  /** How many browser tabs capture frames in parallel. More is faster and uses more memory. Default 4. */
  readonly pages?: number;
} & (
    | { readonly format?: "mp4"; readonly codec?: VideoCodec<"mp4"> }
    | { readonly format: "webm"; readonly codec?: VideoCodec<"webm"> }
  );

export interface Video {
  readonly bytes: Uint8Array;
  readonly mime: string;
  readonly format: VideoFormat;
  readonly codec: VideoCodec;
  readonly duration: Seconds;
  readonly frames: number;
  readonly scheme: Scheme;
}

const isFormat = (format: string): format is VideoFormat => Object.hasOwn(FORMATS, format);

const isQuality = (quality: string): quality is VideoQuality => Object.hasOwn(QUALITIES, quality);

const allows = (format: VideoFormat, codec: string): codec is VideoCodec =>
  FORMATS[format].codecs.some((allowed) => allowed === codec);

const BUNDLE = join(
  dirname(createRequire(import.meta.url).resolve("mediabunny")),
  "mediabunny.min.cjs",
);

type Page = typeof globalThis & {
  Mediabunny: {
    Output: typeof Output;
    BufferTarget: typeof BufferTarget;
    Mp4OutputFormat: typeof Mp4OutputFormat;
    WebMOutputFormat: typeof WebMOutputFormat;
    VideoSampleSource: typeof VideoSampleSource;
    VideoSample: typeof VideoSample;
    canEncodeVideo: typeof canEncodeVideo;
    QUALITY_LOW: typeof QUALITY_LOW;
    QUALITY_MEDIUM: typeof QUALITY_MEDIUM;
    QUALITY_HIGH: typeof QUALITY_HIGH;
  };
  svjeezVideo: {
    output: Output<OutputFormat, BufferTarget>;
    source: VideoSampleSource;
  };
};

export const video = async (svg: string, options: VideoOptions = {}): Promise<Video> => {
  const format = options.format ?? "mp4";

  if (!isFormat(format)) {
    throw new UsageError(`video() needs a format of mp4 or webm, got ${format}.`);
  }
  const { mime, codecs, alpha } = FORMATS[format];
  const codec = options.codec ?? codecs[0];

  if (!allows(format, codec)) {
    throw new UsageError(`video() needs a ${format} codec of ${codecs.join(", ")}, got ${codec}.`);
  }
  const fps = options.fps ?? 30;

  if (!(fps > 0 && Number.isFinite(fps))) {
    throw new UsageError(`video() needs a positive, finite fps, got ${fps}.`);
  }
  const loops = options.loops ?? 1;

  if (!(Number.isInteger(loops) && loops > 0)) {
    throw new UsageError(`video() needs a positive whole number of loops, got ${loops}.`);
  }
  const quality = options.quality ?? "high";

  if (!isQuality(quality)) {
    throw new UsageError(`video() needs a quality of low, medium or high, got ${quality}.`);
  }
  const pages = options.pages ?? 4;

  if (!(Number.isInteger(pages) && pages > 0)) {
    throw new UsageError(`video() needs a positive whole number of pages, got ${pages}.`);
  }
  const transparent = options.background === "transparent";

  if (transparent && !alpha) {
    throw new UsageError(
      `video() can't keep a transparent background in ${format}. Use format: "webm", or pass a background color.`,
    );
  }

  const scene = await openScene(svg, { ...options, pages, caller: "video()" });

  try {
    if (!(scene.duration > 0)) {
      throw new UsageError(
        "video() needs an animated scene, got one whose loop lasts 0s. Use renderFrames() for a still.",
      );
    }
    const { playbackRate } = scene;
    const frames = Math.max(1, Math.round((scene.duration / playbackRate) * loops * fps));
    await scene.addScript(BUNDLE);
    const encoding = transparent ? "fast-png" : "jpeg";
    const type = transparent ? "image/png" : "image/jpeg";
    const first = await scene.capture(0, encoding);

    const measured = await scene.evaluate(
      async (url) => {
        const bitmap = await createImageBitmap(await (await fetch(url)).blob());
        const { width, height } = bitmap;
        bitmap.close();

        return { width, height };
      },
      `data:${type};base64,${Buffer.from(first).toString("base64")}`,
    );

    const width = measured.width & ~1;
    const height = measured.height & ~1;

    const supported = await scene.evaluate(
      ({ codec, width, height, fps, quality, transparent }) => {
        // eslint-disable-next-line typescript/no-unsafe-type-assertion -- addScript() installed Mediabunny in this isolated browser realm.
        const M = (globalThis as Page).Mediabunny;

        return M.canEncodeVideo(codec, {
          width,
          height,
          frameRate: fps,
          quality: M[quality],
          alpha: transparent ? "keep" : "discard",
        });
      },
      { codec, width, height, fps, quality: QUALITIES[quality], transparent },
    );

    if (!supported) {
      throw new UsageError(
        `video() needs a Chromium that can encode ${codec} at ${width} by ${height}, and this one can't. Try another codec or format: "webm", or pass executablePath to Google Chrome.`,
      );
    }

    await scene.evaluate(
      async ({ format, codec, fps, quality, transparent }) => {
        // eslint-disable-next-line typescript/no-unsafe-type-assertion -- addScript() installed Mediabunny in this isolated browser realm.
        const page = globalThis as Page;
        const M = page.Mediabunny;

        const output = new M.Output({
          format: format === "mp4" ? new M.Mp4OutputFormat() : new M.WebMOutputFormat(),
          target: new M.BufferTarget(),
        });

        const source = new M.VideoSampleSource({
          codec,
          quality: M[quality],
          alpha: transparent ? "keep" : "discard",
        });

        output.addVideoTrack(source, { frameRate: fps });
        await output.start();
        page.svjeezVideo = { output, source };
      },
      { format, codec, fps, quality: QUALITIES[quality], transparent },
    );

    // Captures run ahead of the encoder, which still takes the frames in order.
    const pending: Array<Promise<Uint8Array>> = [];
    let next = 0;

    for (let i = 0; i < frames; i++) {
      for (; next < frames && next < i + pages * 2; next++) {
        const shot =
          next === 0
            ? Promise.resolve(first)
            : scene.capture(((next / fps) * playbackRate) % scene.duration, encoding);

        // A shot that fails before its turn is reported when it is awaited, not as unhandled.
        shot.catch(() => {});
        pending.push(shot);
      }

      const capture = pending.shift();
      if (!capture) {
        throw new Error("Video frame capture queue is empty.");
      }
      const shot = await capture;

      await scene.evaluate(
        async ({ shot, type, i, fps, width, height }) => {
          // eslint-disable-next-line typescript/no-unsafe-type-assertion -- The preceding evaluate() initialized svjeezVideo in this browser realm.
          const page = globalThis as Page;
          const blob = await (await fetch(`data:${type};base64,${shot}`)).blob();
          const bitmap = await createImageBitmap(blob, 0, 0, width, height);

          const sample = new page.Mediabunny.VideoSample(bitmap, {
            timestamp: i / fps,
            duration: 1 / fps,
          });

          await page.svjeezVideo.source.add(sample);
          sample.close();
          bitmap.close();
        },
        { shot: Buffer.from(shot).toString("base64"), type, i, fps, width, height },
      );
    }

    const bytes = await scene.evaluate(async () => {
      // eslint-disable-next-line typescript/no-unsafe-type-assertion -- The preceding evaluate() initialized svjeezVideo in this browser realm.
      const { output } = (globalThis as Page).svjeezVideo;
      await output.finalize();
      const buffer = output.target.buffer;
      if (!buffer) {
        throw new Error("Video encoder finalized without a buffer.");
      }
      const bytes = new Uint8Array(buffer);
      let binary = "";

      for (let i = 0; i < bytes.length; i += 0x80_00) {
        binary += String.fromCharCode(...bytes.subarray(i, i + 0x80_00));
      }

      return btoa(binary);
    }, undefined);

    return {
      bytes: new Uint8Array(Buffer.from(bytes, "base64")),
      mime,
      format,
      codec,
      duration: frames / fps,
      frames,
      scheme: scene.scheme,
    };
  } finally {
    await scene.close();
  }
};
