/**
 * `@elabs-ai/components-ai/a2ui/core` — the A2UI validator, schema builder and the shipped
 * profiles, for a server. No React, no peer dependency and no `"use client"`: importing it
 * runs in plain Node. `packages/cli/test/a2ui-site-safe.test.mjs` holds it to that.
 */
export * from "./core";
export { SITE_SAFE_PROFILE } from "./core/site-safe.generated";
