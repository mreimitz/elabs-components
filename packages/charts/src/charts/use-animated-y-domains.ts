"use client";

import { animate } from "motion/react";
import { useReducedMotion } from "@elabs-ai/components-tokens";
import { useEffect, useRef, useState } from "react";
import type { ChartPhase } from "./chart-phase";
import { LINE_LOADING_PULSE_EASE } from "./line-loading-timing";
import {
  domainsEqual,
  isYDomainTweenPhase,
  resolveAnimatedYDestinationDomains,
  shouldTweenYDomain,
  type YDomain,
} from "./y-domain-utils";

function lerpDomain(from: YDomain, to: YDomain, progress: number): YDomain {
  return [from[0] + (to[0] - from[0]) * progress, from[1] + (to[1] - from[1]) * progress];
}

function snapDomains(
  domains: Record<string, YDomain>,
  setAnimatedByAxis: (domains: Record<string, YDomain>) => void,
  animatedRef: { current: Record<string, YDomain> },
) {
  if (domainsEqual(animatedRef.current, domains)) {
    return;
  }
  setAnimatedByAxis(domains);
  animatedRef.current = domains;
}

function tweenDomains({
  destination,
  durationMs,
  enabled,
  reducedMotion,
  animatedRef,
  setAnimatedByAxis,
  onSettled,
}: {
  destination: Record<string, YDomain>;
  durationMs: number;
  enabled: boolean;
  reducedMotion: boolean;
  animatedRef: { current: Record<string, YDomain> };
  setAnimatedByAxis: (domains: Record<string, YDomain>) => void;
  onSettled?: () => void;
}) {
  if (domainsEqual(animatedRef.current, destination)) {
    onSettled?.();
    return;
  }

  if (!enabled || reducedMotion) {
    snapDomains(destination, setAnimatedByAxis, animatedRef);
    onSettled?.();
    return;
  }

  const axisIds = Object.keys(destination);
  const fromSnapshot = animatedRef.current;

  let needsTween = false;
  for (const axisId of axisIds) {
    const from = fromSnapshot[axisId] ?? destination[axisId] ?? ([0, 100] as YDomain);
    const to = destination[axisId] ?? from;
    if (shouldTweenYDomain(from, to)) {
      needsTween = true;
      break;
    }
  }

  if (!needsTween) {
    snapDomains(destination, setAnimatedByAxis, animatedRef);
    onSettled?.();
    return;
  }

  const fromByAxis: Record<string, YDomain> = {};
  for (const axisId of axisIds) {
    fromByAxis[axisId] = fromSnapshot[axisId] ?? destination[axisId] ?? [0, 100];
  }

  const control = animate(0, 1, {
    duration: durationMs / 1000,
    ease: [...LINE_LOADING_PULSE_EASE],
    onUpdate: (progress) => {
      const next: Record<string, YDomain> = {};
      for (const axisId of axisIds) {
        const from = fromByAxis[axisId] ?? destination[axisId] ?? ([0, 100] as YDomain);
        const to = destination[axisId] ?? from;
        next[axisId] = shouldTweenYDomain(from, to) ? lerpDomain(from, to, progress) : to;
      }
      animatedRef.current = next;
      setAnimatedByAxis(next);
    },
    onComplete: () => {
      snapDomains(destination, setAnimatedByAxis, animatedRef);
      onSettled?.();
    },
  });

  return control;
}

export interface UseAnimatedYDomainsOptions {
  enabled: boolean;
  durationMs: number;
  chartPhase: ChartPhase;
  skeletonByAxis: Record<string, YDomain>;
  targetByAxis: Record<string, YDomain>;
  onSettled?: () => void;
  /**
   * Whether a pan or zoom of the visible x window moves the y-domain. Default
   * `false`: the axis holds still under a moving window. New data and legend
   * toggles always move it (#672).
   */
  tweenOnTargetChange?: boolean;
  /**
   * A stable signature of the container legend's toggled-off series keys
   * (RM-118), `""` when nothing is hidden. A change always moves the domain,
   * also while the window is held still.
   */
  hiddenKeysSignature?: string;
  /** Signature of the visible x window, `""` without one. Tells a pan from new data. */
  windowSignature?: string;
  /**
   * Signature of the y-domains over ALL rows. Tells a pan apart from new data
   * that arrives together with a moved window (a sliding live window).
   */
  dataSignature?: string;
}

export function useAnimatedYDomains({
  enabled,
  durationMs,
  chartPhase,
  skeletonByAxis,
  targetByAxis,
  onSettled,
  tweenOnTargetChange = false,
  hiddenKeysSignature = "",
  windowSignature = "",
  dataSignature = "",
}: UseAnimatedYDomainsOptions): Record<string, YDomain> {
  // One reduced-motion source (RM-189): the tokens hook — the person's own
  // motion setting wins over the OS.
  const reducedMotion = useReducedMotion();
  const destinationByAxis = resolveAnimatedYDestinationDomains(
    chartPhase,
    skeletonByAxis,
    targetByAxis,
  );
  const destinationRef = useRef(destinationByAxis);
  destinationRef.current = destinationByAxis;
  const skeletonRef = useRef(skeletonByAxis);
  skeletonRef.current = skeletonByAxis;
  const targetRef = useRef(targetByAxis);
  targetRef.current = targetByAxis;

  const [animatedByAxis, setAnimatedByAxis] = useState(destinationByAxis);
  const animatedRef = useRef(animatedByAxis);
  const prevPhaseRef = useRef(chartPhase);
  const onSettledRef = useRef(onSettled);
  onSettledRef.current = onSettled;
  // The one running tween. Held here, not stopped by effect cleanups: a cleanup
  // also runs when an unrelated dependency changes, which would strand the axis
  // halfway.
  const controlRef = useRef<ReturnType<typeof tweenDomains>>(undefined);
  useEffect(() => () => controlRef.current?.stop(), []);

  useEffect(() => {
    animatedRef.current = animatedByAxis;
  }, [animatedByAxis]);

  useEffect(() => {
    if (prevPhaseRef.current === chartPhase) {
      return;
    }
    prevPhaseRef.current = chartPhase;
    // The phase decides the domain from here; a tween still running from before
    // it would overwrite the snap below.
    controlRef.current?.stop();
    controlRef.current = undefined;

    const settle = () => {
      onSettledRef.current?.();
    };

    // Keep grid spacing frozen while the series exits the viewport.
    if (chartPhase === "exiting") {
      snapDomains(skeletonRef.current, setAnimatedByAxis, animatedRef);
      return;
    }
    if (chartPhase === "exitingReady") {
      snapDomains(targetRef.current, setAnimatedByAxis, animatedRef);
      return;
    }
    if (chartPhase === "loading") {
      snapDomains(skeletonRef.current, setAnimatedByAxis, animatedRef);
      return;
    }
    if (chartPhase === "revealing" || chartPhase === "ready") {
      snapDomains(targetRef.current, setAnimatedByAxis, animatedRef);
      return;
    }

    if (!isYDomainTweenPhase(chartPhase)) {
      return;
    }

    controlRef.current = tweenDomains({
      destination: destinationRef.current,
      durationMs,
      enabled,
      reducedMotion,
      animatedRef,
      setAnimatedByAxis,
      onSettled: settle,
    });
  }, [chartPhase, durationMs, enabled, reducedMotion]);

  // One effect for every reason the target can move while the axis already shows
  // real data: a legend toggle (RM-118), new `data` (#672) and, opted in, a brush.
  // Kept as ONE so a toggle and a data change in the same commit start one tween,
  // not two that overwrite each other.
  //
  // It runs in every phase that renders `targetByAxis`, not only `"ready"`: a
  // change that lands during the entrance would otherwise be recorded as seen
  // and leave the axis stale until the reveal finishes.
  const isLiveDomainPhase =
    chartPhase === "ready" || chartPhase === "revealing" || chartPhase === "gridTweenReady";
  const targetSignature = JSON.stringify(targetByAxis);
  const seenRef = useRef({
    data: dataSignature,
    hidden: hiddenKeysSignature,
    target: targetSignature,
    window: windowSignature,
  });

  useEffect(() => {
    const seen = seenRef.current;
    seenRef.current = {
      data: dataSignature,
      hidden: hiddenKeysSignature,
      target: targetSignature,
      window: windowSignature,
    };
    if (!isLiveDomainPhase) {
      return;
    }
    const hiddenChanged = seen.hidden !== hiddenKeysSignature;
    if (seen.target === targetSignature && !hiddenChanged) {
      return;
    }
    const onlyWindowMoved = seen.window !== windowSignature && seen.data === dataSignature;
    if (onlyWindowMoved && !hiddenChanged && !tweenOnTargetChange) {
      return;
    }

    controlRef.current?.stop();
    controlRef.current = tweenDomains({
      destination: targetRef.current,
      durationMs,
      enabled,
      reducedMotion,
      animatedRef,
      setAnimatedByAxis,
      onSettled: () => onSettledRef.current?.(),
    });
  }, [
    dataSignature,
    durationMs,
    enabled,
    hiddenKeysSignature,
    isLiveDomainPhase,
    reducedMotion,
    targetSignature,
    tweenOnTargetChange,
    windowSignature,
  ]);

  return animatedByAxis;
}
