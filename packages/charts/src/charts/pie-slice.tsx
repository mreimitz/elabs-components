"use client";

import { SELECTION_EXCLUDED_OPACITY } from "./chart-opacity";
import { motion, type Transition, useSpring, useTransform } from "motion/react";
import { REDUCED_MOTION_ENTER_TRANSITION } from "./animation";
import { useStillEntrance } from "./use-still-entrance";
import { memo, useEffect } from "react";
import { useActivateDatapoint } from "./chart-datapoint-layer";
import { pieCssVars, pieDatapointTarget, usePieHover, usePieStable } from "./pie-context";
import { useEnterComplete } from "./use-enter-complete";
import { useMountProgress } from "./use-mount-progress";
import {
  ChartSelectionMark,
  hasActiveSelection,
  resolveMarkPaint,
  useChartSelection,
} from "./chart-selection";
import { generateArcPath } from "./pie-ring-engine";

// Calculate the translation offset for a slice to "pop out" along its radial axis
function getSliceOffset(
  startAngle: number,
  endAngle: number,
  distance: number,
): { x: number; y: number } {
  // Calculate the midpoint angle of the slice
  const midAngle = (startAngle + endAngle) / 2;
  // In d3-shape, 0 radians is at 12 o'clock, angles increase clockwise
  // So the outward direction is: x = sin(angle), y = -cos(angle)
  return {
    x: Math.sin(midAngle) * distance,
    y: -Math.cos(midAngle) * distance,
  };
}

/**
 * A slice's entrance delay + transition (#549). The sweep is a JS
 * (`useMountProgress`) animation the CSS `--motion-factor` gate never reaches,
 * so reduced motion is a BRANCH here, as in `FunnelChart`/`Gauge`: no
 * `(0.1 + index * 0.08)s` stagger and a zero-length sweep, never a merely
 * shorter one. `prefersReducedMotion` is also handed back so the caller can
 * skip the entrance branch's own first render (below) rather than mount into
 * it and switch a render later — Chrome drops a `motion.path`'s `style`
 * updates (the hover glow, #keyboard-tooltip-pie) across that branch switch
 * when it lands inside the same animation frame the component mounted in,
 * which a zero-delay/zero-duration entrance always does.
 */
function useSliceEnter(
  index: number,
  enterStaggerScale: number,
  enterTransition: Transition | undefined,
): { delay: number; transition: Transition | undefined; prefersReducedMotion: boolean } {
  // One reduced-motion source (RM-189): the person's own motion setting, else
  // the OS. Latched (`useStillEntrance`): switching reduced motion off again
  // never replays a sweep already shown.
  const prefersReducedMotion = useStillEntrance();
  return prefersReducedMotion
    ? { delay: 0, transition: REDUCED_MOTION_ENTER_TRANSITION, prefersReducedMotion }
    : {
        // RM-189: the scale spaces the slices; the lead-in is not a stagger.
        delay: 0.1 + index * 0.08 * enterStaggerScale,
        transition: enterTransition,
        prefersReducedMotion,
      };
}

/** Hover effect types */
export type PieSliceHoverEffect = "translate" | "grow" | "none";

export interface PieSliceProps {
  /** Index of the slice in the data array */
  index: number;
  /** Optional color override - falls back to data color or palette */
  color?: string;
  /** Optional fill override for patterns/gradients (e.g., "url(#patternId)") */
  fill?: string;
  /** Animate the slice on mount. Default: true */
  animate?: boolean;
  /** Show glow effect on hover. Default: true */
  showGlow?: boolean;
  /**
   * Hover effect type. Default: "translate"
   * - "translate": Slice moves outward along its radial axis
   * - "grow": Slice extends its outer radius (gets longer)
   * - "none": No hover animation
   */
  hoverEffect?: PieSliceHoverEffect;
  /** Distance in pixels for hover effect (translate distance or grow amount). Defaults to PieChart's hoverOffset */
  hoverOffset?: number;
  /** Additional CSS class */
  className?: string;
  /**
   * Per-slice outer radius override (px) — RM-030's `radiusKey`. Injected
   * automatically by `PieChart` via `cloneElement` when its `radiusKey` prop
   * is set; a `PieSlice` rendered standalone (or inside a chart with no
   * `radiusKey`) never receives it and falls back to the chart's uniform
   * `outerRadius` — today's behavior.
   */
  outerRadiusOverride?: number;
  /**
   * Paper-seam stroke (px) between this slice and its neighbors — RM-030's
   * `seams`. Injected automatically by `PieChart` via `cloneElement` when
   * its `seams` prop is > 0. Default: no stroke (today's behavior).
   */
  seams?: number;
  /** This slice is context around a highlighted one, so it rests dimmed. Default: false */
  dimmed?: boolean;
}

interface AnimatedSliceTranslateProps {
  index: number;
  innerRadius: number;
  outerRadius: number;
  startAngle: number;
  endAngle: number;
  cornerRadius: number;
  padAngle: number;
  fill: string;
  color: string;
  isHovered: boolean;
  isFaded: boolean;
  animationKey: number;
  showGlow: boolean;
  hoverOffset: number;
  /** Paper-seam stroke (px), RM-030. 0 = no stroke (today's behavior). */
  seams: number;
}

function AnimatedSliceTranslate({
  index,
  innerRadius,
  outerRadius,
  startAngle,
  endAngle,
  cornerRadius,
  padAngle,
  fill,
  color,
  isHovered,
  isFaded,
  animationKey,
  showGlow,
  hoverOffset,
  seams,
}: AnimatedSliceTranslateProps) {
  const { enterTransition, enterStaggerScale, animationKey: pieAnimationKey } = usePieStable();
  const {
    delay: animationDelay,
    transition: mountTransition,
    prefersReducedMotion,
  } = useSliceEnter(index, enterStaggerScale, enterTransition);
  const mountProgress = useMountProgress(mountTransition, animationDelay, pieAnimationKey);
  const mountComplete = useEnterComplete(mountProgress);
  // Reduced motion never renders the entrance branch below, not even for one
  // frame — see `useSliceEnter`'s note on the branch-switch losing the glow.
  const enterComplete = prefersReducedMotion || mountComplete;

  const animatedPath = useTransform(mountProgress, (mount) => {
    const currentEndAngle = startAngle + (endAngle - startAngle) * mount;
    if (currentEndAngle <= startAngle + 0.01) {
      return "";
    }
    return generateArcPath(
      innerRadius,
      outerRadius,
      startAngle,
      currentEndAngle,
      cornerRadius,
      padAngle,
    );
  });

  const offset = getSliceOffset(startAngle, endAngle, hoverOffset);
  const glowColor = color;
  const hitboxPath = generateArcPath(
    innerRadius,
    outerRadius,
    startAngle,
    endAngle,
    cornerRadius,
    padAngle,
  );
  // Paper-seam stroke (RM-030): only added when seams > 0, so a chart with no
  // `seams` prop renders paths with no stroke attributes at all — unchanged.
  const seamStroke = seams > 0 ? pieCssVars.background : undefined;
  const seamStrokeWidth = seams > 0 ? seams : undefined;

  if (enterComplete) {
    const shouldTranslate = isHovered;
    return (
      <motion.path
        animate={{
          opacity: isFaded ? 0.4 : 1,
          x: shouldTranslate ? offset.x : 0,
          y: shouldTranslate ? offset.y : 0,
          filter: showGlow && isHovered ? `drop-shadow(0 0 12px ${glowColor})` : "none",
        }}
        initial={{ opacity: isFaded ? 0.4 : 1 }}
        d={hitboxPath}
        fill={fill}
        pointerEvents="none"
        stroke={seamStroke}
        strokeWidth={seamStrokeWidth}
        transition={{
          opacity: { duration: 0.15 },
          x: { type: "spring", stiffness: 400, damping: 25 },
          y: { type: "spring", stiffness: 400, damping: 25 },
          filter: { duration: 0 },
        }}
      />
    );
  }

  return (
    <motion.path
      animate={{
        opacity: isFaded ? 0.4 : 1,
        x: isHovered ? offset.x : 0,
        y: isHovered ? offset.y : 0,
        filter: showGlow && isHovered ? `drop-shadow(0 0 12px ${glowColor})` : "none",
      }}
      initial={{ opacity: isFaded ? 0.4 : 1 }}
      d={animatedPath}
      fill={fill}
      key={`slice-${animationKey}-${index}`}
      pointerEvents="none"
      stroke={seamStroke}
      strokeWidth={seamStrokeWidth}
      transition={{
        opacity: { duration: 0.15 },
        x: { type: "spring", stiffness: 400, damping: 25 },
        y: { type: "spring", stiffness: 400, damping: 25 },
        filter: { duration: 0 },
      }}
    />
  );
}

interface AnimatedSliceGrowProps {
  index: number;
  innerRadius: number;
  outerRadius: number;
  startAngle: number;
  endAngle: number;
  cornerRadius: number;
  padAngle: number;
  fill: string;
  color: string;
  isHovered: boolean;
  isFaded: boolean;
  animationKey: number;
  showGlow: boolean;
  hoverOffset: number;
  /** Paper-seam stroke (px), RM-030. 0 = no stroke (today's behavior). */
  seams: number;
}

function AnimatedSliceGrow({
  index,
  innerRadius,
  outerRadius,
  startAngle,
  endAngle,
  cornerRadius,
  padAngle,
  fill,
  color,
  isHovered,
  isFaded,
  animationKey,
  showGlow,
  hoverOffset,
  seams,
}: AnimatedSliceGrowProps) {
  const { enterTransition, enterStaggerScale, animationKey: pieAnimationKey } = usePieStable();
  const {
    delay: animationDelay,
    transition: mountTransition,
    prefersReducedMotion,
  } = useSliceEnter(index, enterStaggerScale, enterTransition);
  const mountProgress = useMountProgress(mountTransition, animationDelay, pieAnimationKey);
  const mountComplete = useEnterComplete(mountProgress);
  // Reduced motion never renders the entrance branch below, not even for one
  // frame — see `useSliceEnter`'s note on the branch-switch losing the glow.
  const enterComplete = prefersReducedMotion || mountComplete;

  const growSpring = useSpring(outerRadius, {
    stiffness: 400,
    damping: 25,
  });

  useEffect(() => {
    growSpring.set(isHovered ? outerRadius + hoverOffset : outerRadius);
  }, [isHovered, hoverOffset, outerRadius, growSpring]);

  const animatedPath = useTransform([mountProgress, growSpring], ([mount, currentOuterRadius]) => {
    const currentEndAngle = startAngle + (endAngle - startAngle) * (mount as number);
    if (currentEndAngle <= startAngle + 0.01) {
      return "";
    }
    return generateArcPath(
      innerRadius,
      currentOuterRadius as number,
      startAngle,
      currentEndAngle,
      cornerRadius,
      padAngle,
    );
  });

  const glowColor = color;
  const grownOuterRadius = isHovered ? outerRadius + hoverOffset : outerRadius;
  const grownPath = generateArcPath(
    innerRadius,
    grownOuterRadius,
    startAngle,
    endAngle,
    cornerRadius,
    padAngle,
  );
  // Paper-seam stroke (RM-030): only added when seams > 0, so a chart with no
  // `seams` prop renders paths with no stroke attributes at all — unchanged.
  const seamStroke = seams > 0 ? pieCssVars.background : undefined;
  const seamStrokeWidth = seams > 0 ? seams : undefined;

  if (enterComplete) {
    return (
      <motion.path
        animate={{
          opacity: isFaded ? 0.4 : 1,
          d: grownPath,
          filter: showGlow && isHovered ? `drop-shadow(0 0 12px ${glowColor})` : "none",
        }}
        initial={{ opacity: isFaded ? 0.4 : 1 }}
        d={grownPath}
        fill={fill}
        pointerEvents="none"
        stroke={seamStroke}
        strokeWidth={seamStrokeWidth}
        transition={{
          opacity: { duration: 0.15 },
          d: { type: "spring", stiffness: 400, damping: 25 },
          filter: { duration: 0 },
        }}
      />
    );
  }

  return (
    <motion.path
      animate={{
        opacity: isFaded ? 0.4 : 1,
        filter: showGlow && isHovered ? `drop-shadow(0 0 12px ${glowColor})` : "none",
      }}
      initial={{ opacity: isFaded ? 0.4 : 1 }}
      d={animatedPath}
      fill={fill}
      key={`slice-${animationKey}-${index}`}
      stroke={seamStroke}
      strokeWidth={seamStrokeWidth}
      pointerEvents="none"
      transition={{
        opacity: { duration: 0.15 },
        filter: { duration: 0 },
      }}
    />
  );
}

export const PieSlice = memo(function PieSlice({
  index,
  color: colorProp,
  fill: fillProp,
  animate = true,
  showGlow = true,
  hoverEffect = "translate",
  hoverOffset: hoverOffsetProp,
  outerRadiusOverride,
  seams = 0,
  dimmed = false,
}: PieSliceProps) {
  const {
    arcs,
    center,
    innerRadius,
    outerRadius,
    cornerRadius,
    hoverOffset: contextHoverOffset,
    animationKey,
    geometryScrubbing,
    scrubSlicePaths,
    getColor,
    getFill,
  } = usePieStable();
  const { hoveredIndex, setHoveredIndex } = usePieHover();
  const activateDatapoint = useActivateDatapoint();
  const selection = useChartSelection();

  // Use prop if provided, otherwise use context value
  const hoverOffset = hoverOffsetProp ?? contextHoverOffset;
  // radiusKey (#RM-030) — a slice never cloned with an override (no
  // `radiusKey` on the chart, or `PieSlice` used standalone) resolves to the
  // chart's uniform outerRadius, today's behavior.
  const resolvedOuterRadius = outerRadiusOverride ?? outerRadius;

  const arcData = arcs[index];
  if (!arcData) {
    return null;
  }

  // Pointer drill-down (#349). The hitbox path is already the slice's pointer
  // surface; the KEYBOARD path is the sibling ChartDatapointLayer, so nothing
  // inside this aria-hidden SVG ever becomes focusable.
  const onSliceClick = activateDatapoint
    ? (event: React.MouseEvent) =>
        activateDatapoint(
          pieDatapointTarget(arcData, { center, innerRadius, outerRadius: resolvedOuterRadius }),
          event,
        )
    : undefined;

  const color = colorProp || getColor(index);
  const fill = fillProp || getFill(index);

  if (geometryScrubbing) {
    const scrubPath = scrubSlicePaths?.[index];
    if (!scrubPath) {
      return null;
    }
    return <path d={scrubPath} fill={fill} pointerEvents="none" />;
  }

  const isHovered = hoveredIndex === index;
  const isFaded = hoveredIndex !== null && hoveredIndex !== index;

  // Calculate values for non-animated/static paths
  const offset = getSliceOffset(arcData.startAngle, arcData.endAngle, hoverOffset);

  // Generate the static hitbox path (uses the resolved — possibly radiusKey-
  // scaled — outer radius, so hover/click only trigger within the visible wedge)
  const hitboxPath = generateArcPath(
    innerRadius,
    resolvedOuterRadius,
    arcData.startAngle,
    arcData.endAngle,
    cornerRadius,
    arcData.padAngle,
  );

  // Generate the visible path for grow effect
  const grownOuterRadius = isHovered ? resolvedOuterRadius + hoverOffset : resolvedOuterRadius;
  const grownPath = generateArcPath(
    innerRadius,
    grownOuterRadius,
    arcData.startAngle,
    arcData.endAngle,
    cornerRadius,
    arcData.padAngle,
  );
  // Paper-seam stroke (RM-030): only added when seams > 0, so a chart with no
  // `seams` prop renders paths with no stroke attributes at all — unchanged.
  const seamStroke = seams > 0 ? pieCssVars.background : undefined;
  const seamStrokeWidth = seams > 0 ? seams : undefined;
  // Selection input (RM-073): unresolved → the node is returned untouched.
  // Painted ONCE, around the slice group below — the slice renderers must not
  // wrap again, or an excluded slice dims twice and nests its frame in a dim.
  const selectionPaint = resolveMarkPaint(selection, {
    category: arcData.data.label,
    datum: arcData.data as unknown as Record<string, unknown>,
  });
  // What the reader picks wins over what the author set apart, so no slice dims twice.
  const stepsBack =
    dimmed &&
    !hasActiveSelection(
      selection,
      arcs.map(({ data }) => ({
        category: data.label,
        datum: data as unknown as Record<string, unknown>,
      })),
    );
  const paintSelection = (node: React.ReactNode) =>
    selectionPaint["data-selection"] === undefined ? (
      node
    ) : (
      <ChartSelectionMark paint={selectionPaint} shape={<path d={hitboxPath} />}>
        {node}
      </ChartSelectionMark>
    );

  // Render animated slice based on effect type
  const renderAnimatedSlice = () => {
    if (hoverEffect === "grow") {
      return (
        <AnimatedSliceGrow
          animationKey={animationKey}
          color={color}
          cornerRadius={cornerRadius}
          endAngle={arcData.endAngle}
          fill={fill}
          hoverOffset={hoverOffset}
          index={index}
          innerRadius={innerRadius}
          isFaded={isFaded}
          isHovered={isHovered}
          outerRadius={resolvedOuterRadius}
          padAngle={arcData.padAngle}
          seams={seams}
          showGlow={showGlow}
          startAngle={arcData.startAngle}
        />
      );
    }

    // Default: translate effect (also covers "none" with hoverOffset=0)
    return (
      <AnimatedSliceTranslate
        animationKey={animationKey}
        color={color}
        cornerRadius={cornerRadius}
        endAngle={arcData.endAngle}
        fill={fill}
        hoverOffset={hoverEffect === "none" ? 0 : hoverOffset}
        index={index}
        innerRadius={innerRadius}
        isFaded={isFaded}
        isHovered={isHovered}
        outerRadius={resolvedOuterRadius}
        padAngle={arcData.padAngle}
        seams={seams}
        showGlow={showGlow}
        startAngle={arcData.startAngle}
      />
    );
  };

  // Render static (non-animated) slice
  const renderStaticSlice = () => {
    if (hoverEffect === "grow") {
      return (
        <motion.path
          animate={{
            opacity: isFaded ? 0.4 : 1,
            d: grownPath,
            filter: showGlow && isHovered ? `drop-shadow(0 0 12px ${color})` : "none",
          }}
          initial={{ opacity: isFaded ? 0.4 : 1 }}
          d={hitboxPath}
          fill={fill}
          pointerEvents="none"
          stroke={seamStroke}
          strokeWidth={seamStrokeWidth}
          transition={{
            opacity: { duration: 0.15 },
            d: { type: "spring", stiffness: 400, damping: 25 },
            filter: { duration: 0 },
          }}
        />
      );
    }

    // Default: translate effect
    const shouldTranslate = hoverEffect !== "none" && isHovered;
    const translateX = shouldTranslate ? offset.x : 0;
    const translateY = shouldTranslate ? offset.y : 0;

    return (
      <motion.path
        animate={{
          opacity: isFaded ? 0.4 : 1,
          x: translateX,
          y: translateY,
          filter: showGlow && isHovered ? `drop-shadow(0 0 12px ${color})` : "none",
        }}
        initial={{ opacity: isFaded ? 0.4 : 1 }}
        d={hitboxPath}
        fill={fill}
        pointerEvents="none"
        stroke={seamStroke}
        strokeWidth={seamStrokeWidth}
        transition={{
          opacity: { duration: 0.15 },
          x: { type: "spring", stiffness: 400, damping: 25 },
          y: { type: "spring", stiffness: 400, damping: 25 },
          filter: { duration: 0 },
        }}
      />
    );
  };

  return paintSelection(
    <g
      // Folded "Other" slice (RM-114 `groupSmall`, `pie-grouping.ts`) —
      // records which original categories this slice stands in for, so the
      // fold stays inspectable/testable. Unset on every ordinary slice.
      data-folded-categories={arcData.data.categories?.join(",") || undefined}
      opacity={stepsBack ? SELECTION_EXCLUDED_OPACITY : undefined}
      style={{ cursor: "pointer" }}
    >
      {/* Invisible hitbox - stays in place, handles hover events */}
      {/* SVG path used as hover hitbox for visualization; not keyboard-operable
          (hover-only affordance layered under the visible, non-interactive slice) */}
      <path
        d={hitboxPath}
        fill="transparent"
        onClick={onSliceClick}
        onMouseEnter={() => setHoveredIndex(index)}
        onMouseLeave={() => setHoveredIndex(null)}
      />

      {/* Visible slice - animates based on hover effect, no pointer events */}
      {animate ? renderAnimatedSlice() : renderStaticSlice()}
    </g>,
  );
});

PieSlice.displayName = "PieSlice";

export default PieSlice;
