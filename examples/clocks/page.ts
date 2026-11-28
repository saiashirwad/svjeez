import { required } from "../required.ts";
import { mount, scrolled } from "svjeez/page";
import svg from "../dist/clocks.svg" with { type: "text" };

const card = required(document.querySelector<HTMLElement>("#card"));

card.innerHTML = svg;

const scene = mount(required(card.querySelector("svg")));
const open = scene.clock("open");

card.addEventListener("click", () => {
  (open.time > 0 ? open.reverse() : open.play()).catch(reportError);
});

scene.clock("grow").follow(scrolled(card));
