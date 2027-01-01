/**
 * The engine-free A2UI core: protocol types, the catalog schema, the validator,
 * the streaming JSON completer and the JSON-Schema builder. No React here —
 * `pnpm gen` bundles this folder into the `brand-ui a2ui` CLI verbs.
 */
export * from "./spec";
export * from "./validate";
export * from "./complete-json";
export * from "./schema";
export * from "./host-profile";
export {
  A2UI_BINDING_LIMITS,
  A2UI_BOUND_CELLS_SCHEMA,
  A2UI_BOUND_COLUMNS_SCHEMA,
  type A2uiBinding,
  type A2uiBindingDeclaration,
  type A2uiBoundColumn,
  type A2uiColumnFormat,
  parseA2uiNamedFormat,
} from "./binding";
export {
  type A2uiBindingData,
  type A2uiBindingError,
  type A2uiBindingQuery,
  type A2uiBindingResolver,
  type A2uiCell,
  type A2uiResolvedBindings,
  type A2uiResolveOptions,
  resolveBindings,
} from "./resolve-bindings";
export {
  A2UI_RICH_TEXT_SCHEMA,
  A2UI_RICH_TEXT_SUBSET,
  type A2uiRichText,
  type A2uiRichTextBlock,
  type A2uiRichTextInline,
  parseA2uiRichText,
} from "./rich-text";
export {
  A2UI_IMAGE_SOURCE_SCHEMA,
  A2UI_LINK_TARGET_SCHEMA,
  A2UI_VISIBLE_TEXT_PATTERN,
  type A2uiAddressUse,
  type A2uiImageSource,
  type A2uiLinkResolver,
  type A2uiLinkTarget,
  type A2uiResolvedImage,
  type A2uiResolvedLink,
  type A2uiSiteTarget,
  a2uiElementId,
  resolveA2uiImage,
  resolveA2uiLink,
} from "./link";
export {
  A2UI_LANGUAGE_TAG_SCHEMA,
  type A2uiPageHead,
  a2uiPageHead,
  type A2uiSiteHead,
} from "./page";
export * from "./profile-diff";
export { A2UI_CATALOG_SCHEMA, A2UI_CATALOG_VERSION } from "./catalog.generated";
