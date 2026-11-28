import type { StillImage } from "@svjeez/vite/scene";

const escape = (text: string) =>
  text.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;");

/** The `<meta>` tags that make a page's link preview: the image, its size and type, what it shows, and the card kind. */
export const ogTags = (image: StillImage, site: URL, alt: string = image.desc): string => {
  const resolved = new URL(image.src, site);
  const url = resolved.href;

  const tags: Array<[string, string, string]> = [
    ["property", "og:image", url],
    ["property", "og:image:type", image.type],
    ["property", "og:image:width", String(image.width)],
    ["property", "og:image:height", String(image.height)],
    ["name", "twitter:card", "summary_large_image"],
    ["name", "twitter:image", url],
  ];
  if (resolved.protocol === "https:") {
    tags.splice(1, 0, ["property", "og:image:secure_url", url]);
  }
  if (alt) {
    tags.splice(tags.length - 2, 0, ["property", "og:image:alt", alt]);
    tags.push(["name", "twitter:image:alt", alt]);
  }
  return tags
    .map(([kind, name, content]) => `<meta ${kind}="${name}" content="${escape(content)}" />`)
    .join("\n    ");
};
