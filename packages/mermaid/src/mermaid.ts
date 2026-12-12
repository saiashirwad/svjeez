import { flowchart, sequence, stateMachine } from "@svjeez/diagrams";
import type {
  Architecture,
  BlockDiagram,
  C4,
  ClassDiagram,
  Diagram,
  EdgeDiagramOptions,
  ErDiagram,
  Gantt,
  GitGraph,
  Journey,
  Kanban,
  Mindmap,
  Packet,
  Radar,
  Treemap,
  Pie,
  QuadrantChart,
  Timeline,
  XyChart,
  Sankey,
  RequirementDiagram,
  Flowchart,
  FlowchartOptions,
  NodeRole,
  NodeShape,
  Sequence,
  SequenceMessage,
  StateMachine,
  StateSpec,
  StateTransition,
} from "@svjeez/diagrams";
import type { Span } from "svjeez";
import { SceneError } from "svjeez/render";
import { drawArchitecture } from "./architecture.ts";
import { drawBlock } from "./block.ts";
import { drawC4 } from "./c4.ts";
import { drawClass } from "./class.ts";
import { drawEr } from "./er.ts";
import { drawGantt } from "./gantt.ts";
import { drawGit } from "./git.ts";
import { drawJourney } from "./journey.ts";
import { drawKanban } from "./kanban.ts";
import { drawMindmap } from "./mindmap.ts";
import { drawPacket } from "./packet.ts";
import { parseMermaid } from "./parse.ts";
import { drawPie } from "./pie.ts";
import { drawQuadrant } from "./quadrant.ts";
import { drawTimeline } from "./timeline.ts";
import { drawXyChart } from "./xychart.ts";
import { drawSankey } from "./sankey.ts";
import { drawRequirement } from "./requirement.ts";
import { drawRadar } from "./radar.ts";
import { drawTreemap } from "./treemap.ts";
import type {
  ArchitectureDoc,
  BlockDoc,
  C4Doc,
  ClassDoc,
  ErDoc,
  FlowchartDoc,
  GanttDoc,
  GitDoc,
  JourneyDoc,
  KanbanDoc,
  MindmapDoc,
  PacketDoc,
  PieDoc,
  QuadrantDoc,
  TimelineDoc,
  XyChartDoc,
  SankeyDoc,
  RequirementDoc,
  RadarDoc,
  TreemapDoc,
  FlowForm,
  MermaidDirection,
  MermaidDoc,
  ParseOptions,
  SequenceDoc,
  SequenceItem,
  StateDoc,
  StateNode,
  StateRegion,
} from "./types.ts";

export interface MermaidOptions extends EdgeDiagramOptions, ParseOptions {
  readonly direction?: MermaidDirection;
  /** Flowcharts also accept a map of node IDs to entrance times. */
  readonly reveal?: FlowchartOptions["reveal"];
  readonly focus?: FlowchartOptions["focus"];
}

export type MermaidDiagram =
  | (Flowchart<string, string> & { readonly kind: "flowchart"; readonly doc: FlowchartDoc })
  | (Sequence<string> & { readonly kind: "sequence"; readonly doc: SequenceDoc })
  | (StateMachine<string> & { readonly kind: "state"; readonly doc: StateDoc })
  | (ClassDiagram<string, string> & { readonly kind: "class"; readonly doc: ClassDoc })
  | (ErDiagram<string> & { readonly kind: "er"; readonly doc: ErDoc })
  | (Gantt & { readonly kind: "gantt"; readonly doc: GanttDoc })
  | (Journey & { readonly kind: "journey"; readonly doc: JourneyDoc })
  | (Pie<string> & { readonly kind: "pie"; readonly doc: PieDoc })
  | (Mindmap<string> & { readonly kind: "mindmap"; readonly doc: MindmapDoc })
  | (GitGraph & { readonly kind: "git"; readonly doc: GitDoc })
  | (Timeline & { readonly kind: "timeline"; readonly doc: TimelineDoc })
  | (QuadrantChart & { readonly kind: "quadrant"; readonly doc: QuadrantDoc })
  | (XyChart & { readonly kind: "xychart"; readonly doc: XyChartDoc })
  | (Sankey & { readonly kind: "sankey"; readonly doc: SankeyDoc })
  | (BlockDiagram & { readonly kind: "block"; readonly doc: BlockDoc })
  | (Architecture & { readonly kind: "architecture"; readonly doc: ArchitectureDoc })
  | (RequirementDiagram<string> & { readonly kind: "requirement"; readonly doc: RequirementDoc })
  | (C4<string> & { readonly kind: "c4"; readonly doc: C4Doc })
  | (Kanban<string> & { readonly kind: "kanban"; readonly doc: KanbanDoc })
  | (Packet<string> & { readonly kind: "packet"; readonly doc: PacketDoc })
  | (Radar<string> & { readonly kind: "radar"; readonly doc: RadarDoc })
  | (Treemap<string> & { readonly kind: "treemap"; readonly doc: TreemapDoc });

const FORM_NODES: Record<FlowForm, { readonly role: NodeRole; readonly shape?: NodeShape }> = {
  rect: { role: "task" },
  round: { role: "task" },
  stadium: { role: "input" },
  diamond: { role: "decision" },
  circle: { role: "output" },
  doubleCircle: { role: "output", shape: "double" },
  subroutine: { role: "tool" },
  cylinder: { role: "store" },
  hexagon: { role: "tool", shape: "hexagon" },
  parallelogram: { role: "input" },
  parallelogramBack: { role: "input", shape: "slantBack" },
  trapezoid: { role: "task", shape: "trapezoid" },
  trapezoidBack: { role: "task", shape: "trapezoidBack" },
  asymmetric: { role: "input", shape: "flag" },
};

const HEADS = { none: "none", arrow: "filled", circle: "circle", cross: "cross" } as const;

const NAMES = {
  sequence: "sequence diagram",
  gantt: "gantt chart",
  journey: "user journey",
  kanban: "kanban board",
  pie: "pie chart",
  mindmap: "mindmap",
  git: "git graph",
  timeline: "timeline",
  quadrant: "quadrant chart",
  xychart: "xy chart",
  sankey: "sankey diagram",
  block: "block diagram",
  architecture: "cloud architecture diagram",
  packet: "packet diagram",
  radar: "radar chart",
  treemap: "treemap",
} as const;

const stateRegion = (r: StateRegion) => ({
  initial: r.initial,
  states: Object.fromEntries(r.states.map((s) => [s.id, stateSpec(s)])),
});

const sequenceMessages = (items: ReadonlyArray<SequenceItem>): Array<SequenceMessage<string>> =>
  items.map((m): SequenceMessage<string> => {
    switch (m.kind) {
      case "note":
        return {
          note: m.to === undefined ? m.actor : [m.actor, m.to],
          text: m.text,
          ...(m.side !== "over" && { side: m.side }),
        };
      case "activate":
        return { activate: m.actor };
      case "deactivate":
        return { deactivate: m.actor };
      case "autonumber":
        return { autonumber: m.start };
      case "block":
        return {
          block: m.block,
          label: m.label,
          color: m.color,
          opacity: m.opacity,
          messages: sequenceMessages(m.items),
          sections: m.sections.map((x) => ({
            label: x.label,
            messages: sequenceMessages(x.items),
          })),
        };
      case "message":
        return [
          m.from,
          m.to,
          m.text,
          { reply: m.reply, head: m.head, activate: m.activate, deactivate: m.deactivate },
        ];
    }
    throw new SceneError("Unknown sequence item.");
  });

const stateSpec = (n: StateNode): StateSpec => {
  if (n.shape) {
    return { kind: n.shape === "choice" ? "choice" : "bar" };
  }

  if (n.inner) {
    const { direction, parallel, ...first } = n.inner;

    return {
      label: n.label,
      final: n.final,
      ...stateRegion(first),
      ...(direction && { direction }),
      ...(parallel && { parallel: parallel.map(stateRegion) }),
    };
  }

  if (n.detail) {
    return { label: n.label, final: n.final, detail: n.detail };
  }

  return n.final ? { label: n.label, final: true } : n.label;
};

const drawn = <D extends Diagram<string>, K extends string, T extends MermaidDoc>(
  diagram: D,
  kind: K,
  doc: T,
) => ({ ...diagram, kind, doc });

export function mermaid(text: string, options: MermaidOptions): MermaidDiagram {
  const { file, line, direction: asked, focus, reveal, ...common } = options;
  const doc = parseMermaid(text, { file, line });

  if (doc.kind === "flowchart") {
    const direction = asked ?? (doc.direction === "TD" ? "TB" : doc.direction);

    return drawn(
      flowchart(
        {
          nodes: Object.fromEntries(
            doc.nodes.map((n) => [n.id, { label: n.label, ...FORM_NODES[n.form], style: n.style }]),
          ),
          groups: Object.fromEntries(
            doc.subgraphs.map((g) => [g.id, { label: g.title, nodes: g.nodes }]),
          ),
          edges: doc.edges.map(
            (e) =>
              [
                e.from,
                e.to,
                e.label,
                {
                  line: e.line,
                  head: HEADS[e.head],
                  tail: HEADS[e.tail],
                  color: e.style?.stroke,
                  width: e.style?.width,
                },
              ] as const,
          ),
        },
        { ...common, reveal, focus, direction },
      ),
      "flowchart",
      doc,
    );
  }

  if (focus !== undefined) {
    throw new SceneError("Timed focus paths require a Mermaid flowchart.");
  }
  const isBeat = (value: NonNullable<MermaidOptions["reveal"]>): value is Span =>
    typeof value.start === "number" && typeof value.duration === "number";
  if (reveal !== undefined && !isBeat(reveal)) {
    throw new SceneError("A reveal map requires a Mermaid flowchart.");
  }
  const diagramOptions = { ...common, reveal };

  if (doc.kind === "class") {
    return drawn(drawClass(doc, { ...diagramOptions, direction: asked }), "class", doc);
  }

  if (doc.kind === "er") {
    return drawn(drawEr(doc, { ...diagramOptions, direction: asked }), "er", doc);
  }

  if (doc.kind === "requirement") {
    return drawn(drawRequirement(doc, { ...diagramOptions, direction: asked }), "requirement", doc);
  }

  if (doc.kind === "c4") {
    return drawn(drawC4(doc, { ...diagramOptions, direction: asked }), "c4", doc);
  }

  if (doc.kind !== "state" && asked) {
    throw new SceneError(
      `A ${NAMES[doc.kind]} has no direction.`,
      "Drop { direction } from mermaid().",
      { source: doc.source },
    );
  }

  if (doc.kind === "gantt") {
    return drawn(drawGantt(doc, diagramOptions), "gantt", doc);
  }

  if (doc.kind === "journey") {
    return drawn(drawJourney(doc, diagramOptions), "journey", doc);
  }

  if (doc.kind === "kanban") {
    return drawn(drawKanban(doc, diagramOptions), "kanban", doc);
  }

  if (doc.kind === "pie") {
    return drawn(drawPie(doc, diagramOptions), "pie", doc);
  }

  if (doc.kind === "mindmap") {
    return drawn(drawMindmap(doc, diagramOptions), "mindmap", doc);
  }

  if (doc.kind === "git") {
    return drawn(drawGit(doc, diagramOptions), "git", doc);
  }

  if (doc.kind === "timeline") {
    return drawn(drawTimeline(doc, diagramOptions), "timeline", doc);
  }

  if (doc.kind === "quadrant") {
    return drawn(drawQuadrant(doc, diagramOptions), "quadrant", doc);
  }

  if (doc.kind === "xychart") {
    return drawn(drawXyChart(doc, diagramOptions), "xychart", doc);
  }

  if (doc.kind === "sankey") {
    return drawn(drawSankey(doc, diagramOptions), "sankey", doc);
  }

  if (doc.kind === "block") {
    return drawn(drawBlock(doc, diagramOptions), "block", doc);
  }

  if (doc.kind === "architecture") {
    return drawn(drawArchitecture(doc, diagramOptions), "architecture", doc);
  }

  if (doc.kind === "packet") {
    return drawn(drawPacket(doc, diagramOptions), "packet", doc);
  }

  if (doc.kind === "radar") {
    return drawn(drawRadar(doc, diagramOptions), "radar", doc);
  }

  if (doc.kind === "treemap") {
    return drawn(drawTreemap(doc, diagramOptions), "treemap", doc);
  }

  if (doc.kind === "sequence") {
    return drawn(
      sequence(
        {
          actors: Object.fromEntries(
            doc.participants.map((p) => [
              p.id,
              { label: p.label, role: p.role === "actor" ? "input" : "task" } as const,
            ]),
          ),
          messages: sequenceMessages(doc.items),
          title: doc.title,
          boxes: doc.boxes,
        },
        diagramOptions,
      ),
      "sequence",
      doc,
    );
  }

  if (diagramOptions.reveal) {
    throw new SceneError(
      "A state diagram has no reveal.",
      "Drop { reveal } from mermaid(), and walk the machine with its walk() instead.",
      { source: doc.source },
    );
  }
  const { reveal: _, ...stateOptions } = diagramOptions;

  return drawn(
    stateMachine<Record<string, StateSpec>, ReadonlyArray<StateTransition<string>>>(
      {
        states: Object.fromEntries(doc.states.map((s) => [s.id, stateSpec(s)])),
        initial: doc.initial,
        transitions: doc.transitions.map((t) =>
          t.label === undefined ? ([t.from, t.to] as const) : ([t.from, t.to, t.label] as const),
        ),
        notes: doc.notes,
      },
      { ...stateOptions, direction: asked ?? doc.direction },
    ),
    "state",
    doc,
  );
}
