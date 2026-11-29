import { BunCrypto, BunServices } from "@effect/platform-bun";
import { Layer } from "effect";
import { CliConfig, GlobalFlag } from "effect/cli";
import { FetchHttpClient } from "effect/http";

export const layer = Layer.mergeAll(
  BunServices.layer,
  BunCrypto.layerDigest,
  FetchHttpClient.layer,
  // The scripts' CLIs take --help and --version; Effect's wizard, completions and log-level flags only clutter help.
  CliConfig.layer({ builtIns: [GlobalFlag.Help, GlobalFlag.Version] }),
);
