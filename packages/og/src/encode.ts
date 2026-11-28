import { openScene } from "svjeez/frames";
import type { OpenSceneOptions } from "svjeez/frames";

export type Format = "png" | "webp" | "jpeg";

export interface SnapshotOptions extends OpenSceneOptions {
  /** When to take the picture, given the scene's loop length in seconds. */
  readonly at: (duration: number) => number;
  readonly format: Format;
  readonly quality?: number;
}

export const checkEncoding = (format: Format, quality: number): void => {
  if (!["png", "jpeg", "webp"].includes(format)) {
    throw new Error(`Image format must be png, jpeg or webp, got ${format}.`);
  }

  if (!(Number.isFinite(quality) && quality >= 0 && quality <= 1)) {
    throw new Error(`Image quality must be from 0 to 1, got ${quality}.`);
  }
};

/**
 * One picture of SVG markup in its own headless Chromium: captured as a PNG, then encoded in the same page, so a render
 * opens one browser and closes it when done.
 */
export const snapshot = async (
  svg: string,
  { at, format, quality = 0.8, caller = "snapshot()", ...options }: SnapshotOptions,
): Promise<Uint8Array> => {
  checkEncoding(format, quality);
  const scene = await openScene(svg, { ...options, caller });

  try {
    const png = await scene.capture(at(scene.duration));

    if (format === "png") {
      return png;
    }

    const base64 = await scene.evaluate(
      async ({ data, format, quality }) => {
        const image = new Image();
        image.src = `data:image/png;base64,${data}`;
        await image.decode();
        const canvas = document.createElement("canvas");
        canvas.width = image.naturalWidth;
        canvas.height = image.naturalHeight;
        const context = canvas.getContext("2d");
        if (!context) {
          throw new Error("Image encoding needs a 2D canvas context.");
        }

        if (format === "jpeg") {
          context.fillStyle = "#fff";
          context.fillRect(0, 0, canvas.width, canvas.height);
        }

        context.drawImage(image, 0, 0);

        const url = canvas.toDataURL(`image/${format}`, quality);
        const comma = url.indexOf(",");
        if (comma < 0) {
          throw new Error("Canvas did not produce an encoded image.");
        }
        return url.slice(comma + 1);
      },
      { data: Buffer.from(png).toString("base64"), format, quality },
    );

    return Buffer.from(base64, "base64");
  } finally {
    await scene.close();
  }
};
