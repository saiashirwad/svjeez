/**
 * The studio's state. A look is what a person chose; everything else about it is derived (app/look.ts). It lives in
 * the address as a readable query string, so any look is a link, and looks kept for later live in localStorage.
 */
import { UiSchema } from "@effect/ui";
import { Effect, Option, Schema, SchemaTransformation } from "effect";
import { imported, restoreImported } from "../work/imported.ts";
import { patterns } from "../work/patterns.ts";
import { GROUNDS, PACES, SLOTS, WAYS, WEAVES, YARNS } from "../work/materials.ts";

/** The keys of `table`, typed as its keys. */
const keysOf = <T extends object>(table: T) =>
  Object.keys(table).filter((key): key is Extract<keyof T, string> => Object.hasOwn(table, key));

export const patternIds = keysOf(patterns);
export const yarnIds = keysOf(YARNS);
export const wayIds = keysOf(WAYS);
export const groundIds = keysOf(GROUNDS);
export const weaveIds = keysOf(WEAVES);
export const paceIds = keysOf(PACES);

/** The patterns, and the person's own image once they have imported one. */
export const PatternName = Schema.Literals([...patternIds, "image"]);
const YarnName = Schema.Literals(yarnIds);
const WayName = Schema.Literals(wayIds);
const GroundName = Schema.Literals(groundIds);
export const WeaveName = Schema.Literals(weaveIds);
export const PaceName = Schema.Literals(paceIds);
export const FinishName = Schema.Literals(["none", "fuzz", "twist", "couch"]);
const SlotName = Schema.Literals(SLOTS);
/** A colour dyed to order, as a colour input gives it. */
export const HexText = Schema.TemplateLiteral(["#", Schema.String]).check(
  Schema.isPattern(/^#[0-9a-f]{6}$/i),
);
/** A slot dyed apart from the colourway: another colourway's skein, or a colour of its own. */
const SlotSkein = Schema.Union([WayName, HexText]);

/** A choice the address can leave out or get wrong: either way it is the one a first visit starts with. */
const chosen = <S extends Schema.Top>(schema: S, first: S["Type"] & S["Encoded"]) =>
  schema.pipe(
    Schema.catchDecoding(() => Effect.succeedSome(first)),
    Schema.withDecodingDefaultKey(Effect.succeed(first)),
  );

/** Something tuned or picked apart; one the address gets wrong is as if it weren't there. */
const apart = <S extends Schema.Top>(schema: S) =>
  Schema.optionalKey(schema.pipe(Schema.catchDecoding(() => Effect.succeedNone)));

/**
 * What a person chose. The thread is the yarn's, but for whatever they tuned; each slot is the colourway's skein,
 * but for one they picked apart.
 */
export const Look = Schema.Struct({
  pattern: chosen(PatternName, "peafowl"),
  yarn: chosen(YarnName, "silk"),
  way: chosen(WayName, "classic"),
  weave: chosen(WeaveName, "khaddar"),
  ground: chosen(GroundName, "madder"),
  pace: chosen(PaceName, "steady"),
  pitch: apart(Schema.Finite),
  float: apart(Schema.Finite),
  sheen: apart(Schema.Finite),
  finish: apart(FinishName),
  hand: apart(Schema.Finite),
  /** How old the cloth looks, 0 new to 1 decades old; left out, it is new. */
  age: apart(Schema.Finite),
  gold: apart(SlotSkein),
  saffron: apart(SlotSkein),
  ivory: apart(SlotSkein),
  magenta: apart(SlotSkein),
  green: apart(SlotSkein),
});
export type Look = typeof Look.Type;

/** A look as the address's query string: `?pattern=star&yarn=zari&way=metal&weave=velvet&ground=plum&pace=steady`. */
export const LookFromSearch = Schema.URLSearchParams.pipe(
  Schema.decodeTo(Schema.Unknown, SchemaTransformation.fromURLSearchParams),
  Schema.decodeTo(Schema.toCodecStringTree(Look)),
);

/** A look kept for later: a picture of its card, the look, and its label. */
export const Pin = Schema.Struct({ img: Schema.String, look: Look, label: Schema.String });
export type Pin = typeof Pin.Type;
export const PinsFromJson = Schema.fromJsonString(Schema.Array(Pin));

export const StudioModel = Schema.Struct({
  look: Look,
  pins: Schema.Array(Pin),
  /** The card at rest, being stitched, or stitched and at rest. */
  needle: Schema.Literals(["still", "stitching", "stitched"]),
  /** Each stitching is a run of its own, so its animation starts over. */
  run: Schema.Finite,
  /** How long the current stitching takes. */
  seconds: Schema.Finite,
  /** Which button shows "Copied", and how many copies so far, to restart its moment. */
  copied: Schema.NullOr(Schema.Literals(["link", "code"])),
  copies: Schema.Finite,
  /** The colour whose skein picker is open under its colourway. Not part of the look, so not in the address. */
  open: Schema.NullOr(SlotName),
  /** Whether the cursor is a lamp over the card. Not part of the look, so not in the address. */
  lamp: Schema.Boolean,
  /** How many images have been imported; each is a new drawing, so the count is part of what a drawing is cached by. */
  image: Schema.Finite,
  /** Why the last import failed. */
  note: Schema.NullOr(Schema.String),
});
export type StudioModel = typeof StudioModel.Type;

const Tuning = Schema.Literals(["pitch", "float", "sheen", "hand"]);

export const StudioMessage = UiSchema.TaggedEnum({
  PickedPattern: { pattern: PatternName },
  PickedYarn: { yarn: YarnName },
  PickedWay: { way: WayName },
  PickedSkein: { slot: SlotName, way: WayName },
  ToggledSlot: { slot: SlotName },
  DyedOwn: { slot: SlotName, colour: HexText },
  Tuned: { key: Tuning, value: Schema.Finite },
  PickedAge: { age: Schema.Finite },
  ToggledLamp: {},
  PickedFinish: { finish: FinishName },
  PickedWeave: { weave: WeaveName },
  PickedGround: { ground: GroundName },
  ClickedStitch: {},
  PickedPace: { pace: PaceName },
  FinishedStitch: { run: Schema.Finite },
  ClickedKeep: {},
  Kept: { pin: Pin },
  ClickedPin: { index: Schema.Finite },
  ClickedForget: { index: Schema.Finite },
  ClickedCopy: { what: Schema.Literals(["link", "code"]) },
  Copied: { what: Schema.Literals(["link", "code"]) },
  ExpiredCopied: {},
  ChoseImage: { file: Schema.instanceOf(File) },
  Imported: {},
  FailedImport: { note: Schema.String },
});
export type StudioMessage = typeof StudioMessage.Type;

/** The studio as a visit begins: the look in the address, and the pins and image kept before. */
export const initialModel = (): StudioModel => {
  restoreImported();
  const look = Schema.decodeSync(LookFromSearch)(new URLSearchParams(location.search));
  return {
    // An address that asks for an image there is none of gets the first pattern.
    look: look.pattern === "image" && !imported.pattern ? { ...look, pattern: "peafowl" } : look,
    pins: Schema.decodeOption(PinsFromJson)(localStorage.getItem(PINS) ?? "[]").pipe(
      Option.getOrElse(() => []),
    ),
    needle: "still",
    run: 0,
    seconds: 0,
    copied: null,
    copies: 0,
    open: null,
    lamp: false,
    image: imported.pattern ? 1 : 0,
    note: null,
  };
};

/** Where pins are kept. */
export const PINS = "embroidery-pins";
