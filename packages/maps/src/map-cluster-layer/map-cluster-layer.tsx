"use client";

import type MapLibreGL from "maplibre-gl";
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";

import { useMap } from "../map-canvas/map-context";
import { type MapKeyboardEntry, MapKeyboardList } from "../lib/map-keyboard-list";
import { useTokenColor } from "../lib/use-token-color";
import { warnMapOnce } from "../lib/warn-once";

export type MapClusterLayerProps<P extends GeoJSON.GeoJsonProperties = GeoJSON.GeoJsonProperties> =
  {
    /** GeoJSON FeatureCollection data or a URL to fetch GeoJSON from. */
    data: string | GeoJSON.FeatureCollection<GeoJSON.Point, P>;
    /** Maximum zoom level to cluster points on (default: 14). */
    clusterMaxZoom?: number;
    /** Radius of each cluster when clustering points, in pixels (default: 50). */
    clusterRadius?: number;
    /**
     * Colors for cluster circles: [small, medium, large] based on point count.
     * Defaults to the theme's `--success`/`--warning`/`--destructive` tokens.
     */
    clusterColors?: [string, string, string];
    /** Point-count thresholds for the color/size steps: [medium, large] (default: [100, 750]). */
    clusterThresholds?: [number, number];
    /** Color for unclustered individual points. Defaults to the theme's `--primary` token. */
    pointColor?: string;
    /** Callback when an unclustered point is clicked. */
    onPointClick?: (
      feature: GeoJSON.Feature<GeoJSON.Point, P>,
      coordinates: [number, number],
    ) => void;
    /** Callback when a cluster is clicked. If not provided, zooms into the cluster. */
    onClusterClick?: (clusterId: number, coordinates: [number, number], pointCount: number) => void;
    /**
     * The name of a cluster in the keyboard list — one button per cluster in
     * view, shown on the cluster while it has focus. Pass it to localize.
     * Defaults to "Cluster of {pointCount} points".
     */
    clusterLabel?: (cluster: {
      clusterId: number;
      pointCount: number;
      coordinates: [number, number];
    }) => string;
    /**
     * The name of an unclustered point in the keyboard list (rendered only with
     * `onPointClick`). Pass it to name the place and to localize. Defaults to
     * "Point {id}", from the feature's id, `properties.id` or list position.
     */
    pointLabel?: (feature: GeoJSON.Feature<GeoJSON.Point, P>, index: number) => string;
  };

const DEFAULT_CLUSTER_THRESHOLDS: [number, number] = [100, 750];

/** A cluster or point currently drawn in the viewport. */
interface RenderedEntry {
  key: string;
  coordinates: [number, number];
  /** The rendered feature, handed to `onPointClick` exactly as a click does. */
  feature: MapLibreGL.MapGeoJSONFeature;
  cluster: { clusterId: number; pointCount: number } | null;
}

/**
 * What the two circle layers show right now, west to east. A feature on a tile
 * border is reported once per tile, hence the key.
 */
function readRenderedEntries(features: MapLibreGL.MapGeoJSONFeature[]): RenderedEntry[] {
  const entries = new Map<string, RenderedEntry>();
  for (const feature of features) {
    const coordinates = (feature.geometry as GeoJSON.Point).coordinates.slice() as [number, number];
    const clusterId = feature.properties?.cluster_id as number | undefined;
    const key =
      clusterId !== undefined
        ? `cluster-${clusterId}`
        : `point-${feature.id ?? ""}-${coordinates.join(",")}-${JSON.stringify(feature.properties)}`;
    entries.set(key, {
      key,
      coordinates,
      feature,
      cluster:
        clusterId !== undefined
          ? { clusterId, pointCount: feature.properties?.point_count as number }
          : null,
    });
  }
  return [...entries.values()].sort(
    (a, b) => a.coordinates[0] - b.coordinates[0] || b.coordinates[1] - a.coordinates[1],
  );
}

/**
 * Clustered point rendering for large point datasets. Cluster circles step
 * through the status tokens (success → warning → destructive) as the point
 * count grows; strokes and count labels use the page surface for contrast.
 *
 * Every cluster in view — and, with `onPointClick`, every unclustered point —
 * is also a button in a keyboard list (WCAG 2.1.1), which follows the camera.
 *
 * NOT for a plan map. The count inside each circle is a `symbol` `text-field`,
 * and a blank style — which every plan uses — ships no glyph endpoint, so the
 * counts would silently render as nothing at all. Cluster plan points yourself
 * and draw the groups with `MapGeoJSON`, or put the count in the DOM overlay.
 */
export function MapClusterLayer<P extends GeoJSON.GeoJsonProperties = GeoJSON.GeoJsonProperties>({
  data,
  clusterMaxZoom = 14,
  clusterRadius = 50,
  clusterColors,
  clusterThresholds = DEFAULT_CLUSTER_THRESHOLDS,
  pointColor,
  onPointClick,
  onClusterClick,
  clusterLabel,
  pointLabel,
}: MapClusterLayerProps<P>) {
  const { map, isLoaded, plan } = useMap();
  const id = useId();
  const sourceId = `cluster-source-${id}`;
  const clusterLayerId = `clusters-${id}`;
  const clusterCountLayerId = `cluster-count-${id}`;
  const unclusteredLayerId = `unclustered-point-${id}`;

  if (plan) {
    warnMapOnce(
      "cluster-layer-plan",
      "<MapClusterLayer> is not for a plan map: its count label is a symbol text-field, and a plan's blank style has no glyph endpoint, so the counts render as nothing.",
    );
  }

  const success = useTokenColor("--success");
  const warning = useTokenColor("--warning");
  const destructive = useTokenColor("--destructive");
  const primary = useTokenColor("--primary");
  const surface = useTokenColor("--background");

  const resolvedClusterColors = useMemo<[string, string, string]>(
    () => clusterColors ?? [success, warning, destructive],
    [clusterColors, success, warning, destructive],
  );
  const resolvedPointColor = pointColor ?? primary;

  // Add source and layers on mount.
  useEffect(() => {
    if (!isLoaded || !map) return;

    map.addSource(sourceId, {
      type: "geojson",
      data,
      cluster: true,
      clusterMaxZoom,
      clusterRadius,
    });

    map.addLayer({
      id: clusterLayerId,
      type: "circle",
      source: sourceId,
      filter: ["has", "point_count"],
      paint: {
        "circle-color": [
          "step",
          ["get", "point_count"],
          resolvedClusterColors[0],
          clusterThresholds[0],
          resolvedClusterColors[1],
          clusterThresholds[1],
          resolvedClusterColors[2],
        ],
        "circle-radius": [
          "step",
          ["get", "point_count"],
          20,
          clusterThresholds[0],
          30,
          clusterThresholds[1],
          40,
        ],
        "circle-stroke-width": 1,
        "circle-stroke-color": surface,
        "circle-opacity": 0.85,
      },
    });

    map.addLayer({
      id: clusterCountLayerId,
      type: "symbol",
      source: sourceId,
      filter: ["has", "point_count"],
      layout: {
        "text-field": "{point_count_abbreviated}",
        // A fontstack is a file name on the style's glyph server: the default Carto (and any
        // OpenMapTiles) server has "Open Sans Regular"; a bare "Open Sans" 404s and every
        // count logs "Unable to load glyph range".
        "text-font": ["Open Sans Regular"],
        "text-size": 12,
      },
      paint: {
        "text-color": surface,
      },
    });

    map.addLayer({
      id: unclusteredLayerId,
      type: "circle",
      source: sourceId,
      filter: ["!", ["has", "point_count"]],
      paint: {
        "circle-color": resolvedPointColor,
        "circle-radius": 5,
        "circle-stroke-width": 2,
        "circle-stroke-color": surface,
      },
    });

    return () => {
      try {
        if (map.getLayer(clusterCountLayerId)) map.removeLayer(clusterCountLayerId);
        if (map.getLayer(unclusteredLayerId)) map.removeLayer(unclusteredLayerId);
        if (map.getLayer(clusterLayerId)) map.removeLayer(clusterLayerId);
        if (map.getSource(sourceId)) map.removeSource(sourceId);
      } catch {
        // style may be mid-reload
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- source/layers created once per map; data + paint are synced by the effects below
  }, [isLoaded, map, sourceId]);

  // Update source data when the data prop changes (only for non-URL data).
  useEffect(() => {
    if (!isLoaded || !map || typeof data === "string") return;

    const source = map.getSource(sourceId) as MapLibreGL.GeoJSONSource;
    if (source) {
      source.setData(data);
    }
  }, [isLoaded, map, data, sourceId]);

  // Sync layer styles when props (or the resolved theme colors) change.
  useEffect(() => {
    if (!isLoaded || !map) return;

    if (map.getLayer(clusterLayerId)) {
      map.setPaintProperty(clusterLayerId, "circle-color", [
        "step",
        ["get", "point_count"],
        resolvedClusterColors[0],
        clusterThresholds[0],
        resolvedClusterColors[1],
        clusterThresholds[1],
        resolvedClusterColors[2],
      ]);
      map.setPaintProperty(clusterLayerId, "circle-radius", [
        "step",
        ["get", "point_count"],
        20,
        clusterThresholds[0],
        30,
        clusterThresholds[1],
        40,
      ]);
      map.setPaintProperty(clusterLayerId, "circle-stroke-color", surface);
    }

    if (map.getLayer(clusterCountLayerId)) {
      map.setPaintProperty(clusterCountLayerId, "text-color", surface);
    }

    if (map.getLayer(unclusteredLayerId)) {
      map.setPaintProperty(unclusteredLayerId, "circle-color", resolvedPointColor);
      map.setPaintProperty(unclusteredLayerId, "circle-stroke-color", surface);
    }
  }, [
    isLoaded,
    map,
    clusterLayerId,
    clusterCountLayerId,
    unclusteredLayerId,
    resolvedClusterColors,
    clusterThresholds,
    resolvedPointColor,
    surface,
  ]);

  // Zoom into the cluster unless the consumer handles it — pointer and keyboard.
  const activateCluster = async (
    clusterId: number,
    coordinates: [number, number],
    pointCount: number,
  ) => {
    if (onClusterClick) {
      onClusterClick(clusterId, coordinates, pointCount);
      return;
    }
    const source = map?.getSource(sourceId) as MapLibreGL.GeoJSONSource | undefined;
    if (!map || !source) return;
    let zoom: number;
    try {
      zoom = await source.getClusterExpansionZoom(clusterId);
    } catch {
      // The buttons are a snapshot of the last idle frame: the cluster may be
      // gone by the time its button is pressed.
      return;
    }
    map.easeTo({
      center: coordinates,
      zoom,
    });
  };
  const activateClusterRef = useRef(activateCluster);
  activateClusterRef.current = activateCluster;

  // Handle click events.
  useEffect(() => {
    if (!isLoaded || !map) return;

    // Cluster click handler — zoom into the cluster by default.
    const handleClusterClick = (e: MapLibreGL.MapMouseEvent) => {
      const features = map.queryRenderedFeatures(e.point, {
        layers: [clusterLayerId],
      });
      const feature = features[0];
      if (!feature) return;
      void activateClusterRef.current(
        feature.properties?.cluster_id as number,
        (feature.geometry as GeoJSON.Point).coordinates as [number, number],
        feature.properties?.point_count as number,
      );
    };

    // Unclustered point click handler.
    const handlePointClick = (
      e: MapLibreGL.MapMouseEvent & {
        features?: MapLibreGL.MapGeoJSONFeature[];
      },
    ) => {
      const feature = e.features?.[0];
      if (!onPointClick || !feature) return;
      const coordinates = (feature.geometry as GeoJSON.Point).coordinates.slice() as [
        number,
        number,
      ];

      // Handle world copies.
      while (Math.abs(e.lngLat.lng - coordinates[0]) > 180) {
        coordinates[0] += e.lngLat.lng > coordinates[0] ? 360 : -360;
      }

      onPointClick(feature as unknown as GeoJSON.Feature<GeoJSON.Point, P>, coordinates);
    };

    // Cursor style handlers.
    const handleMouseEnterCluster = () => {
      map.getCanvas().style.cursor = "pointer";
    };
    const handleMouseLeaveCluster = () => {
      map.getCanvas().style.cursor = "";
    };
    const handleMouseEnterPoint = () => {
      if (onPointClick) {
        map.getCanvas().style.cursor = "pointer";
      }
    };
    const handleMouseLeavePoint = () => {
      map.getCanvas().style.cursor = "";
    };

    map.on("click", clusterLayerId, handleClusterClick);
    map.on("click", unclusteredLayerId, handlePointClick);
    map.on("mouseenter", clusterLayerId, handleMouseEnterCluster);
    map.on("mouseleave", clusterLayerId, handleMouseLeaveCluster);
    map.on("mouseenter", unclusteredLayerId, handleMouseEnterPoint);
    map.on("mouseleave", unclusteredLayerId, handleMouseLeavePoint);

    return () => {
      map.off("click", clusterLayerId, handleClusterClick);
      map.off("click", unclusteredLayerId, handlePointClick);
      map.off("mouseenter", clusterLayerId, handleMouseEnterCluster);
      map.off("mouseleave", clusterLayerId, handleMouseLeaveCluster);
      map.off("mouseenter", unclusteredLayerId, handleMouseEnterPoint);
      map.off("mouseleave", unclusteredLayerId, handleMouseLeavePoint);
    };
  }, [isLoaded, map, clusterLayerId, unclusteredLayerId, onPointClick]);

  // The circles live in WebGL, so the keyboard list is read back from what the
  // map has drawn, each time it settles (camera moved, data or style loaded).
  const [rendered, setRendered] = useState<RenderedEntry[]>([]);
  const listRef = useRef<HTMLDivElement>(null);
  const focusedKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (!isLoaded || !map) return;

    const refresh = () => {
      if (!map.getLayer(clusterLayerId)) return;
      // Remember the focused entry: a zoom replaces the buttons under it.
      const active = document.activeElement as HTMLElement | null;
      focusedKeyRef.current = listRef.current?.contains(active)
        ? (active?.dataset.key ?? null)
        : null;
      setRendered(
        readRenderedEntries(
          map.queryRenderedFeatures({ layers: [clusterLayerId, unclusteredLayerId] }),
        ),
      );
    };

    map.on("idle", refresh);
    refresh();
    return () => {
      map.off("idle", refresh);
    };
  }, [isLoaded, map, clusterLayerId, unclusteredLayerId]);

  // Focus never falls to the page when the focused feature is gone: it moves to
  // the first entry now in view, or to the map itself.
  useLayoutEffect(() => {
    const key = focusedKeyRef.current;
    focusedKeyRef.current = null;
    // Only when focus actually fell to the page. Focus the user (or a click
    // handler that opened a panel) moved somewhere else is left alone.
    const active = document.activeElement;
    if (!key || !map || (active && active !== document.body)) return;
    const buttons = [...(listRef.current?.querySelectorAll("button") ?? [])];
    const next = buttons.find((button) => button.dataset.key === key) ?? buttons[0];
    (next ?? map.getCanvas()).focus();
  }, [map, rendered]);

  if (!map) return null;

  const entries: MapKeyboardEntry[] = [];
  let pointIndex = 0;
  for (const { key, coordinates, feature, cluster } of rendered) {
    if (cluster) {
      entries.push({
        key,
        position: coordinates,
        label:
          clusterLabel?.({ ...cluster, coordinates }) ?? `Cluster of ${cluster.pointCount} points`,
        onActivate: () => void activateCluster(cluster.clusterId, coordinates, cluster.pointCount),
      });
    } else if (onPointClick) {
      const point = feature as unknown as GeoJSON.Feature<GeoJSON.Point, P>;
      const index = pointIndex++;
      entries.push({
        key,
        position: coordinates,
        label:
          pointLabel?.(point, index) ??
          `Point ${feature.id ?? feature.properties?.id ?? index + 1}`,
        onActivate: () => onPointClick(point, coordinates),
      });
    }
  }

  return (
    <MapKeyboardList
      entries={entries}
      map={map}
      ref={listRef}
      slot="map-cluster-layer-keyboard-list"
    />
  );
}
