import { definePlugin, defineRule } from "@oxlint/plugins";
import type { ESTree } from "@oxlint/plugins";

type Callable = ESTree.Function | ESTree.ArrowFunctionExpression;
type NamedType = ESTree.TSInterfaceDeclaration | ESTree.TSTypeAliasDeclaration;
const optionName = /(?:Options|Props)$/;
const legacy = new Set([
  "over",
  "ease",
  "ramp",
  "workers",
  "playTime",
  "shareOfA",
  "colorScheme",
  "spacing",
]);

const unwrap = (node: ESTree.Node | null | undefined) => {
  while (
    node?.type === "TSSatisfiesExpression" ||
    node?.type === "TSAsExpression" ||
    node?.type === "TSTypeAssertion" ||
    node?.type === "TSNonNullExpression"
  ) {
    node = node.expression;
  }
  return node;
};

/** File-local exports only: imported types and package barrel reachability need a type checker. */
const surface = (program: ESTree.Program) => {
  const exported = new Map<string, Set<string>>();
  const addExport = (local: string, publicName: string) => {
    const names = exported.get(local) ?? new Set<string>();
    names.add(publicName);
    exported.set(local, names);
  };
  const declarations: Array<ESTree.Node> = [];
  const defaults = new Set<ESTree.Node>();
  for (const statement of program.body) {
    if (
      statement.type === "ExportNamedDeclaration" ||
      statement.type === "ExportDefaultDeclaration"
    ) {
      const declaration = unwrap(statement.declaration);
      const isDefault = statement.type === "ExportDefaultDeclaration";
      if (declaration) {
        declarations.push(declaration);
        if (isDefault) {
          defaults.add(declaration);
        }
        if (declaration.type === "VariableDeclaration") {
          for (const variable of declaration.declarations) {
            if (variable.id.type === "Identifier") {
              addExport(variable.id.name, variable.id.name);
            }
          }
        } else if ("id" in declaration && declaration.id?.type === "Identifier") {
          addExport(declaration.id.name, isDefault ? "default" : declaration.id.name);
        } else if (declaration.type === "Identifier") {
          addExport(declaration.name, isDefault ? "default" : declaration.name);
        }
      }
      if (statement.type === "ExportNamedDeclaration" && !statement.source) {
        for (const specifier of statement.specifiers) {
          if (specifier.local.type === "Identifier") {
            addExport(
              specifier.local.name,
              specifier.exported.type === "Identifier"
                ? specifier.exported.name
                : specifier.exported.value,
            );
          }
        }
      }
    } else {
      declarations.push(statement);
    }
  }
  const functions: Array<{ name: string; names: Array<string>; node: Callable }> = [];
  const addFunction = (node: Callable, local?: string) => {
    const names = [...(local ? (exported.get(local) ?? []) : [])];
    if (defaults.has(node) && !names.includes("default")) {
      names.push("default");
    }
    const name = names[0];
    if (name !== undefined) {
      functions.push({ name, names, node });
    }
  };
  const types = new Map<string, Array<NamedType>>();
  for (const declaration of declarations) {
    if (
      declaration.type === "TSInterfaceDeclaration" ||
      declaration.type === "TSTypeAliasDeclaration"
    ) {
      const merged = types.get(declaration.id.name) ?? [];
      merged.push(declaration);
      types.set(declaration.id.name, merged);
    } else if (
      declaration.type === "FunctionDeclaration" ||
      declaration.type === "TSDeclareFunction"
    ) {
      addFunction(declaration, declaration.id?.name);
    } else if (declaration.type === "VariableDeclaration") {
      for (const variable of declaration.declarations) {
        const initializer = unwrap(variable.init);
        if (
          variable.id.type === "Identifier" &&
          (initializer?.type === "ArrowFunctionExpression" ||
            initializer?.type === "FunctionExpression")
        ) {
          addFunction(initializer, variable.id.name);
        }
      }
    } else if (
      declaration.type === "ArrowFunctionExpression" ||
      declaration.type === "FunctionExpression"
    ) {
      addFunction(declaration);
    }
  }
  return { exported, functions, types };
};

const parameter = (
  node: Callable["params"][number],
): ESTree.BindingPattern | ESTree.FormalParameterRest =>
  node.type === "AssignmentPattern"
    ? parameter(node.left)
    : node.type === "TSParameterProperty"
      ? parameter(node.parameter)
      : node;

/** Unwrap optional/union spellings, never generic arguments such as Target<Props>. */
const references = (type: ESTree.TSType | undefined): Array<ESTree.TSTypeReference> => {
  if (type?.type === "TSTypeReference") {
    return [type];
  }
  if (type?.type === "TSParenthesizedType") {
    return references(type.typeAnnotation);
  }
  return type?.type === "TSUnionType" || type?.type === "TSIntersectionType"
    ? type.types.flatMap(references)
    : [];
};
const referenceName = (type: ESTree.TSTypeReference) =>
  type.typeName.type === "Identifier"
    ? type.typeName.name
    : type.typeName.type === "TSQualifiedName"
      ? type.typeName.right.name
      : undefined;
const optionReferences = (node: Callable, type: ESTree.TSType | undefined) =>
  references(type).filter((reference) => {
    const name = referenceName(reference);
    return (
      name !== undefined &&
      optionName.test(name) &&
      !(
        reference.typeName.type === "Identifier" &&
        node.typeParameters?.params.some((parameter) => parameter.name.name === name)
      )
    );
  });
const literals = (type: ESTree.TSType | undefined): Array<ESTree.TSTypeLiteral> => {
  if (type?.type === "TSTypeLiteral") {
    return [type];
  }
  if (type?.type === "TSParenthesizedType") {
    return literals(type.typeAnnotation);
  }
  return type?.type === "TSUnionType" || type?.type === "TSIntersectionType"
    ? type.types.flatMap(literals)
    : [];
};

const propsEndsInOptions = (node: Callable, type: ESTree.TSType | undefined) =>
  references(type).some((reference) => {
    const name = referenceName(reference);
    return (
      name !== undefined &&
      name.endsWith("Options") &&
      !(
        reference.typeName.type === "Identifier" &&
        node.typeParameters?.params.some((parameter) => parameter.name.name === name)
      )
    );
  });

const isNodeFactory = (node: Callable): boolean => {
  if (node.params.length !== 2) {
    return false;
  }
  const first = node.params[0] && parameter(node.params[0]);
  const second = node.params[1] && parameter(node.params[1]);
  if (!first || second?.type !== "Identifier" || second.name !== "children") {
    return false;
  }
  if (first.type === "Identifier" && first.name === "options") {
    return false;
  }
  return !propsEndsInOptions(node, first.typeAnnotation?.typeAnnotation);
};

const optionsLast = defineRule({
  meta: {
    type: "suggestion",
    docs: { description: "Keep options last on source-exported functions." },
    schema: [],
    messages: { last: "{{name}}(): put the options parameter last." },
  },
  create(context) {
    return {
      Program(program) {
        for (const { name, names, node } of surface(program).functions) {
          if (isNodeFactory(node)) {
            continue;
          }
          const build = node.params[1] && parameter(node.params[1]);
          const builder =
            node.params.length === 2 && build?.type === "Identifier" && build.name === "build";
          const publicName = builder
            ? names.find((name) => name !== "scene" && name !== "ogScene")
            : name;
          if (publicName === undefined) {
            continue;
          }
          for (const param of node.params.slice(0, -1)) {
            const binding = parameter(param);
            if (
              (binding.type === "Identifier" && binding.name === "options") ||
              optionReferences(node, binding.typeAnnotation?.typeAnnotation).length > 0
            ) {
              context.report({ node: binding, messageId: "last", data: { name: publicName } });
            }
          }
        }
      },
    };
  },
});

const noLegacyOptionNames = defineRule({
  meta: {
    type: "suggestion",
    docs: { description: "Use the audited vocabulary for owned public option properties." },
    schema: [],
    messages: {
      legacy:
        "{{name}}.{{field}} is a legacy public option; rename it to the current API vocabulary.",
    },
  },
  create(context) {
    return {
      Program(program) {
        const { exported, types } = surface(program);
        for (const [name, declarations] of types) {
          if (!exported.has(name) || !optionName.test(name)) {
            continue;
          }
          const members = declarations.flatMap((declaration) =>
            declaration.type === "TSInterfaceDeclaration"
              ? declaration.body.body
              : literals(declaration.typeAnnotation).flatMap((literal) => literal.members),
          );
          for (const member of members) {
            if (member.type !== "TSPropertySignature") {
              continue;
            }
            const field =
              member.key.type === "Identifier" && !member.computed
                ? member.key.name
                : member.key.type === "Literal" && typeof member.key.value === "string"
                  ? member.key.value
                  : undefined;
            if (field !== undefined && legacy.has(field)) {
              context.report({ node: member.key, messageId: "legacy", data: { name, field } });
            }
          }
        }
      },
    };
  },
});

const noInlineOptions = defineRule({
  meta: {
    type: "suggestion",
    docs: { description: "Give explicitly named public options parameters a named type." },
    schema: [],
    messages: {
      named: "{{name}}(): replace the inline options object with a named, exported options type.",
    },
  },
  create(context) {
    return {
      Program(program) {
        for (const { name, node } of surface(program).functions) {
          for (const param of node.params) {
            const binding = parameter(param);
            if (binding.type === "Identifier" && binding.name === "options") {
              for (const literal of literals(binding.typeAnnotation?.typeAnnotation)) {
                context.report({ node: literal, messageId: "named", data: { name } });
              }
            }
          }
        }
      },
    };
  },
});

const exportOptionTypes = defineRule({
  meta: {
    type: "suggestion",
    docs: { description: "Export file-local options types used by source-exported functions." },
    schema: [],
    messages: {
      exported: "{{name}}(): export the local {{type}} type so callers can name its options.",
    },
  },
  create(context) {
    return {
      Program(program) {
        const { functions, exported, types } = surface(program);
        for (const { name, node } of functions) {
          for (const param of node.params) {
            const binding = parameter(param);
            for (const reference of optionReferences(
              node,
              binding.typeAnnotation?.typeAnnotation,
            )) {
              if (reference.typeName.type === "Identifier") {
                const type = reference.typeName.name;
                if (types.has(type) && !exported.has(type)) {
                  context.report({ node: reference, messageId: "exported", data: { name, type } });
                }
              }
            }
          }
        }
      },
    };
  },
});

export default definePlugin({
  meta: { name: "api" },
  rules: {
    "options-last": optionsLast,
    "no-legacy-option-names": noLegacyOptionNames,
    "no-inline-options": noInlineOptions,
    "export-option-types": exportOptionTypes,
  },
});
