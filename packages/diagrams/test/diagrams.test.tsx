import { describe, expect, test } from "bun:test";
import { Align, Group, Shape, circle, ease, font, scene, span, track } from "svjeez";
import type { Child, When } from "svjeez";

import { SceneError, check, svg } from "svjeez/tools";
import type { Model } from "svjeez/tools";
import { Edge, look } from "../src/kit.tsx";
import { blendNumber, valueAt } from "../../svjeez/src/model/sample";
import { flowchart, lanes, sequence, stateMachine, tree } from "../src/index.ts";
import type { DiagramColors } from "../src/index.ts";
import { fontFixture } from "../../../fixtures/fonts.ts";

const teamHelper = () =>
  tree(
    {
      nodes: {
        lead: "Lead",
        a: { label: "Search", parent: "lead" },
        b: { label: "Build", parent: "lead" },
      },
    },
    { ...options, reveal: span(0.5, 0.3) },
  );

const loginHelper = (reveal = span(0.2, 0.8)) =>
  sequence(
    {
      actors: { user: "Browser", api: "API" },
      messages: [
        ["user", "api", "POST /login"],
        { note: "api", text: "checks" },
        ["api", "user", "200", { reply: true }],
      ],
    },
    { ...options, reveal },
  );

const headsHelper = (head: "none" | "cross") =>
  svg.emit(
    draw(
      sequence({ actors: { a: "A", b: "B" }, messages: [["a", "b", "hi", { head }]] }, options)
        .node,
    ),
  );

const arrowPathsHelper = (markup: string) => {
  const group = markup.match(/<g transform="translate\(20 20\)"([^>]*)>/)?.[1] ?? "";
  const paths = markup.match(/<path d="M[^"]*"[^>]*stroke="[^"]*"[^>]*>/g) ?? [];

  return paths.filter(
    (path) => /fill="none"/.test(path) || (!/fill=/.test(path) && /fill="none"/.test(group)),
  );
};

const flowHelper = (reveal = span(0, 0.5)) =>
  sequence(
    {
      title: "Flow",
      actors: { a: "A", b: "B", c: "C" },
      boxes: [{ label: "Backend", actors: ["b", "c"] }],
      messages: [
        { autonumber: 1 },
        ["a", "b", "start", { activate: true }],
        {
          block: "loop",
          label: "every minute",
          messages: [
            ["b", "c", "poll"],
            {
              block: "alt",
              label: "ok",
              messages: [["c", "b", "data", { reply: true }]],
              sections: [{ label: "down", messages: [{ note: ["b", "c"], text: "retry" }] }],
            },
          ],
        },
        { note: "a", side: "left", text: "left" },
        {
          block: "rect",
          color: "#bfdfff",
          opacity: 0.4,
          messages: [["b", "a", "done", { deactivate: true }]],
        },
      ],
    },
    { ...options, reveal },
  );

const machineHelper = () =>
  stateMachine(
    {
      states: {
        idle: "Idle",
        busy: { label: "Busy", states: { plan: "Plan", act: "Act" }, initial: "plan" },
        done: { label: "Done", final: true },
      },
      initial: "idle",
      transitions: [
        ["idle", "busy", "go"],
        ["plan", "act"],
        ["act", "plan"],
        ["busy", "done"],
      ],
    },
    options,
  );

const richHelper = () =>
  stateMachine(
    {
      states: {
        start: { label: "Start", detail: ["entry: init", "exit: done"] },
        pick: { kind: "choice" },
        split: { kind: "bar" },
        work: {
          label: "Work",
          states: { a: "A", b: "B" },
          initial: "a",
          parallel: [{ states: { c: "C", d: "D" }, initial: "c" }],
        },
        end: { label: "End", final: true },
      },
      initial: "start",
      transitions: [
        ["start", "pick"],
        ["pick", "split", "yes"],
        ["pick", "end", "no"],
        ["split", "work"],
        ["a", "b"],
        ["c", "d"],
        ["work", "end"],
      ],
      notes: [
        { of: "start", text: "first\nsecond" },
        { of: "end", text: "left note", side: "left" },
      ],
    },
    { ...options, direction: "LR" },
  );

const runHelper = (reveal?: When) =>
  lanes(
    {
      lanes: { lead: "Lead", build: "Build" },
      spans: [{ lane: "lead", at: 0, duration: 2, label: "plan" }],
      events: [{ lane: "build", at: 1, label: "edit" }],
      links: [{ from: "lead", to: "build", at: 1.5 }],
    },
    { ...options, scale: 50, ...(reveal && { reveal }) },
  );

const headOpacityHelper = (head: "filled" | "async", dash: boolean, t: number): number => {
  const l = look("test", false, options);

  const points = [
    { x: 0, y: 10 },
    { x: 100, y: 10 },
  ];

  const model = scene({ size: [200, 40], duration: 2, title: "Edge" }, () => (
    <Edge
      key="e"
      look={l}
      points={points}
      head={head}
      {...(dash && { stroke: { dash: [4, 4] } })}
      draw={track(0).to(1, span(0, 1), { curve: ease.linear })}
    />
  ));

  const visit = (node: Model.SceneNode): Model.SceneNode | undefined =>
    node.key === "e/head"
      ? node
      : node.kind === "group"
        ? node.children.map(visit).find(Boolean)
        : undefined;

  return valueAt(visit(model.root)!.layers[0]!.opacity, t, blendNumber);
};

const mono = await font.load(fontFixture("JetBrainsMono"));

const colors: DiagramColors = {
  background: "#FFFFFF",
  text: "#1D1D1F",
  line: "#6E6E73",
  accent: "#0A6CFF",
};

const options = { font: mono, colors };

const draw = (child: Child, duration = 6) =>
  scene({ size: [1200, 800], duration, title: "Diagram", loop: false }, () => (
    <Group>
      <Shape geometry={circle(1)} at={[0, 0]} fill="#FFFFFF" />
      <Group offset={[20, 20]}>{child}</Group>
    </Group>
  ));

const errorsOf = (child: Child) =>
  check(draw(child))
    .problems.filter((f) => f.severity === "error")
    .map((f) => f.message);

const thrown = (run: () => void): SceneError => {
  try {
    run();
  } catch (error) {
    if (error instanceof SceneError) {
      return error;
    }
    throw error;
  }

  throw new Error("it did not throw");
};

const review = () =>
  flowchart(
    {
      nodes: {
        pr: { label: "PR opened", role: "input" },
        lint: { label: "Run linters", role: "tool" },
        ok: { label: "Clean?", role: "decision" },
        post: { label: "Post review", role: "output" },
      },
      groups: { agent: { label: "Review agent", nodes: ["lint", "ok"] } },
      edges: [
        ["pr", "lint"],
        ["lint", "ok"],
        ["ok", "post", "yes"],
        ["ok", "lint", "no"],
      ],
    },
    { ...options, reveal: span(0.5, 0.4) },
  );

describe("flowchart", () => {
  test("draws, compiles and checks with no errors", () => {
    const chart = review();

    expect(svg.emit(draw(chart.node))).toContain("<svg");
    expect(errorsOf(chart.node)).toEqual([]);
  });

  test("nodes enter one beat each in rank order, and edges draw on as their later end enters", () => {
    const chart = review();

    expect((["pr", "lint", "ok", "post"] as const).map((id) => chart.when(id)?.start)).toEqual([
      0.5, 0.9, 1.3, 1.7,
    ]);
    expect(chart.when("pr->lint")).toMatchObject({ start: 0.5, duration: 0.4 });
    expect(chart.when("agent")?.start).toBe(0.9);
    expect(chart.span).toMatchObject({ start: 0.5 });
  });

  test("a reveal record times the nodes it names and leaves the rest there from the start", () => {
    const chart = flowchart(
      { nodes: { a: "A", b: "B" }, edges: [["a", "b"]] },
      { ...options, reveal: { b: span(2, 0.3) } },
    );

    expect(chart.when("a")).toBeUndefined();
    expect(chart.when("b")).toMatchObject({ start: 2, duration: 0.3 });
    expect(chart.when("a->b")).toMatchObject({ start: 1.7, duration: 0.3 });
  });

  test("an edge can draw from a timeline of its own, but not also from a reveal", () => {
    const spec = { nodes: { a: "A", b: "B" }, edges: [["a", "b"]] } as const;
    const progress = track(0).to(1, span(1, 1));
    const chart = flowchart(spec, { ...options, draw: { "a->b": progress } });

    expect(svg.emit(draw(chart.node))).toContain("@keyframes");
    expect(chart.when("a->b")).toBeUndefined();

    expect(
      thrown(() => flowchart(spec, { ...options, reveal: span(0, 1), draw: { "a->b": progress } }))
        .message,
    ).toContain('draws "a->b" from a draw timeline, but its reveal already draws it');

    expect(thrown(() => flowchart(spec, { ...options, draw: { "b->a": progress } })).problem).toBe(
      'flowchart() draw names "b->a", which is not one of its edges.',
    );
  });

  test("size holds every node, and parts are refs a scene can place against", () => {
    const chart = review();
    const [w, h] = chart.size;

    expect(w).toBeGreaterThan(100);
    expect(h).toBeGreaterThan(100);

    const placed = draw(
      <Group>
        {chart.node}
        <Align to={chart.part("lint")} place="top">
          <Shape geometry={circle(3)} fill="#FF0000" />
        </Align>
      </Group>,
    );

    expect(svg.emit(placed)).toContain("<svg");
  });

  test("route runs edge to edge, and says so when no edges join the two", () => {
    const chart = review();
    const route = chart.route("pr", "post");

    expect(route.points.length).toBeGreaterThan(4);
    expect(route.length).toBeGreaterThan(0);
    expect(route.at(0)).toEqual(route.points[0]!);
    expect(route.at(1)).toEqual(route.points.at(-1)!);
    expect(thrown(() => chart.route("post", "pr")).message).toBe(
      'flowchart() has no way from "post" to "pr" along its edges. Route between nodes an edge path joins.',
    );
  });

  test("a decision's edges end on the diamond, not its box", () => {
    const chart = flowchart(
      {
        nodes: { q: { label: "Ok?", role: "decision" }, a: "A", b: "B" },
        edges: [
          ["q", "a"],
          ["q", "b"],
        ],
      },
      options,
    );

    const [start] = chart.edge("q", "a").points;
    const [w] = chart.size;

    expect(start![1]).toBeGreaterThan(0);
    expect(start![0]).toBeLessThan(w);
  });

  test("misuse is a SceneError that names the diagram and what to fix", () => {
    const nodes = { a: "A", b: "B" };

    // SAFETY: an edge to an unknown node on purpose, which the types forbid, to read the runtime error
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- Intentionally pass an invalid typed value to exercise the public runtime validation.
    expect(thrown(() => flowchart({ nodes, edges: [["a", "c" as "b"]] }, options)).message).toBe(
      'flowchart() edge 1 names "c", which is not one of its nodes. Its nodes are "a", "b".',
    );
    expect(thrown(() => flowchart({ nodes: {}, edges: [] }, options)).message).toBe(
      "flowchart() needs at least one node, got none.",
    );
    // SAFETY: no font on purpose, which the types forbid, to read the runtime error
    expect(
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- Intentionally pass an invalid typed value to exercise the public runtime validation.
      thrown(() => flowchart({ nodes, edges: [] }, { font: undefined as never })).message,
    ).toBe(
      "flowchart() needs a font to measure its labels with. Pass one in its options, as in flowchart(spec, { font: sans }).",
    );
    expect(thrown(() => flowchart({ nodes: { "a/b": "A" }, edges: [] }, options)).problem).toBe(
      'flowchart() has a node named "a/b".',
    );
    expect(
      thrown(() =>
        flowchart(
          {
            nodes,
            groups: { x: { label: "X", nodes: ["a"] }, y: { label: "Y", nodes: ["a"] } },
            edges: [],
          },
          options,
        ),
      ).problem,
    ).toBe('flowchart() puts node "a" in two groups, "x" and "y".');
    // SAFETY: an unknown part on purpose, which the types forbid, to read the runtime error
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- Intentionally pass an invalid typed value to exercise the public runtime validation.
    expect(thrown(() => review().part("nope" as "pr")).message).toStartWith(
      'flowchart() has no part "nope". Its parts are "pr", "lint", "ok", "post", "agent", "pr->lint"',
    );
    expect(
      thrown(() => flowchart({ nodes, edges: [] }, { ...options, reveal: span(0, 0) })).problem,
    ).toBe(
      "flowchart() reveal needs a span that starts at 0 or later and lasts longer than 0, got span(0, 0).",
    );
  });

  test("with() draws a child over the edges and under the nodes", () => {
    const chart = review();
    const route = chart.route("pr", "post");

    expect(
      errorsOf(
        chart.with(<Shape geometry={route.geometry} stroke={{ paint: "#FF8800", width: 2 }} />),
      ),
    ).toEqual([]);
  });
});

describe("flowchart shapes, styles and directions", () => {
  const forms = {
    a: { label: "A", role: "tool", shape: "hexagon" },
    b: { label: "B", role: "input", shape: "slantBack" },
    c: { label: "C", shape: "trapezoid" },
    d: { label: "D", shape: "trapezoidBack" },
    e: { label: "E", role: "input", shape: "flag" },
    f: { label: "F", role: "output", shape: "double" },
  } as const;

  const spec = {
    nodes: forms,
    edges: [
      ["a", "b"],
      ["b", "c"],
      ["c", "d"],
      ["d", "e"],
      ["e", "f"],
    ],
  } as const;

  test("every shape draws, checks and keeps its edges on its outline", () => {
    const chart = flowchart(spec, options);

    expect(svg.emit(draw(chart.node))).toContain("<svg");
    expect(errorsOf(chart.node)).toEqual([]);
    expect(chart.edge("a", "b").points[0]).toBeDefined();
  });

  test("BT and RL flip the flow, and a group's label sits on the far side for BT", () => {
    const base = { nodes: { a: "A", b: "B" }, edges: [["a", "b"]] } as const;

    const end = (direction: "TB" | "BT" | "LR" | "RL") => {
      const route = flowchart(base, { ...options, direction }).edge("a", "b");
      const [first, last] = [route.points[0]!, route.points.at(-1)!];

      return [last[0] - first[0], last[1] - first[1]];
    };

    expect(end("TB")[1]).toBeGreaterThan(0);
    expect(end("BT")[1]).toBeLessThan(0);
    expect(end("LR")[0]).toBeGreaterThan(0);
    expect(end("RL")[0]).toBeLessThan(0);

    const grouped = flowchart(
      { ...base, groups: { g: { label: "Group", nodes: ["a", "b"] } } },
      { ...options, direction: "BT" },
    );

    expect(errorsOf(grouped.node)).toEqual([]);
  });

  test("a node style replaces the role's paint", () => {
    const chart = flowchart(
      {
        nodes: {
          a: {
            label: "A",
            style: { fill: "#ff0000", stroke: "#00ff00", color: "#0000ff", width: 4 },
          },
        },
        edges: [],
      },
      options,
    );

    const out = svg.emit(draw(chart.node));

    expect(out.toLowerCase()).toContain("#ff0000");
    expect(out.toLowerCase()).toContain("#00ff00");
    expect(out.toLowerCase()).toContain("#0000ff");
  });

  test("edges take tails, circle and cross ends, colors and widths; invisible ones are not drawn", () => {
    const chart = flowchart(
      {
        nodes: { a: "A", b: "B", c: "C", d: "D" },
        edges: [
          ["a", "b", undefined, { tail: "filled", head: "filled" }],
          ["b", "c", undefined, { head: "circle", tail: "cross", color: "#ff00ff", width: 3 }],
          ["c", "d", "hidden", { line: "invisible" }],
        ],
      },
      options,
    );

    const out = svg.emit(draw(chart.node));

    expect(errorsOf(chart.node)).toEqual([]);
    expect(out.toLowerCase()).toContain("#ff00ff");
    expect(out).not.toContain("hidden");
    expect(chart.edge("c", "d").length).toBeGreaterThan(0);
    expect(chart.size[1]).toBeGreaterThan(150);
  });
});

describe("tree", () => {
  test("nodes enter breadth first and edges draw on with their child", () => {
    const t = teamHelper();

    expect(t.when("lead")).toMatchObject({ start: 0.5 });
    expect(t.when("a")?.start).toBeCloseTo(0.8);
    expect(t.when("lead->b")?.start).toBeCloseTo(0.8);
    expect(errorsOf(t.node)).toEqual([]);
  });

  test("route goes up to the common ancestor and down again", () => {
    const route = teamHelper().route("a", "b");
    const ys = route.points.map(([, y]) => y);

    expect(Math.min(...ys)).toBeLessThan(route.points[0]![1]);
    expect(route.points.at(-1)![1]).toBeCloseTo(route.points[0]![1], 5);
  });

  test("a tree needs one root", () => {
    expect(thrown(() => tree({ nodes: { a: "A", b: "B" } }, options)).message).toBe(
      'tree() needs exactly one node with no parent, got "a", "b". Give every other node a parent.',
    );
  });
});

describe("sequence", () => {
  test("each message has a beat and a route between the lifelines", () => {
    const s = loginHelper();
    const reply = s.message(2);

    expect(reply.span).toMatchObject({ start: 1.8, duration: 0.8 });
    expect(reply.route.points[0]![0]).toBeGreaterThan(reply.route.points.at(-1)![0]);
    expect(errorsOf(s.node)).toEqual([]);
  });

  test("a cross head is a stroked X at the tip, and no head draws nothing", () => {
    const cross = headsHelper("cross");

    // A path's fill is its own, or else the group it sits in gives it: either way it must be none.

    expect(arrowPathsHelper(headsHelper("none"))).toHaveLength(1);
    expect(arrowPathsHelper(cross)).toHaveLength(2);
    expect(cross).toMatch(/<path d="M[\d. -]+L[\d. -]+M[\d. -]+L[\d. -]+"[^>]* stroke="#6E6E73"/);
  });

  test("a reveal record times rows by id, and names only rows that exist", () => {
    const times = sequence(
      { actors: { a: "A" }, messages: [["a", "a", "self"], { note: "a", text: "hm" }] },
      { ...options, reveal: { "note-2": span(3, 1) } },
    );

    expect(times.message(0).span).toBeUndefined();
    expect(times.span).toMatchObject({ start: 3 });
    expect(
      thrown(() =>
        sequence(
          { actors: { a: "A" }, messages: [["a", "a", "self"]] },
          // @ts-expect-error a message has the id "message-1", not "1"
          { ...options, reveal: { "1": span(0, 1) } },
        ),
      ).problem,
    ).toContain('reveal names "1", which is not one of its nodes');
    expect(thrown(() => loginHelper().message(7)).message).toBe(
      "sequence() has no message 7. Count from 0: it has 3.",
    );
  });
});

describe("sequence blocks", () => {
  test("draws frames, dividers, bars, badges and a title without problems", () => {
    const markup = svg.emit(draw(flowHelper().node));

    expect(errorsOf(flowHelper().node)).toEqual([]);
    expect(markup).toContain(">loop<");
    expect(markup).toContain(">[every minute]<");
    expect(markup).toContain(">[down]<");
    expect(markup).toContain(">Flow<");
    expect(markup).toContain(">[Backend]<");
    expect(markup).toMatch(/>1<[\s\S]*>2<[\s\S]*>3</);
  });

  test("messages and notes count together, whatever blocks hold them", () => {
    const s = flowHelper();

    expect(s.message(0).span).toMatchObject({ start: 0 });
    expect(s.message(5).route.points).toHaveLength(2);
    expect(thrown(() => s.message(7)).message).toBe(
      "sequence() has no message 7. Count from 0: it has 6.",
    );
  });

  test("rejects unknown actors, a colorless rect, a two-actor note with a side and a stray deactivate", () => {
    expect(
      thrown(() =>
        sequence(
          // @ts-expect-error "z" is not an actor
          { actors: { a: "A" }, messages: [{ activate: "z" }] },
          options,
        ),
      ).message,
    ).toContain('names "z"');
    expect(
      thrown(() =>
        sequence({ actors: { a: "A" }, messages: [{ block: "rect", messages: [] }] }, options),
      ).problem,
    ).toContain("rect needs a color");
    expect(
      thrown(() =>
        sequence(
          { actors: { a: "A", b: "B" }, messages: [{ note: ["a", "b"], side: "left", text: "x" }] },
          options,
        ),
      ).problem,
    ).toContain("two actors and a side");
    expect(
      thrown(() => sequence({ actors: { a: "A" }, messages: [{ deactivate: "a" }] }, options))
        .message,
    ).toContain("no activation");
  });
});

describe("state machine", () => {
  test("draws composites with their inner states and checks clean", () => {
    expect(errorsOf(machineHelper().node)).toEqual([]);
  });

  test("a walk lights each state for its span, the token travelling between", () => {
    const walk = machineHelper().walk(["idle", "busy", "plan", "act", "done"], {
      at: span(0.5, 0.6),
    });

    expect(walk.spans.idle).toEqual([expect.objectContaining({ start: 0.5, duration: 0.6 })]);
    expect(walk.spans.busy[0]!.start).toBeGreaterThan(1.1);
    expect(walk.spans.done).toHaveLength(1);
    expect(walk.span.start).toBe(0.5);
    expect(errorsOf(machineHelper().with(walk.node))).toEqual([]);
  });

  test("a walk with one span per state lights each then", () => {
    const at = [span(0, 1), span(2, 1), span(4, 1)];
    const walk = machineHelper().walk(["idle", "busy", "plan"], { at });

    expect(walk.spans.busy[0]).toMatchObject({ start: 2 });
    expect(walk.spans.plan[0]).toMatchObject({ start: 4 });
  });

  test("a walk needs transitions between its states", () => {
    expect(thrown(() => machineHelper().walk(["idle", "done"], { at: span(0, 1) })).problem).toBe(
      'walk() has no way from "idle" to "done".',
    );
  });

  test("a transition between a composite and its inner state is refused", () => {
    expect(
      thrown(() =>
        stateMachine(
          {
            states: { busy: { label: "Busy", states: { plan: "Plan" }, initial: "plan" } },
            initial: "busy",
            transitions: [["busy", "plan"]],
          },
          options,
        ),
      ).problem,
    ).toBe(
      'stateMachine() can\'t draw a transition between "busy" and "plan", because one holds the other.',
    );
  });
});

describe("state machine extras", () => {
  test("draws choices, bars, regions and notes, and checks clean", () => {
    expect(errorsOf(richHelper().node)).toEqual([]);
  });

  test("lays regions side by side in TB and stacked in LR", () => {
    const tb = richHelper();

    const lr = stateMachine(
      {
        states: {
          work: {
            label: "Work",
            states: { a: "A" },
            initial: "a",
            parallel: [{ states: { c: "C" }, initial: "c" }],
          },
        },
        initial: "work",
        transitions: [],
      },
      { ...options, direction: "LR" },
    );

    expect(tb.size[0]).toBeGreaterThan(0);
    expect(lr.size[1]).toBeGreaterThan(lr.size[0] / 4);
    expect(errorsOf(lr.node)).toEqual([]);
  });

  test("a walk still crosses into a composite's start", () => {
    const m = richHelper();
    const walk = m.walk(["start", "pick", "split", "work", "a", "b"], { at: span(0, 0.5) });

    expect(walk.spans.a).toHaveLength(1);
    expect(errorsOf(m.with(walk.node))).toEqual([]);
  });

  test("refuses transitions across regions and notes on a choice", () => {
    const states = {
      work: {
        label: "Work",
        states: { a: "A" },
        initial: "a",
        parallel: [{ states: { c: "C" }, initial: "c" }],
      },
    } as const;

    expect(
      thrown(() => stateMachine({ states, initial: "work", transitions: [["a", "c"]] }, options))
        .problem,
    ).toContain("concurrent regions");

    expect(
      thrown(() =>
        stateMachine(
          {
            states: { s: "S", p: { kind: "choice" } },
            initial: "s",
            transitions: [["s", "p"]],
            notes: [{ of: "p", text: "no" }],
          },
          options,
        ),
      ).problem,
    ).toContain("a choice");
  });
});

describe("lanes", () => {
  test("x maps lane seconds onto the axis at the scale", () => {
    const r = runHelper();

    expect(r.x(2) - r.x(0)).toBeCloseTo(100);
    expect(r.span).toBeUndefined();
  });

  test("a reveal plays lane time from its start, stretched to its length", () => {
    expect(runHelper({ start: 1 }).span).toMatchObject({ start: 1, duration: 2 });
    expect(runHelper({ start: 1, duration: 4 }).when("build")).toMatchObject({ start: 3 });
    expect(errorsOf(runHelper({ start: 0.5 }).node)).toEqual([]);
  });

  test("a link joins two lanes", () => {
    expect(
      thrown(() =>
        lanes(
          { lanes: { a: "A" }, links: [{ from: "a", to: "a", at: 0 }] },
          { ...options, scale: 10 },
        ),
      ).message,
    ).toBe('lanes() link 1 runs from "a" to itself. Link two different lanes.');
  });
});

describe("Edge head", () => {
  test("the head stays hidden until the drawn line reaches its base", () => {
    expect(headOpacityHelper("async", false, 0.9)).toBe(0);
    expect(headOpacityHelper("async", false, 0.95)).toBe(1);
    expect(headOpacityHelper("filled", false, 0.98)).toBe(0);
    expect(headOpacityHelper("filled", false, 1)).toBe(1);
  });

  test("a dashed edge's head fades in with its line", () => {
    expect(headOpacityHelper("filled", true, 0.5)).toBeCloseTo(0.5, 2);
  });
});
