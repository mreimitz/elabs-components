/**
 * The A2UI catalog-schema shape, restated here structurally: `charts` may not import
 * `@elabs-ai/components-ai` (one-way dependency graph), and the generated catalog for
 * this package needs a type. It is assignable to ai's `A2uiCatalogTypeSchema`, which
 * is what `createA2uiCatalog` checks at the call site.
 */
export interface ChartsA2uiPropSchema {
  type: "string" | "number" | "boolean" | "null" | "node" | "array" | "object" | "any";
  enum?: (string | number)[];
  required?: boolean;
  default?: unknown;
  description?: string;
  /** Kept in the catalog until 7.0.0 (ADR 0042 §8) — the replacement lives in `description`. */
  deprecated?: boolean;
  /**
   * A closed set of alternative shapes (e.g. `Responsive<T>`) — valid against ANY one
   * (`anyOf`, not `oneOf`; ai's `spec.ts` has the ajv rationale).
   */
  anyOf?: ChartsA2uiPropSchema[];
  /** For `type: "object"`: a closed set of named sub-fields; anything else is rejected. */
  properties?: Record<string, ChartsA2uiPropSchema>;
  /** Names from `properties` that must be present. */
  requiredProperties?: string[];
  /** For `type: "object"`: the schema of every key `properties` does not name (a data row). */
  additionalProperties?: ChartsA2uiPropSchema;
  /** For `type: "array"`: the schema of every item. */
  items?: ChartsA2uiPropSchema;
  minItems?: number;
  maxItems?: number;
  /** For `type: "string"`: a regular expression the value must match. */
  pattern?: string;
}

export interface ChartsA2uiTypeSchema {
  builtin?: boolean;
  children: boolean;
  summary?: string;
  props: Record<string, ChartsA2uiPropSchema>;
  events: Record<string, string>;
  source: string;
}

export type ChartsA2uiCatalogSchema = Record<string, ChartsA2uiTypeSchema>;
