import type { DiagramOptions } from "@svjeez/diagrams";
import type { Span } from "svjeez";
import type { Where } from "svjeez/render";
import type { ArchitectureDoc } from "./architecture.ts";
import type { BlockDoc } from "./block.ts";
import type { C4Doc } from "./c4.ts";
import type { ClassDoc } from "./class.ts";
import type { ErDoc } from "./er.ts";
import type { GanttDoc } from "./gantt.ts";
import type { GitDoc } from "./git.ts";
import type { JourneyDoc } from "./journey.ts";
import type { KanbanDoc } from "./kanban.ts";
import type { MindmapDoc } from "./mindmap.ts";
import type { PacketDoc } from "./packet.ts";
import type { PieDoc } from "./pie.ts";
import type { QuadrantDoc } from "./quadrant.ts";
import type { XyChartDoc } from "./xychart.ts";
import type { TimelineDoc } from "./timeline.ts";
import type { SankeyDoc } from "./sankey.ts";
import type { RequirementDoc } from "./requirement.ts";
import type { RadarDoc } from "./radar.ts";
import type { TreemapDoc } from "./treemap.ts";

export type Place = NonNullable<Where["source"]>;

export interface MermaidDrawOptions extends DiagramOptions {
  readonly reveal?: Span;
}

export type MermaidDirection = "TB" | "LR" | "BT" | "RL";

export type FlowForm =
  | "rect"
  | "round"
  | "stadium"
  | "diamond"
  | "circle"
  | "doubleCircle"
  | "subroutine"
  | "cylinder"
  | "hexagon"
  | "parallelogram"
  | "parallelogramBack"
  | "trapezoid"
  | "trapezoidBack"
  | "asymmetric";

/** Per-node paint from `classDef`, `class`, `:::` and `style`. Colors are hex. */
export interface FlowStyle {
  readonly fill?: `#${string}`;
  readonly stroke?: `#${string}`;
  readonly color?: `#${string}`;
  readonly width?: number;
  readonly dash?: ReadonlyArray<number>;
}

export type FlowEnd = "none" | "arrow" | "circle" | "cross";

export interface MermaidFlowNode {
  readonly id: string;
  readonly label: string;
  readonly form: FlowForm;
  readonly style?: FlowStyle;
}

export interface MermaidFlowEdge {
  readonly from: string;
  readonly to: string;
  readonly label?: string;
  readonly line: "solid" | "dotted" | "thick" | "invisible";
  readonly head: FlowEnd;
  readonly tail: FlowEnd;
  /** From `linkStyle`. */
  readonly style?: Pick<FlowStyle, "stroke" | "width">;
}

export interface FlowSubgraph {
  readonly id: string;
  readonly title: string;
  readonly nodes: ReadonlyArray<string>;
}

export interface FlowchartDoc {
  readonly kind: "flowchart";
  readonly source: Place;
  readonly direction: "TD" | MermaidDirection;
  readonly nodes: ReadonlyArray<MermaidFlowNode>;
  readonly edges: ReadonlyArray<MermaidFlowEdge>;
  readonly subgraphs: ReadonlyArray<FlowSubgraph>;
}

export interface MermaidParticipant {
  readonly id: string;
  readonly label: string;
  readonly role: "participant" | "actor";
}

export interface MermaidSequenceMessage {
  readonly kind: "message";
  readonly from: string;
  readonly to: string;
  readonly text: string;
  readonly reply: boolean;
  readonly head: "filled" | "none" | "cross" | "async";
  /** `+` on the arrow: the receiver gets an activation bar. */
  readonly activate: boolean;
  /** `-` on the arrow: the sender's innermost activation bar ends. */
  readonly deactivate: boolean;
}

export interface SequenceNote {
  readonly kind: "note";
  readonly actor: string;
  /** Set when the note spans from `actor` to this actor. */
  readonly to?: string;
  readonly side: "over" | "left" | "right";
  readonly text: string;
}

export interface SequenceActivation {
  readonly kind: "activate" | "deactivate";
  readonly actor: string;
}

/** `autonumber [start]` gives a number to the messages after it; `autonumber off` stops. */
export interface SequenceAutonumber {
  readonly kind: "autonumber";
  readonly start: number | false;
}

export interface SequenceSection {
  /** The text after `else`, `and` or `option`. */
  readonly label: string;
  readonly items: ReadonlyArray<SequenceItem>;
}

export interface MermaidSequenceBlock {
  readonly kind: "block";
  readonly block: "loop" | "alt" | "opt" | "par" | "critical" | "break" | "rect";
  readonly label: string;
  /** For `rect`: `#rrggbb` and how opaque it is. */
  readonly color?: `#${string}`;
  readonly opacity?: number;
  readonly items: ReadonlyArray<SequenceItem>;
  /** The `else`, `and` or `option` sections after the first. */
  readonly sections: ReadonlyArray<SequenceSection>;
}

export type SequenceItem =
  | MermaidSequenceMessage
  | SequenceNote
  | SequenceActivation
  | SequenceAutonumber
  | MermaidSequenceBlock;

export interface SequenceBox {
  readonly label?: string;
  readonly color?: `#${string}`;
  readonly opacity?: number;
  readonly actors: ReadonlyArray<string>;
}

export interface SequenceDoc {
  readonly kind: "sequence";
  readonly source: Place;
  readonly title?: string;
  readonly participants: ReadonlyArray<MermaidParticipant>;
  readonly boxes: ReadonlyArray<SequenceBox>;
  readonly items: ReadonlyArray<SequenceItem>;
}

export type StateShape = "choice" | "fork" | "join";

export interface StateRegion {
  readonly initial: string;
  readonly states: ReadonlyArray<StateNode>;
}

export interface StateNode {
  readonly id: string;
  readonly label: string;
  readonly final: boolean;
  readonly shape?: StateShape;
  readonly detail?: ReadonlyArray<string>;
  /** The first region; `parallel` holds the regions after a `--`. */
  readonly inner?: StateRegion & {
    readonly direction?: "TB" | "LR";
    readonly parallel?: ReadonlyArray<StateRegion>;
  };
}

export interface StateNote {
  readonly of: string;
  readonly side: "left" | "right";
  readonly text: string;
}

export interface MermaidStateTransition {
  readonly from: string;
  readonly to: string;
  readonly label?: string;
}

export interface StateDoc {
  readonly kind: "state";
  readonly source: Place;
  readonly direction?: MermaidDirection;
  readonly initial: string;
  readonly states: ReadonlyArray<StateNode>;
  readonly transitions: ReadonlyArray<MermaidStateTransition>;
  readonly notes?: ReadonlyArray<StateNote>;
}

export type MermaidDoc =
  | FlowchartDoc
  | SequenceDoc
  | ClassDoc
  | StateDoc
  | ErDoc
  | GanttDoc
  | PieDoc
  | MindmapDoc
  | GitDoc
  | JourneyDoc
  | TimelineDoc
  | QuadrantDoc
  | XyChartDoc
  | SankeyDoc
  | BlockDoc
  | ArchitectureDoc
  | RequirementDoc
  | C4Doc
  | KanbanDoc
  | PacketDoc
  | RadarDoc
  | TreemapDoc;

export interface ParseOptions {
  readonly file?: string;
  readonly line?: number;
}

export type {
  ArchitectureDoc,
  BlockDoc,
  C4Doc,
  ClassDoc,
  ErDoc,
  GanttDoc,
  GitDoc,
  JourneyDoc,
  KanbanDoc,
  MindmapDoc,
  PacketDoc,
  PieDoc,
  QuadrantDoc,
  RadarDoc,
  RequirementDoc,
  SankeyDoc,
  TimelineDoc,
  TreemapDoc,
  XyChartDoc,
};
