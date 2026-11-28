import { architecture } from "@svjeez/diagrams";
import type { Architecture, ArchitectureIcon, DiagramOptions } from "@svjeez/diagrams";
import type { Span } from "svjeez";
import { clean, fail, sourceOf, unquote } from "./errors.ts";
import type { Line } from "./errors.ts";
import type { Place } from "./types.ts";

export type ArchitectureSideDoc = "L" | "R" | "T" | "B";

export interface ArchitectureGroupDoc {
  readonly id: string;
  readonly icon?: ArchitectureIcon;
  readonly title?: string;
  readonly in?: string;
}

export interface ArchitectureServiceDoc {
  readonly id: string;
  readonly icon?: ArchitectureIcon;
  readonly title: string;
  readonly in?: string;
}

export interface ArchitectureJunctionDoc {
  readonly id: string;
  readonly in?: string;
}

export interface ArchitectureEdgeDoc {
  readonly from: string;
  readonly fromSide: ArchitectureSideDoc;
  readonly to: string;
  readonly toSide: ArchitectureSideDoc;
  readonly label?: string;
  /** Where the arrow head goes. */
  readonly head: "none" | "to" | "from" | "both";
}

export interface ArchitectureDoc {
  readonly kind: "architecture";
  readonly source: Place;
  readonly groups: ReadonlyArray<ArchitectureGroupDoc>;
  readonly services: ReadonlyArray<ArchitectureServiceDoc>;
  readonly junctions: ReadonlyArray<ArchitectureJunctionDoc>;
  readonly edges: ReadonlyArray<ArchitectureEdgeDoc>;
}

const ICONS = new Map<string, ArchitectureIcon>([
  ["cloud", "cloud"],
  ["database", "database"],
  ["disk", "disk"],
  ["internet", "internet"],
  ["server", "server"],
]);

const SUPPORTED =
  "Supported: `group id(icon)[Title]`, `service id(icon)[Title] in group`, `junction id`, and edges `a:R -- L:b`, `a:R --> L:b`, `a:R <-- L:b`, `a:R <--> L:b` or `a:R -[text]- L:b` between the sides L, R, T and B. Icons are cloud, database, disk, internet and server.";

const UNSUPPORTED = /^(title|accTitle|accDescr|align)\b/;
const BLOCK = /^(group|service)\s+([\w-]+)(?:\(([^)]*)\))?(?:\[([^\]]*)\])?(?:\s+in\s+([\w-]+))?$/;
const JUNCTION = /^junction\s+([\w-]+)(?:\s+in\s+([\w-]+))?$/;

const EDGE =
  /^([\w-]+?)(\{group\})?:([LRTB])\s*(<)?(?:--|-\[([^\]]*)\]-)(>)?\s*([LRTB]):([\w-]+?)(\{group\})?$/;

export const parseArchitecture = (header: Line, body: ReadonlyArray<Line>): ArchitectureDoc => {
  if (header.text !== "architecture-beta") {
    return fail(
      header,
      `cannot read the architecture header. Write \`architecture-beta\`. ${SUPPORTED}`,
    );
  }
  const groups: Array<ArchitectureGroupDoc> = [];
  const services: Array<ArchitectureServiceDoc> = [];
  const junctions: Array<ArchitectureJunctionDoc> = [];
  const edges: Array<ArchitectureEdgeDoc> = [];
  const kinds = new Map<string, "group" | "node">();

  const declare = (l: Line, kind: "group" | "node", id: string, parent: string | undefined) => {
    if (kinds.has(id)) {
      return fail(
        l,
        `the id ${id} is already used. Give each group, service and junction its own.`,
      );
    }

    if (parent !== undefined && kinds.get(parent) !== "group") {
      return fail(
        l,
        kinds.has(parent)
          ? `${parent} is a service, not a group, so nothing can sit in it.`
          : `the group ${parent} does not exist yet. Declare it before the lines that use it.`,
      );
    }
    kinds.set(id, kind);
  };

  for (const l of body) {
    if (UNSUPPORTED.test(l.text)) {
      return fail(
        l,
        `${l.text.split(/\s/)[0]} is not supported: svjeez positions and themes diagrams itself. ${SUPPORTED}`,
      );
    }

    const block = BLOCK.exec(l.text);

    if (block) {
      const [, word, id, name, raw, parent] = block;
      if (id === undefined) {
        throw new Error("A matched Mermaid statement is missing a required capture.");
      }
      const icon = name === undefined ? undefined : ICONS.get(name.trim());

      if (name !== undefined && icon === undefined) {
        return fail(
          l,
          `the icon ${JSON.stringify(name)} is not available. Use cloud, database, disk, internet or server, or leave the icon out.`,
        );
      }
      const title = raw === undefined ? undefined : clean(unquote(raw));
      declare(l, word === "group" ? "group" : "node", id, parent);

      if (word === "group") {
        groups.push({
          id,
          ...(icon && { icon }),
          ...(title && { title }),
          ...(parent && { in: parent }),
        });
      } else {
        services.push({
          id,
          ...(icon && { icon }),
          title: title || id,
          ...(parent && { in: parent }),
        });
      }
      continue;
    }

    const junction = JUNCTION.exec(l.text);

    if (junction) {
      // oxlint-disable-next-line typescript/no-non-null-assertion -- Successful grammar matches and preceding reference/stack checks establish these required entries.
      declare(l, "node", junction[1]!, junction[2]);
      // oxlint-disable-next-line typescript/no-non-null-assertion -- Successful grammar matches and preceding reference/stack checks establish these required entries.
      junctions.push({ id: junction[1]!, ...(junction[2] && { in: junction[2] }) });
      continue;
    }

    const edge = EDGE.exec(l.text);

    if (!edge) {
      return fail(l, `cannot read this line. ${SUPPORTED}`);
    }
    const [, from, fromGroup, fromSide, back, raw, forward, toSide, to, toGroup] = edge;
    if (from === undefined || to === undefined) {
      throw new Error("A matched Mermaid statement is missing a required capture.");
    }

    if (fromGroup || toGroup) {
      return fail(
        l,
        "edges that start or end on a group border ({group}) are not supported: join the services inside the groups.",
      );
    }

    for (const id of [from, to]) {
      if (kinds.get(id) !== "node") {
        return fail(
          l,
          kinds.has(id)
            ? `${id} is a group. Join the services inside it instead.`
            : `${id} is not declared. Declare the service or junction before the edge that joins it.`,
        );
      }
    }

    if (from === to) {
      return fail(l, `${from} is joined to itself. Edges join two different blocks.`);
    }
    const label = raw === undefined ? undefined : clean(unquote(raw));

    if (fromSide !== "L" && fromSide !== "R" && fromSide !== "T" && fromSide !== "B") {
      return fail(l, "an edge side must be L, R, T or B.");
    }
    if (toSide !== "L" && toSide !== "R" && toSide !== "T" && toSide !== "B") {
      return fail(l, "an edge side must be L, R, T or B.");
    }
    edges.push({
      from,
      fromSide,
      to,
      toSide,
      ...(label && { label }),
      head: back && forward ? "both" : back ? "from" : forward ? "to" : "none",
    });
  }

  if (services.length === 0) {
    return fail(
      header,
      "the architecture has no services. Add a line such as `service api(server)[API]`.",
    );
  }

  return { kind: "architecture", source: sourceOf(header), groups, services, junctions, edges };
};

export const drawArchitecture = (
  doc: ArchitectureDoc,
  options: DiagramOptions & { readonly reveal?: Span },
): Architecture =>
  architecture(
    {
      groups: Object.fromEntries(
        doc.groups.map((g) => [g.id, { label: g.title, icon: g.icon, in: g.in }]),
      ),
      services: Object.fromEntries(
        doc.services.map((s) => [s.id, { label: s.title, icon: s.icon, in: s.in }]),
      ),
      junctions: Object.fromEntries(doc.junctions.map((j) => [j.id, { in: j.in }])),
      edges: doc.edges.map(
        (e) => [e.from, e.fromSide, e.to, e.toSide, { label: e.label, head: e.head }] as const,
      ),
    },
    options,
  );
