// The glue module ships without types; the typed API lives on cooklang_wasm.js.
declare module "@cooklang/cooklang/pkg/cooklang_wasm_bg.js" {
  export { Parser, quantity_display } from "@cooklang/cooklang/pkg/cooklang_wasm.js";
  export function __wbg_set_wasm(exports: WebAssembly.Exports): void;
  // Dynamic import synthesizes a default export; `never` keeps the namespace usable as wasm imports.
  const none: never;
  export default none;
}
