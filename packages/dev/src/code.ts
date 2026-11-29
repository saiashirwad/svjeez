import { highlightTree, tagHighlighter, tags } from "@lezer/highlight";
import { syntax } from "@svjeez/live";
import type { Signals } from "@svjeez/live";
import type { LaneReport } from "svjeez/render";

const tones = tagHighlighter([
  { tag: tags.keyword, class: "k" },
  { tag: tags.string, class: "s" },
  { tag: tags.number, class: "n" },
  { tag: tags.comment, class: "c" },
  { tag: [tags.function(tags.variableName), tags.function(tags.propertyName)], class: "f" },
  { tag: [tags.typeName, tags.className], class: "t" },
]);

export interface Token {
  readonly from: number;
  readonly to: number;
  readonly tone: string;
}

/** An unanchored `at` names the top-left of the circle's box; `offset` names its center. */
export interface CircleCenter {
  readonly key: string;
  readonly corner: boolean;
}

/** Keep the map binding and enclosing component names that only the source, not the rendered node, carries. */
export const laneNames = (file: string, text: string, tree = syntax(text)) => {
  const starts = [0, ...Array.from(text.matchAll(/\n/g), (match) => match.index + 1)];
  return ({ source, name }: LaneReport) => {
    if (source?.file !== file) {
      return name;
    }
    const start = starts[source.line - 1];
    if (start === undefined || source.column === undefined) {
      return name;
    }
    for (let at = tree.resolveInner(start + source.column - 1, 1); at.parent; at = at.parent) {
      if (at.name === "ArrowFunction" && at.parent.name === "ArgList") {
        const member = at.parent.parent?.firstChild;
        const method = member?.getChild("PropertyName");
        if (method && text.slice(method.from, method.to) === "map") {
          const params = at.getChild("ParamList");
          const binding =
            params?.getChild("VariableDefinition") ??
            params
              ?.getChild("ObjectPattern")
              ?.getChild("PatternProperty")
              ?.getChild("VariableDefinition");
          if (binding && binding.to - binding.from > 1) {
            return text.slice(binding.from, binding.to);
          }
        }
      }
      if (at.name === "VariableDeclaration" || at.name === "FunctionDeclaration") {
        const binding = at.getChild("VariableDefinition");
        const owner = binding && text.slice(binding.from, binding.to);
        if (owner && /^[A-Z][a-z]/.test(owner)) {
          return name && name !== owner + "()" ? `${owner} › ${name}` : owner;
        }
      }
    }
    return name;
  };
};

/** The source marks the page can draw without interpreting the scene's code. */
export const codeOf = (file: string, text: string, signals: Signals) => {
  const tree = syntax(text);
  const tokens: Array<Token> = [];
  highlightTree(tree, tones, (from, to, tone) => tokens.push({ from, to, tone }));

  const reads = new Map<string, string>();
  for (const signal of Object.values(signals)) {
    for (const use of signal.uses ?? []) {
      if (use.file === file) {
        reads.set(`${use.from}:${use.to}`, signal.key);
      }
    }
  }

  // Both references must be in the same props object. Spreads and computed keys can override them.
  const centers = new Map<string, CircleCenter>();
  tree.iterate({
    enter: ({ node }) => {
      if (node.name !== "ObjectExpression" || node.parent?.name !== "ArgList") {
        return;
      }
      const props = new Map<string, NonNullable<typeof node.lastChild>>();
      for (const property of node.getChildren("Property")) {
        const key = property.firstChild;
        const value = property.lastChild;
        if (!key || !value) {
          continue;
        }
        if (key.name === "PropertyDefinition" || key.name === "String") {
          props.set(text.slice(key.from, key.to).replace(/^(['"])(.*)\1$/, "$2"), value);
        } else {
          props.clear();
        }
      }
      const geometry = props.get("geometry");
      const callee = geometry?.firstChild;
      if (
        geometry?.name !== "CallExpression" ||
        !callee ||
        text.slice(callee.from, callee.to) !== "circle"
      ) {
        return;
      }
      const args = geometry.getChild("ArgList");
      const arg = args?.getChild("VariableName") ?? args?.getChild("MemberExpression");
      const point = props.get("offset") ?? props.get("at");
      if (!arg || !point) {
        return;
      }
      const anchor = props.get("anchor");
      const corner = !props.has("offset") && !anchor;
      if (
        !props.has("offset") &&
        anchor &&
        !/^(['"])center\1$/.test(text.slice(anchor.from, anchor.to))
      ) {
        return;
      }
      const radius = reads.get(`${arg.from}:${arg.to}`);
      const center = reads.get(`${point.from}:${point.to}`);
      if (radius && center && !centers.has(radius)) {
        centers.set(radius, { key: center, corner });
      }
    },
  });
  return { tokens, centers: Object.fromEntries(centers), laneName: laneNames(file, text, tree) };
};
