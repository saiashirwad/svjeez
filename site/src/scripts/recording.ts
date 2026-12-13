import { restyle, seek } from "svjeez/page";
import { themeOf } from "../palettes";
import { required } from "../required";
import { palette, PALETTECHANGE } from "./palette";
import { calm, scheme, THEMECHANGE } from "./scheme";

const host = required(document.querySelector<HTMLElement>(".board"));
const image = required(host.querySelector("img"));
const timeline = required(document.querySelector<HTMLElement>(".timeline"));
const duration = Number(timeline.dataset.duration);
const listing = required(document.querySelector<HTMLElement>(".source"));
const lines = listing.querySelectorAll<HTMLElement>(".line");
const cues = Array.from(timeline.querySelectorAll("button"), (button) => ({
  button,
  at: Number(button.dataset.at),
  from: Number(button.dataset.from),
  line: required(listing.querySelector<HTMLElement>(`.line[data-line="${button.dataset.line}"]`)),
}));
const play = required(document.querySelector<HTMLButtonElement>("#play"));
const time = required(document.querySelector("#time"));

const response = await fetch(image.src);
if (!response.ok) {
  throw new Error(`Could not load the board recording (${response.status})`);
}
// The player handles reduced motion so visitors can still seek and play manually.
const markup = (await response.text()).replaceAll(
  "@media (prefers-reduced-motion:reduce)",
  "@media not all",
);
const shadow = host.attachShadow({ mode: "open" });
let seconds = calm.matches ? Number(timeline.dataset.start) : 0;
let active = -1;
let highlighted: HTMLElement | undefined;
let pointing = false;
let frame = 0;
let previous = 0;

// Keep the recording's ids and animation rules local to the board.
function mount() {
  shadow.innerHTML = restyle(markup, {
    scheme: scheme(),
    theme: themeOf(palette(), markup),
    css: "svg{display:block;width:100%;height:auto}text{font-family:Geist,system-ui,sans-serif}",
  });
  const svg = required(shadow.querySelector("svg"));
  svg.setAttribute("aria-label", image.alt);
  return svg;
}

let svg = mount();
function followChapter() {
  if (pointing || listing.matches(":focus-visible, :has(:focus-visible), :active")) {
    return;
  }
  const chapter = required(highlighted?.closest("section"));
  if (
    chapter.offsetTop < listing.scrollTop ||
    chapter.offsetTop + chapter.offsetHeight > listing.scrollTop + listing.clientHeight
  ) {
    listing.scrollTop = chapter.offsetTop;
  }
}

function paint(selected?: HTMLElement) {
  seek(seconds, svg);
  time.textContent = `${seconds.toFixed(2)} / ${duration.toFixed(2)} s`;
  const index = cues.findLastIndex(({ from }) => from <= seconds);
  const cue = required(cues[index]);
  const end = cues[index + 1]?.from ?? duration;
  cue.button.style.setProperty("--position", `${(100 * (seconds - cue.from)) / (end - cue.from)}%`);
  if (active === index && !selected && highlighted === cue.line) {
    return;
  }
  highlighted?.removeAttribute("aria-current");
  cues[active]?.button.removeAttribute("aria-current");
  active = index;
  cues.forEach(({ button }, i) => button.classList.toggle("past", i < index));
  cue.button.setAttribute("aria-current", "step");
  highlighted = selected ?? cue.line;
  highlighted.setAttribute("aria-current", "step");
}

function tick(now: number) {
  seconds = (seconds + Math.max(0, now - previous) / 1000) % duration;
  previous = now;
  const lastCue = active;
  paint();
  if (active !== lastCue) {
    followChapter();
  }
  frame = requestAnimationFrame(tick);
}

function pause() {
  cancelAnimationFrame(frame);
  frame = 0;
  play.textContent = "▶ Play";
}

function jump(index: number, line?: HTMLElement) {
  pause();
  seconds = required(cues[index]).at;
  paint(line);
  if (!line) {
    followChapter();
  }
}

cues.forEach(({ button }, index) => button.addEventListener("click", () => jump(index)));
for (const line of lines) {
  if (line.dataset.cue) {
    line.addEventListener("click", () => jump(Number(line.dataset.cue), line));
  }
}
listing.addEventListener("pointerenter", () => {
  pointing = true;
});
listing.addEventListener("pointerleave", (event) => {
  pointing = false;
  if (frame && event.pointerType === "mouse" && !event.buttons) {
    followChapter();
  }
});

function resume() {
  play.textContent = "Ⅱ Pause";
  previous = performance.now();
  frame = requestAnimationFrame(tick);
}

for (const chapter of listing.querySelectorAll<HTMLButtonElement>(".chapter")) {
  chapter.addEventListener("click", () => {
    pause();
    seconds = Number(chapter.dataset.from);
    paint();
    resume();
  });
}

play.addEventListener("click", () => (frame ? pause() : resume()));
calm.addEventListener("change", () => {
  if (calm.matches) {
    pause();
  }
});
for (const event of [PALETTECHANGE, THEMECHANGE]) {
  addEventListener(event, () => {
    svg = mount();
    seek(seconds, svg);
  });
}
paint();
followChapter();
if (!calm.matches) {
  resume();
}
