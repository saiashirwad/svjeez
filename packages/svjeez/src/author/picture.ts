import { SceneError } from "../model/scene-error";
import { traced } from "./identity";
import { withCommon } from "./nodes";
import type { PictureProps, SceneElement } from "./nodes";
import { readSource } from "./source";
import { isString } from "../model/guards";
import { base64 } from "../model/base64";

type ImageFormat = "svg" | "png" | "jpeg" | "gif" | "webp";

export interface PictureData {
  /** A `data:` URI when the bytes are embedded, or the URL itself for a `picture.ref`. */
  readonly href: string;
  readonly width: number;
  readonly height: number;
  readonly format: ImageFormat | undefined;
  /** What it adds to the SVG: the whole data URI, or the length of a referenced URL. */
  readonly bytes: number;
  /** `embed` travels inside the SVG; `ref` is fetched by the viewer, so it fails where an SVG may not fetch (`<img>`, CSS background). */
  readonly mode: "embed" | "ref";
}

export interface PictureSize {
  readonly width: number;
  readonly height: number;
}

interface Codec {
  readonly mime: string;
  readonly matches: (bytes: Uint8Array) => boolean;
  readonly size: (bytes: Uint8Array) => PictureSize | undefined;
}

const ascii = (bytes: Uint8Array, at: number, text: string): boolean =>
  // eslint-disable-next-line typescript/no-misused-spread -- File signatures are ASCII code points, not grapheme clusters.
  [...text].every((char, i) => bytes[at + i] === char.charCodeAt(0));

// Missing bytes retain the zero coercion of the bitwise decoders on truncated metadata.
const be16 = (b: Uint8Array, at: number): number => ((b[at] ?? 0) << 8) | (b[at + 1] ?? 0);
const le16 = (b: Uint8Array, at: number): number => (b[at] ?? 0) | ((b[at + 1] ?? 0) << 8);
const le24 = (b: Uint8Array, at: number): number => le16(b, at) | ((b[at + 2] ?? 0) << 16);

const png: Codec = {
  mime: "image/png",
  matches: (b) =>
    b.length >= 24 && b[0] === 0x89 && ascii(b, 1, "PNG\r\n") && b[6] === 0x1a && b[7] === 0x0a,
  size: (b) => ({
    width: be16(b, 16) * 65_536 + be16(b, 18),
    height: be16(b, 20) * 65_536 + be16(b, 22),
  }),
};

const isSof = (marker: number): boolean =>
  marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;

const hasNoLength = (marker: number): boolean =>
  marker === 0x01 || (marker >= 0xd0 && marker <= 0xd9);

const exifOrientation = (b: Uint8Array, start: number, end: number): number | undefined => {
  if (end > b.length || !ascii(b, start, "Exif\0\0")) {
    return undefined;
  }
  const tiff = start + 6;
  const little = ascii(b, tiff, "II");
  const u16 = (at: number) => (little ? le16(b, at) : be16(b, at));

  const u32 = (at: number) =>
    little ? (le16(b, at) | (le16(b, at + 2) << 16)) >>> 0 : be16(b, at) * 65_536 + be16(b, at + 2);

  const ifd = tiff + u32(tiff + 4);

  if (ifd + 2 > end) {
    return undefined;
  }

  for (
    let entry = ifd + 2, count = u16(ifd);
    count > 0 && entry + 12 <= end;
    count--, entry += 12
  ) {
    if (u16(entry) === 0x01_12) {
      return u16(entry + 8);
    }
  }

  return undefined;
};

const jpeg: Codec = {
  mime: "image/jpeg",
  matches: (b) => b.length >= 4 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  size: (b) => {
    let orientation = 1;
    let at = 2;

    while (at + 4 <= b.length) {
      if (b[at] !== 0xff || b[at + 1] === 0xff) {
        at++;
        continue;
      }

      const marker = b[at + 1];

      if (marker === undefined) {
        return undefined;
      }

      if (marker === 0xe1) {
        orientation = exifOrientation(b, at + 4, at + 2 + be16(b, at + 2)) ?? orientation;
      }

      if (isSof(marker)) {
        if (at + 9 > b.length) {
          return undefined;
        }
        const [height, width] = [be16(b, at + 5), be16(b, at + 7)];

        return orientation >= 5 && orientation <= 8
          ? { width: height, height: width }
          : { width, height };
      }

      at += hasNoLength(marker) ? 2 : 2 + be16(b, at + 2);
    }

    return undefined;
  },
};

const gif: Codec = {
  mime: "image/gif",
  matches: (b) =>
    b.length >= 10 && ascii(b, 0, "GIF8") && (b[4] === 0x37 || b[4] === 0x39) && b[5] === 0x61,
  size: (b) => ({ width: le16(b, 6), height: le16(b, 8) }),
};

const webp: Codec = {
  mime: "image/webp",
  matches: (b) => b.length >= 30 && ascii(b, 0, "RIFF") && ascii(b, 8, "WEBP"),
  size: (b) => {
    if (ascii(b, 12, "VP8X")) {
      return { width: 1 + le24(b, 24), height: 1 + le24(b, 27) };
    }

    if (ascii(b, 12, "VP8L")) {
      const bits = (le16(b, 21) | (le16(b, 23) << 16)) >>> 0;

      return { width: (bits & 0x3f_ff) + 1, height: ((bits >>> 14) & 0x3f_ff) + 1 };
    }

    if (ascii(b, 12, "VP8 ")) {
      return { width: le16(b, 26) & 0x3f_ff, height: le16(b, 28) & 0x3f_ff };
    }

    return undefined;
  },
};

const SVG_ROOT =
  /^\uFEFF?(?:\s+|<\?xml[\s\S]*?\?>|<!--[\s\S]*?-->|<!DOCTYPE[^>[]*(?:\[[\s\S]*?\])?\s*>)*<svg\b((?:"[^"]*"|'[^']*'|[^>"'])*)>/i;

const attribute = (attrs: string, name: string): string | undefined =>
  new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`)
    .exec(attrs)
    ?.slice(1)
    .find((value) => value !== undefined);

const pixels = (value: string | undefined): number | undefined => {
  const match = /^\s*(\d*\.?\d+)\s*(?:px)?\s*$/.exec(value ?? "");

  return match ? Number(match[1]) : undefined;
};

const svgSize = (markup: string): PictureSize | undefined => {
  const attrs = SVG_ROOT.exec(markup)?.[1] ?? "";
  const width = pixels(attribute(attrs, "width"));
  const height = pixels(attribute(attrs, "height"));

  if (width && height) {
    return { width, height };
  }

  const box = attribute(attrs, "viewBox")
    ?.trim()
    .split(/[\s,]+/)
    .map(Number);

  const boxWidth = box?.[2];
  const boxHeight = box?.[3];

  if (
    box?.length !== 4 ||
    boxWidth === undefined ||
    boxHeight === undefined ||
    !(boxWidth > 0 && boxHeight > 0)
  ) {
    return undefined;
  }
  const ratio = boxWidth / boxHeight;

  if (width) {
    return { width, height: width / ratio };
  }

  if (height) {
    return { width: height * ratio, height };
  }

  return { width: boxWidth, height: boxHeight };
};

const svg: Codec = {
  mime: "image/svg+xml",
  matches: (b) => SVG_ROOT.test(new TextDecoder().decode(b)),
  size: (b) => svgSize(new TextDecoder().decode(b)),
};

const FORMATS: Readonly<Record<ImageFormat, Codec>> = { png, jpeg, gif, webp, svg };
const isFormat = (key: string): key is ImageFormat => Object.hasOwn(FORMATS, key);

const svgHref = (markup: string): `data:${string}` =>
  `data:image/svg+xml,${markup.trim().replaceAll(/[%#<>"\r\n\t]/g, encodeURIComponent)}`;

const SUPPORTED = Object.keys(FORMATS).join(", ");

const from = (source: Uint8Array | ArrayBuffer | string): PictureData => {
  const bytes = isString(source)
    ? new TextEncoder().encode(source)
    : ArrayBuffer.isView(source)
      ? source
      : new Uint8Array(source);

  const format = Object.keys(FORMATS)
    .filter(isFormat)
    .find((key) => FORMATS[key].matches(bytes));

  if (!format) {
    throw new SceneError(`Unknown image format. picture.from() reads ${SUPPORTED}.`);
  }
  const codec = FORMATS[format];
  const size = codec.size(bytes);

  if (!size || !(size.width > 0 && size.height > 0)) {
    throw new SceneError(
      format === "svg"
        ? "This SVG has no size. Give the root <svg> a width and height or a viewBox."
        : `Could not read the size of this ${format} image. The file may be truncated.`,
    );
  }

  const data =
    format === "svg"
      ? svgHref(new TextDecoder().decode(bytes))
      : (`data:${codec.mime};base64,${base64(bytes)}` as const);

  return { href: data, ...size, format, bytes: data.length, mode: "embed" };
};

export const picture = Object.assign(
  (props: PictureProps): SceneElement =>
    traced({ type: "picture", props: withCommon(props) }, "picture"),
  {
    from,
    /** Draws an image by URL instead of embedding it. The size is the file's own, as the SVG cannot read it. */
    ref: (href: string, size: PictureSize): PictureData => {
      if (!(size.width > 0 && size.height > 0)) {
        throw new SceneError(
          `picture.ref() needs the image's width and height, got ${size.width} by ${size.height}.`,
        );
      }

      return { href, ...size, format: undefined, bytes: href.length, mode: "ref" };
    },
    load: async (source: string | URL): Promise<PictureData> => from(await readSource(source)),
  },
);
