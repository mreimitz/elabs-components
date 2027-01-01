/**
 * profile-rules.mjs — loads `packages/ai/src/a2ui/core/profile-rules.ts` for the build, so
 * that the shipped blocks and a host's own types (`defineSiteProfile`) obey one set of rules.
 */
import { fileURLToPath } from "node:url";

import { buildSync } from "esbuild";

const { outputFiles } = buildSync({
  entryPoints: [fileURLToPath(new URL("../../ai/src/a2ui/core/profile-rules.ts", import.meta.url))],
  bundle: true,
  format: "esm",
  platform: "neutral",
  target: "es2022",
  write: false,
  logLevel: "silent",
});
const code = Buffer.from(outputFiles[0].contents).toString("base64");

export const {
  A2UI_IMAGE_SOURCE_SCHEMA,
  A2UI_LANGUAGE_TAG_SCHEMA,
  A2UI_LINK_TARGET_SCHEMA,
  A2UI_RICH_TEXT_SCHEMA,
  A2UI_VISIBLE_TEXT_PATTERN,
  PAINT_NAME,
  TYPE_NAME,
  checkConditions,
  checkDeclaration,
  closedBinding,
  closedHeadings,
  closedProp,
  closedSlots,
  composeTypes,
  copyGuidance,
  hasFreeText,
} = await import(`data:text/javascript;base64,${code}`);
