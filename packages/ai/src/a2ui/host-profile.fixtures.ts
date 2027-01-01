import { type A2uiHostType, defineSiteProfile, SITE_SAFE_PROFILE } from "./core-entry";

/** A host's own types, as an application that embeds its assets would declare them (#657). */
export const ATLAS_TYPES = {
  "atlas:AtlasChart": {
    props: {
      ref: {
        type: "object",
        required: true,
        properties: {
          asset: { type: "string", pattern: "^ws/[a-z0-9-]+$", refersTo: "asset" },
          revision: { type: "string", enum: ["pinned", "following"] },
          revisionId: { type: "string", pattern: "^ws/[a-z0-9-]+$" },
        },
        requiredProperties: ["asset", "revision"],
      },
      frame: { type: "string", enum: ["card", "plain"] },
      caption: { type: "text", maxLength: 160 },
      alt: { type: "text", required: true, maxLength: 500 },
    },
    parents: ["Page", "AssetFrame"],
    rendering: "server",
    guidance: { use: "Show a chart the workspace owns.", avoid: ["A chart with inline data"] },
  },
  // A container of its own, with a slot: they hold host types and text only.
  "atlas:AtlasGallery": {
    summary: "A row of tiles.",
    slots: {
      note: { accepts: ["text"], max: 1, maxLength: 80 },
      lead: { accepts: ["atlas:AtlasTile"], max: 2, required: true },
    },
    children: true,
    parents: ["Page"],
    rendering: "client",
    guidance: { use: "Several assets side by side.", avoid: ["One asset"] },
  },
  "atlas:AtlasTile": {
    props: { points: { type: "array", maxItems: 3, items: { type: "number" } } },
    parents: ["atlas:AtlasGallery"],
    rendering: "server",
    guidance: { use: "One asset of a gallery.", avoid: ["Outside a gallery"] },
  },
  "atlas:AtlasStory": {
    parents: ["atlas:AtlasGallery"],
    rendering: "client",
    guidance: { use: "One scene of a story.", avoid: ["A whole story"] },
  },
} satisfies Record<string, A2uiHostType>;

export const ATLAS_PROFILE = defineSiteProfile(SITE_SAFE_PROFILE, {
  hostNamespace: "atlas:",
  hostTypes: ATLAS_TYPES,
});
