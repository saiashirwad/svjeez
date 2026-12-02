import { Option } from "effect";
import { Argument, Flag } from "effect/cli";
import type { Command } from "effect/cli";

/** A flag that may be left out, as undefined rather than an Option, so commands read it like a plain option. */
export const optional = <A>(flag: Flag.Flag<A>): Flag.Flag<A | undefined> =>
  flag.pipe(Flag.optional, Flag.map(Option.getOrUndefined));

export const toggle = (name: string, description: string): Flag.Flag<boolean> =>
  Flag.Boolean(name).pipe(Flag.withDefault(false), Flag.withDescription(description));

export const sceneFile = Argument.String("file").pipe(
  Argument.withDescription(
    "an .svg, or a module whose default export is a scene from svjeez, an SVG string, or a function returning either. On Node, .ts files load through tsx when it is installed.",
  ),
);

export const PARAM_FLAGS = {
  params: optional(
    Flag.String("params").pipe(
      Flag.withDescription(
        "a JSON file of values for the module's exported `params` schema (built with param from svjeez/params or a Standard Schema). They are checked against it and passed to the default export; a key left out keeps its default.",
      ),
    ),
  ),
  param: Flag.String("param").pipe(
    Flag.atLeast(0),
    Flag.withDescription(
      "key=value for one param that is not a list, any number of times; wins over --params.",
    ),
  ),
};

/** The --params and --param values a command was given. */
export type ParamFlags = Partial<Command.Command.Config.Infer<typeof PARAM_FLAGS>>;

/** The same --params and --param as arguments, for a child CLI. */
export const paramArgs = ({ params, param = [] }: ParamFlags): Array<string> => [
  ...(params === undefined ? [] : ["--params", params]),
  ...param.flatMap((pair) => ["--param", pair]),
];

export const out = (description: string) =>
  optional(Flag.String("out").pipe(Flag.withAlias("o"), Flag.withDescription(description)));

export const colorScheme = optional(Flag.Literals("color-scheme", ["system", "light", "dark"]));

export const background = optional(
  Flag.String("background").pipe(
    Flag.withDescription(
      "a CSS color behind the scene; transparent keeps alpha (video: webm only)",
    ),
  ),
);

export const scale = (what: string) =>
  optional(Flag.Finite("scale").pipe(Flag.withDescription(`pixels per SVG unit in the ${what}`)));

export const TIMES =
  "comma-separated scene seconds, or the names of the scene's timeline stages (scene({ timeline: t }), then --times type,measure, each the moment that stage has settled)";

export const times = (description: string) =>
  optional(Flag.String("times").pipe(Flag.withAlias("t"), Flag.withDescription(description)));
