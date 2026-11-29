/**
 * A page for trying tab notation: type tab text, see it rendered.
 * Run `bun --hot tab/playground.ts` from examples/; edits to @svjeez/tab reload too.
 */
import { measureTab, tab } from "@svjeez/tab";
import type { TabProps } from "@svjeez/tab";
import { Schema } from "effect";
import { group, scene, shape } from "svjeez";
import { emitSvg } from "svjeez/render";
import { geist } from "../fonts/faces";
import { theme } from "../theme";

const PRESETS = {
  "Note values": `# w h q e s t set the note value; a dot after it adds a dot
w 0/6 | h 3/5 5/5 | q 0/4 2/4 3/4 5/4 | e 5/3 7/3 5/3 7/3 s 5/2 7/2 8/2 7/2 5/2 7/2 8/2 7/2 |
t 5/1 7/1 8/1 7/1 5/1 7/1 8/1 7/1 q 5/1 h 7/1 |
h. 7/3 q 5/3 | q. 5/2 e 7/2 e. 8/2 s 7/2 q 5/2 |`,
  Rests: `# r is a rest; rests break beams
w r | h r q r e r r | s r r e 5/3 q 5/3 r | e 3/4 r 3/4 r t r r s r q r |`,
  Tuplets: `# N{ ... } plays N notes in the time of the next power of two below
3{ e 5/1 8/1 5/1 } 3{ e 7/2 5/2 8/2 } q 5/3 q 7/3 |
3{ q 5/2 7/2 8/2 } 6{ s 5/1 7/1 8/1 7/1 5/1 7/1 } q 5/1 |
5{ s 3/3 5/3 7/3 5/3 3/3 } q 5/3 h 7/3 |`,
  "Slurs and slides": `# h, p or ^ slurs to the next note on that string; s slides
e 5/3h 7/3 7/3p 5/3 5/3^ 7/3^ 9/3 r | e 5/2s 7/2 9/2s 5/2 q 7/3s 12/3 |
s 12/1p 10/1p 8/1 10/1h 12/1 r e 8/2h 10/2 q 10/2s 3/2 |`,
  "Bends and vibrato": `# b bends a full step, b.5 a half, b1.5 one and a half; ~ is vibrato
q 7/3b 8/2b.5 h 10/2b1.5 | h 12/1~ q 10/2~ e 12/2b~ r |
w 5/1~ |`,
  "Dead, ghost, harmonic, tie": `# x is a dead note, (5) a ghost note, <12> a harmonic, -/3 ties from the last note on string 3
e x/6 x/6 0/6 x/6 s x/5+x/4 x/5+x/4 e 2/5+2/4 (2)/5 (2)/5 r |
q <12>/1+<12>/2+<12>/3 <7>/3 h <5>/4+<5>/5 |
h 7/3 q -/3 5/3 | q. 9/2 e -/2 h -/2 |`,
  Chords: `# + joins notes into a chord
q 0/6+2/5+2/4+1/3+0/2+0/1 e 3/6+2/5+0/4+0/3+0/2+3/1 3/6+2/5+0/4+0/3+0/2+3/1 h x/5+3/4+2/3+0/2+1/1 |
e 0/6+2/5+2/4 0/6+2/5+2/4 0/6+2/5+2/4 0/6+2/5+2/4 3/6+5/5+5/4 3/6+5/5+5/4 5/6+7/5+7/4 r |`,
  Riff: `q 0/6+2/5+2/4 e 0/6 2/5 s 5/3h 7/3 5/3p 3/3 e 5/2 r |
h. 7/3b q 5/2~ |
3{ e 5/1 8/1 5/1 } 3{ e 7/2 5/2 8/2 } e. 5/3s s 7/3 q 7/3s |
e 9/3 x/5 (5)/3 <12>/2+<12>/3 q -/2 q. 4/4~ e 2/4 |
s 0/6 0/6 3/6 0/6 e 5/5 3/5 q 0/6+2/5+2/4 r |
w 0/6+2/5+2/4+1/3+0/2+0/1 |`,
};

const Request = Schema.Struct({
  score: Schema.String,
  tuning: Schema.String,
  width: Schema.Number,
  size: Schema.Number,
  bpm: Schema.Number,
});

const decode = Schema.decodeUnknownSync(Schema.fromJsonString(Request));

const MARGIN = 24;

const render = ({ score, width, size, bpm, tuning }: typeof Request.Type): string => {
  const props: TabProps = {
    score,
    font: geist,
    width: width - 2 * MARGIN,
    size,
    at: [MARGIN, MARGIN],
    colors: { line: theme.border, ink: theme.text, muted: theme.muted, accent: theme.orange },
    ...(tuning.trim() !== "" && { tuning: tuning.trim().split(/\s+/) }),
    ...(bpm > 0 && { play: { start: 0.3, bpm } }),
  };
  const {
    size: [, height],
    end = 1,
  } = measureTab(props);

  return emitSvg(
    scene(
      { size: [width, height + 2 * MARGIN], duration: end + 0.7, title: "Tab", theme },
      (canvas) => group([shape({ geometry: canvas.rect, fill: theme.background }), tab(props)]),
    ),
  );
};

const page = `<!doctype html>
<meta charset="utf-8">
<title>Tab playground</title>
<style>
  :root { color-scheme: light dark; font: 14px/1.45 ui-sans-serif, system-ui; }
  body { margin: 0; display: grid; grid-template-columns: 380px 1fr; height: 100vh; }
  aside { padding: 16px; border-right: 1px solid #8884; overflow: auto; display: flex; flex-direction: column; gap: 12px; }
  main { overflow: auto; padding: 24px; }
  h1 { font-size: 15px; margin: 0; }
  .presets { display: flex; flex-wrap: wrap; gap: 6px; }
  button { font: inherit; font-size: 12px; padding: 3px 9px; border-radius: 999px; border: 1px solid #8886; background: none; color: inherit; cursor: pointer; }
  button[aria-pressed=true] { background: #e8751a; border-color: #e8751a; color: white; }
  textarea { font: 13px/1.5 ui-monospace, Menlo, monospace; min-height: 220px; resize: vertical; padding: 8px; border-radius: 6px; border: 1px solid #8886; background: none; color: inherit; }
  label { display: grid; grid-template-columns: 70px 1fr 40px; align-items: center; gap: 8px; font-size: 12px; }
  label input[type=text] { grid-column: 2 / 4; font: 12px ui-monospace, monospace; }
  #error { color: #e5453b; white-space: pre-wrap; font: 12px/1.4 ui-monospace, monospace; }
  #out svg { max-width: 100%; height: auto; border-radius: 8px; }
  pre { font: 11.5px/1.5 ui-monospace, monospace; opacity: .75; margin: 0; white-space: pre-wrap; }
</style>
<aside>
  <h1>Tab playground</h1>
  <div class="presets"></div>
  <textarea id="score" spellcheck="false"></textarea>
  <label>Width <input id="width" type="range" min="360" max="1400" step="10" value="960"><output></output></label>
  <label>Size <input id="size" type="range" min="9" max="20" value="12"><output></output></label>
  <label>BPM <input id="bpm" type="range" min="0" max="200" step="5" value="90"><output></output></label>
  <label>Tuning <input id="tuning" type="text" value="E B G D A E"></label>
  <div id="error"></div>
  <pre>w h q e s t   note value (. adds a dot)
5/3           fret 5, string 3 (1 = high e)
0/6+2/5       chord
r             rest
|             barline
3{ e … }      tuplet
x/5 (5)/3 <12>/2   dead, ghost, harmonic
-/3           tie from last note on string 3
h p ^         slur to next note on string
s             slide to next note on string
b b.5 b1.5    bend    ~ vibrato
# …           comment
BPM 0 turns the cursor off.</pre>
</aside>
<main><div id="out"></div></main>
<script type="module">
  const presets = ${JSON.stringify(PRESETS)};
  const $ = (id) => document.getElementById(id);
  const fields = ["width", "size", "bpm", "tuning"];
  const bar = document.querySelector(".presets");
  const choose = (name) => {
    $("score").value = presets[name];
    for (const b of bar.children) b.setAttribute("aria-pressed", String(b.textContent === name));
    update();
  };
  for (const name of Object.keys(presets)) {
    const b = document.createElement("button");
    b.textContent = name;
    b.onclick = () => choose(name);
    bar.append(b);
  }
  let timer, ticket = 0;
  const update = () => {
    for (const id of ["width", "size", "bpm"]) $(id).nextElementSibling.textContent = $(id).value;
    clearTimeout(timer);
    timer = setTimeout(async () => {
      const mine = ++ticket;
      const body = { score: $("score").value, tuning: $("tuning").value };
      for (const id of ["width", "size", "bpm"]) body[id] = Number($(id).value);
      const res = await fetch("/render", { method: "POST", body: JSON.stringify(body) });
      if (mine !== ticket) return;
      const text = await res.text();
      if (res.ok) { $("out").innerHTML = text; $("error").textContent = ""; }
      else $("error").textContent = text;
    }, 150);
  };
  $("score").addEventListener("input", update);
  for (const id of fields) $(id).addEventListener("input", update);
  choose(Object.keys(presets).at(-1));
</script>`;

const port = Number(Bun.env["PORT"] ?? 4400);

Bun.serve({
  port,
  development: true,
  async fetch(request) {
    const url = new URL(request.url);

    if (url.pathname === "/render" && request.method === "POST") {
      try {
        const svg = render(decode(await request.text()));

        return new Response(svg, { headers: { "content-type": "image/svg+xml" } });
      } catch (error) {
        return new Response(error instanceof Error ? error.message : String(error), {
          status: 400,
        });
      }
    }

    return new Response(page, { headers: { "content-type": "text/html; charset=utf-8" } });
  },
});
