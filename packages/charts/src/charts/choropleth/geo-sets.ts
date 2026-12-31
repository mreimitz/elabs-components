/**
 * geo-sets.ts — the region boundary sets a choropleth can name, and how a data row finds
 * its region (#682). Pure: no React and no chart engine; the two bundled maps are only
 * reached through `import()`, so naming none of them costs nothing.
 */
import type { FeatureCollection, Geometry } from "geojson";
import type { ChoroplethFeatureProperties } from "./choropleth-context";

/** A set of regions: GeoJSON, one feature per region. */
export type ChartGeoCollection = FeatureCollection<Geometry, ChoroplethFeatureProperties>;

/**
 * A region boundary set registered by name on `ChartConfigProvider`'s `geo`, so a stored
 * chart carries `geo: "at-districts"` instead of the coordinates. `AutoChart` frames the map
 * on the regions that have data (`fitToData`), so a set of any size fills the plot.
 */
export interface ChartGeoSet {
  /**
   * Loads the GeoJSON `FeatureCollection`, called when a chart naming the set is drawn. A
   * module with a `default` export works too, so `() => import("./at.json")` is enough and
   * keeps the boundaries in their own chunk. Loading must be repeatable: every chart asks.
   *
   * Exterior rings run CLOCKWISE (d3-geo's order, the opposite of RFC 7946). A ring the
   * other way round paints the whole map except the region.
   */
  load: () => Promise<object>;
  /**
   * The feature property a data row is matched against when the spec names no
   * `match.feature`. Default `"id"`, which also reads the GeoJSON feature's own `id`.
   */
  key?: string;
}

/** The names that work without registering anything. */
export type BundledGeoName = "world" | "us-states";

/**
 * The bundled maps. Both carry exactly two properties, `id` and `name`.
 *
 * - `world` — 177 countries, Natural Earth 1:110m (public domain). `id` is the ISO 3166-1
 *   NUMERIC code as three digits (`"040"` is Austria): `"AT"` and `"AUT"` do not match.
 * - `us-states` — SCHEMATIC: a square near each of the 50 states' positions, not their
 *   borders. `id` is the two-letter postal code (`"CA"`).
 */
export const BUNDLED_GEO_SETS: Readonly<Record<BundledGeoName, ChartGeoSet>> = {
  world: { load: () => import("./world-fixture").then((m) => m.worldFeatureCollection()) },
  "us-states": {
    load: () =>
      import("./us-states-fixture").then(({ usStatesData }) => ({
        ...usStatesData,
        // The fixture carries a sample `value` for its own stories. In a real chart it would
        // colour a state the data has no row for.
        features: usStatesData.features.map((feature) => ({
          ...feature,
          properties: { id: feature.properties?.id, name: feature.properties?.name },
        })),
      })),
  },
};

export type ChartGeoSets = Readonly<Record<string, ChartGeoSet>>;

/** The set called `name`: a registered one first, so an app can replace a bundled map. */
export function findGeoSet(name: string, registered?: ChartGeoSets): ChartGeoSet | undefined {
  if (registered && Object.hasOwn(registered, name)) return registered[name];
  return Object.hasOwn(BUNDLED_GEO_SETS, name)
    ? BUNDLED_GEO_SETS[name as BundledGeoName]
    : undefined;
}

/** Every name a spec may use here, bundled ones first. */
export function knownGeoNames(registered: readonly string[] = []): string[] {
  return [...new Set([...Object.keys(BUNDLED_GEO_SETS), ...registered])];
}

export function unknownGeoMessage(name: string, registered?: readonly string[]): string {
  return (
    `a "choropleth" spec names no map called ${JSON.stringify(name)} ` +
    `(known: ${knownGeoNames(registered).join(", ")})`
  );
}

/** What `load` resolved to, or a throw that says why it is no map. */
export function readGeoCollection(name: string, loaded: unknown): ChartGeoCollection {
  const candidates = [loaded, (loaded as { default?: unknown } | null | undefined)?.default];
  for (const candidate of candidates) {
    if (Array.isArray((candidate as { features?: unknown } | null | undefined)?.features)) {
      return candidate as ChartGeoCollection;
    }
  }
  throw new Error(`region set ${JSON.stringify(name)} loaded no GeoJSON FeatureCollection`);
}

/** The data rows of a choropleth that found no region, and what they were matched on. */
export interface ChartUnmatchedRows {
  /** The rows themselves, in data order. Empty when every row found its region. */
  rows: readonly Record<string, unknown>[];
  /** Each row's value in the `row` field, in the same order (`undefined` when it has none). */
  values: readonly unknown[];
  /** The row field the join read (`match.row`). */
  row: string;
  /** The feature property it was compared with (`match.feature`). */
  feature: string;
}

/**
 * Joins rows to regions: `row[row] === feature.properties[feature]`, compared as text, so a
 * numeric code and its string spelling meet. `"id"` falls back to the feature's own GeoJSON
 * `id`. A matched row's fields are merged onto the feature's properties (the row wins), the
 * flat record the choropleth's scale, labels and symbols read. When two rows name one
 * region the last one is drawn.
 */
export function joinGeoRows(
  geo: ChartGeoCollection,
  rows: readonly Record<string, unknown>[],
  row: string,
  feature: string,
): { data: ChartGeoCollection; unmatched: ChartUnmatchedRows } {
  const byKey = new Map<string, Record<string, unknown>>();
  for (const entry of rows) {
    const value = entry?.[row];
    if (value !== undefined && value !== null) byKey.set(String(value), entry);
  }
  const regions = new Set<string>();
  const features = geo.features.map((region) => {
    const raw = region.properties?.[feature] ?? (feature === "id" ? region.id : undefined);
    if (raw === undefined || raw === null) return region;
    regions.add(String(raw));
    const match = byKey.get(String(raw));
    return match ? { ...region, properties: { ...region.properties, ...match } } : region;
  });
  const lost = rows.filter((entry) => {
    const value = entry?.[row];
    return value === undefined || value === null || !regions.has(String(value));
  });
  return {
    data: { ...geo, features },
    unmatched: { rows: lost, values: lost.map((entry) => entry?.[row]), row, feature },
  };
}

/** One sentence for whoever wrote the chart. Names the first few keys only. */
export function unmatchedRowsMessage(
  { rows, values, row, feature }: ChartUnmatchedRows,
  total: number,
): string {
  const shown = values.slice(0, 5).map((value) => JSON.stringify(value) ?? "(none)");
  const more = values.length > shown.length ? ", …" : "";
  return (
    `${rows.length} of ${total} rows match no region, so the map leaves them out: ` +
    `"${row}" ${shown.join(", ")}${more} compared with the region property "${feature}"`
  );
}
