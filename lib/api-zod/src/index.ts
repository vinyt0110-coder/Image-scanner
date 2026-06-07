export * from "./generated/api";
export * from "./generated/types";

// Orval emits both a zod schema (generated/api) and a TS type (generated/types)
// for response/param components, so `export *` makes those names ambiguous
// (TS2308). Resolve in favor of the zod schemas — the purpose of this package.
// Add any future colliding response/param names here after running codegen.
export {
  ListScansResponse,
  CreateScanResponse,
  GetScanImagesParams,
} from "./generated/api";
