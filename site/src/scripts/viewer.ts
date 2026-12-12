import { player } from "svjeez/page";
import type { Player } from "svjeez/page";
import { proof } from "../proof";
import type { FileFacts } from "../proof";
import { required } from "../required";
import { copy } from "./copy";
import { look } from "./look";
import { PALETTECHANGE } from "./palette";
import { calm, scheme, THEMECHANGE } from "./scheme";

const main = required(document.querySelector("main"));
const plate = required(main.querySelector(".plate"));
const strip = required(main.querySelector<HTMLElement>(".frames"));
const frames = [...strip.querySelectorAll("a")];
const prev = required(main.querySelector<HTMLAnchorElement>(".prev"));
const next = required(main.querySelector<HTMLAnchorElement>(".next"));
const back = required(main.querySelector<HTMLAnchorElement>(".back"));
const source = required(main.querySelector<HTMLAnchorElement>(".source"));
const panel = required(main.querySelector<HTMLElement>("#listing"));
const button = required(panel.querySelector("button"));
const say = required(button.querySelector<HTMLElement>("[role=status]"));
const loading = required(panel.querySelector<HTMLElement>(".loading"));
const listing = required(panel.querySelector("a"));
const repo = new URL("../", listing.href);
let current = required(frames.find((link) => link.hasAttribute("aria-current")));
let active = player(required(plate.querySelector("img")), { adopt: true, look });
const players = new Map<HTMLAnchorElement, Player>();

// A detached player decodes a neighbor without replacing the visible image. A cold
// jump starts with the already loaded filmstrip poster while its SVG arrives.
function prepare(link: HTMLAnchorElement) {
  let scene = players.get(link);
  if (!scene) {
    const poster = required(link.querySelector("img"));
    const img = new Image();
    img.alt = required(link.dataset.desc);
    img.dataset.svjeez = required(poster.dataset.svjeez);
    img.toggleAttribute("data-themed", poster.hasAttribute("data-themed"));
    img.src = poster.currentSrc || poster.src;
    scene = player(img, { look });
    players.set(link, scene);
  }
  if (link === current) {
    // Measure the mounted image so reduced motion gets a full-size poster.
    plate.replaceChildren(scene.img);
    active = scene;
  }
  (calm.matches ? scene.still() : scene.play()).catch(reportError);
}

function center() {
  strip.scrollLeft = current.offsetLeft + (current.offsetWidth - strip.clientWidth) / 2;
}
new ResizeObserver(center).observe(strip);

function neighbors() {
  const index = frames.indexOf(current);
  const before = required(frames.at(index - 1));
  const after = required(frames[(index + 1) % frames.length]);
  for (const [arrow, link, label] of [
    [prev, before, "Previous"],
    [next, after, "Next"],
  ] as const) {
    arrow.href = link.href;
    arrow.title = link.title;
    arrow.setAttribute("aria-label", label + ": " + link.title);
    if (!calm.matches) {
      prepare(link);
    }
  }
}

function posters() {
  for (const picture of strip.querySelectorAll("source")) {
    picture.media = scheme() === "dark" ? "all" : "not all";
  }
}

function repaint() {
  posters();
  for (const scene of players.values()) {
    if (scene !== active) {
      scene.stop({ fade: false }).catch(reportError);
    }
  }
  if (!players.has(current)) {
    active.refresh().catch(reportError);
  } else if (calm.matches) {
    active.still().catch(reportError);
  } else if (active.state === "still") {
    active.play().catch(reportError);
  } else {
    active.refresh().catch(reportError);
  }
  neighbors();
}
addEventListener(THEMECHANGE, repaint);
addEventListener(PALETTECHANGE, repaint);
calm.addEventListener("change", repaint);

// Only the source panel loads highlighted code. Ignore late responses after navigation.
const listings = new Map<string, HTMLPreElement>();
let pending: AbortController | undefined;
async function showSource(name: string) {
  pending?.abort();
  const open = location.hash === "#source";
  panel.hidden = !open;
  source.setAttribute("aria-expanded", String(open));
  for (const link of [...frames, prev, next]) {
    link.hash = open ? "source" : "";
  }
  if (!open) {
    return;
  }
  panel.querySelector("pre")?.remove();
  button.disabled = true;
  say.textContent = "";
  loading.hidden = false;
  loading.textContent = "Loading source…";
  let pre = listings.get(name);
  if (!pre) {
    const controller = new AbortController();
    pending = controller;
    try {
      const result = await fetch("/examples/source/" + name, { signal: controller.signal });
      if (!result.ok) {
        throw new Error(result.statusText);
      }
      const html = await result.text();
      if (controller.signal.aborted) {
        return;
      }
      pre = required(new DOMParser().parseFromString(html, "text/html").querySelector("pre"));
      listings.set(name, pre);
    } catch {
      if (!controller.signal.aborted) {
        const raw = document.createElement("a");
        raw.href = source.href;
        raw.textContent = "Open plain TypeScript ↗";
        loading.replaceChildren(raw);
      }
      return;
    }
  }
  loading.hidden = true;
  panel.append(pre);
  button.disabled = false;
  const imports = pre.textContent.match(/^(?:import [^;]+;\s*)+/)?.[0];
  if (imports && !pre.scrollTop) {
    pre.scrollTop =
      (imports.split("\n").length - 1) * Number.parseFloat(getComputedStyle(pre).lineHeight);
  }
}

button.addEventListener("click", () => {
  const code = required(panel.querySelector("code"));
  copy(button, code.textContent, { say, fallback: code }).catch(reportError);
});

function select(link: HTMLAnchorElement) {
  const name = required(link.pathname.split("/").at(-1));
  if (current !== link) {
    current.removeAttribute("aria-current");
    current = link;
    current.setAttribute("aria-current", "page");
    const poster = required(link.querySelector("img"));
    const file: FileFacts = {
      src: required(link.dataset.src),
      width: Number(poster.getAttribute("width")),
      height: Number(poster.getAttribute("height")),
      gzip: Number(link.dataset.gzip),
      script: Number(link.dataset.script),
    };
    const info = proof(file, name, required(link.dataset.desc));
    const download = required(main.querySelector<HTMLAnchorElement>(".download"));
    download.href = file.src;
    download.download = name + ".svg";
    const menu = required(main.querySelector<HTMLElement>(".proof-menu"));
    menu.hidePopover?.();
    required(main.querySelector("[data-proof-size]")).textContent = info.size;
    required(main.querySelector(".proof-chip")).setAttribute(
      "aria-label",
      info.size + " SVG file. Open, copy or download it.",
    );
    required(menu.querySelector("[data-proof-file]")).textContent = info.download;
    required(menu.querySelector("[data-proof-facts]")).textContent = info.facts;
    required(menu.querySelector("[data-proof-tag]")).textContent = info.tag;
    required(menu.querySelector<HTMLElement>("[data-proof-copy]")).dataset.copy = info.tag;
    required(menu.querySelector<HTMLAnchorElement>("[data-proof-open]")).href = file.src;
    const save = required(menu.querySelector<HTMLAnchorElement>("[data-proof-download]"));
    save.href = file.src;
    save.download = info.download;
    document.title = link.title + " · svjeez";
    required(main.querySelector("h1")).textContent = link.title;
    const canonical = required(document.querySelector<HTMLLinkElement>('link[rel="canonical"]'));
    canonical.href = new URL(link.pathname, canonical.href).href;
    required(document.querySelector<HTMLMetaElement>('meta[name="description"]')).content =
      required(link.dataset.desc);
    if (back.hash) {
      back.hash = name;
    }
    source.href = link.pathname + ".txt";
    listing.href = new URL(name + "/index.ts", repo).href;
    required(panel.querySelector<HTMLElement>(".project")).hidden = !("project" in link.dataset);
    required(main.querySelector<HTMLElement>(".reel-link")).hidden = !("reel" in link.dataset);
    main.style.setProperty("--ratio", String(file.width / file.height));
    prepare(link);
    center();
  }
  showSource(name).catch(reportError);
  neighbors();
}

function modified(event: MouseEvent) {
  return (
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey ||
    event.defaultPrevented ||
    event.button !== 0
  );
}
for (const target of [...frames, prev, next]) {
  target.addEventListener("click", (event) => {
    if (modified(event)) {
      return;
    }
    const link = frames.find((item) => item.pathname === target.pathname);
    if (!link) {
      return;
    }
    event.preventDefault();
    if (current === link) {
      return;
    }
    history.pushState(null, "", link.href);
    select(link);
  });
}
source.addEventListener("click", (event) => {
  if (modified(event)) {
    return;
  }
  event.preventDefault();
  history.replaceState(
    history.state,
    "",
    location.pathname + location.search + (panel.hidden ? "#source" : ""),
  );
  select(current);
});
addEventListener("popstate", () => {
  const link = frames.find((item) => item.pathname === location.pathname);
  if (link) {
    select(link);
  }
});
addEventListener("keydown", (event: KeyboardEvent) => {
  if (
    event.defaultPrevented ||
    event.metaKey ||
    event.ctrlKey ||
    event.altKey ||
    event.shiftKey ||
    document.querySelector(".proof-menu:popover-open")
  ) {
    return;
  }
  if (event.key === "Escape") {
    (panel.hidden ? back : source).click();
    return;
  }
  if (
    panel.contains(document.activeElement) ||
    document.activeElement?.matches("input,textarea,[contenteditable]")
  ) {
    return;
  }
  if (event.key === "ArrowLeft") {
    prev.click();
  }
  if (event.key === "ArrowRight") {
    next.click();
  }
});
posters();
select(current);
