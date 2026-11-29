import { ease, enter, exit, group, line, rect, scene, shape, span, text, track } from "svjeez";
import type { Vec } from "svjeez";
import { edit } from "./editing";
import { geist, mono, reverse, theme } from "./ink";
import { commit, pipeline, route, signOff, stations } from "./pipeline";
import { embedded, publish } from "./publish";
import { direct, stages } from "./release";

const width = 1280;
const height = 720;
const desk: Vec = [120, 414];
const page: Vec = [120, 260];

const insert = span(6.9, 0.5);
const reroute = insert.next(0.8, 0.32);
const approach = reroute.next(1.8, 0.9);
const inspect = approach.next(0.8, 0.8);
const signed = inspect.next(0.3, 1.05);
const confirm = signed.next(0.4, 0.28);
const wide = confirm.next(0.72, 1.1);
const deploy = wide.next(1.65, 0.2);
const build = deploy.next(0.32, 1.15);
const place = build.next(0.55, 2.65);
const proof = place.next(1.12, 1.65);
const restore = proof.next(0.9, 1.4);
const duration = Math.ceil(restore.end + 1.4);

const journey = route(stages);
const progress = track(0)
  .to(journey.position.preview, span(2.1, 1.5), { curve: ease.inOut })
  .to(journey.position.approval, approach, { curve: ease.inOut })
  .to(1, deploy, { curve: ease.inOut });

// Frame the approval station when the revision stops there.
const [gateX, gateY] = stations.approval;
const zoom = 2.65;
const closeUp: Vec = [700 - zoom * gateX, 402 - zoom * gateY];
const move = { curve: ease.inOut };
const camera = {
  origin: "own",
  offset: track<Vec>(desk).to(closeUp, inspect, move).to(page, wide, move),
  scale: track(1).to(zoom, inspect, move).to(1, wide, move),
} as const;

const label = { font: mono, size: 22, fill: theme.muted, anchor: "baseline-left" } as const;

// A still of the edit and its consequence, both settled and legible without playing the film.
const still = approach.end + 0.24;

export default scene(
  {
    size: [width, height],
    duration,
    theme,
    loop: false,
    still,
    markers: {
      brief: 1.3,
      source: 5.1,
      edit: insert.end,
      gate: reroute.end + 0.4,
      poster: still,
      waiting: inspect.end + 0.5,
      approved: confirm.end + 0.5,
      deployed: deploy.end + 0.5,
      build: build.end + 1,
      readme: place.end + 0.8,
      proof: proof.end + 0.5,
    },
    title: "The approval gate",
    desc: `An agent adds approval to a TypeScript release diagram. Commit ${commit} passes preview, waits at the gate, and moves to production when Mara approves. The same diagram is compiled with svjeez and embedded in a README in light and dark.`,
  },
  (canvas) =>
    group([
      shape({ geometry: canvas.rect, fill: theme.paper }),
      group({ motion: exit(span(3.75, 0.24)) }, [
        text({ ...label, at: [84, 118] }, "$ claude"),
        shape({
          geometry: line([0, -10], [11, 0], [0, 10]),
          offset: [84, 182],
          stroke: { paint: theme.signal, width: 4, join: "round", cap: "round" },
        }),
        text(
          {
            font: geist,
            weight: 600,
            size: 49,
            letterSpacing: -1.9,
            at: [120, 199],
            anchor: "baseline-left",
            fill: theme.type,
          },
          "Add approval before production.",
        ),
      ]),
      group({ motion: [enter(span(4.05, 0.32)), exit(span(inspect.start - 0.33, 0.28))] }, [
        text({ ...label, at: [84, 96] }, "release.ts"),
        group({ offset: [84, 122] }, edit(insert)),
      ]),
      group({ clip: canvas.rect }, [
        group(camera, [
          pipeline(stages, {
            progress,
            rail: track(route(direct).rail).to(journey.rail, reroute, move),
            gateOpacity: track(0).to(1, span(reroute.end - 0.16, 0.28)),
            gateMark: signOff(confirm),
          }),
          text(
            {
              ...label,
              size: 17,
              at: [gateX, gateY + 88],
              anchor: "baseline",
              motion: [enter(signed), exit(span(wide.start - 0.24, 0.2))],
            },
            "@mara",
          ),
        ]),
      ]),
      publish(build, place),
      // The two prints are in register: only the paper and ink change at the wipe.
      group(
        {
          clip: track(rect(0, height))
            .to(canvas.rect, proof, move)
            .to(rect(0, height), restore, move),
          opacity: track(0).set(1, span(proof.start)).set(0, span(restore.end)),
        },
        [
          shape({ geometry: canvas.rect, fill: reverse.paper }),
          group({ offset: page }, pipeline(stages, { ink: reverse })),
          embedded(reverse),
        ],
      ),
    ]),
);
