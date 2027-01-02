"use client";

import { animate } from "motion/react";
import { useReducedMotion } from "./use-reduced-motion";
import { useCallback, useEffect, useRef, useState } from "react";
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
   * Signature of ALL rows, whatever the window shows. Tells a pan apart from new
   * data that arrives together with a moved window (a sliding live window).
   */
  dataSignature?: string;
  /**
   * The y-domains over ALL rows. A chart that has shown every row keeps this
   * axis while it is zoomed, so no pan can leave the plot. Default `targetByAxis`.
   */
  allRowsByAxis?: Record<string, YDomain>;
}

export interface AnimatedYDomains {
  /** The domains to draw at this frame. */
  animatedByAxis: Record<string, YDomain>;
  /** The domains the axes come to rest on: the same, except while a tween runs. */
  restingByAxis: Record<string, YDomain>;
}

export function useAnimatedYDomains(options: UseAnimatedYDomainsOptions): Record<string, YDomain> {
  return useAnimatedYDomainState(options).animatedByAxis;
}

/** {@link useAnimatedYDomains}, with the domains the running tween is heading for. */
export function useAnimatedYDomainState({
  enabled,
  durationMs,
  chartPhase,
  skeletonByAxis,
  targetByAxis: visibleByAxis,
  onSettled,
  tweenOnTargetChange = false,
  hiddenKeysSignature = "",
  windowSignature = "",
  dataSignature = "",
  allRowsByAxis,
}: UseAnimatedYDomainsOptions): AnimatedYDomains {
  // One reduced-motion source (RM-189): the tokens hook — the person's own
  // motion setting wins over the OS.
  const reducedMotion = useReducedMotion();
  const isTargetPhase =
    chartPhase === "exitingReady" ||
    chartPhase === "gridTweenReady" ||
    chartPhase === "revealing" ||
    chartPhase === "ready";
  // Which rows the axis fits while a window holds it still: the first window a
  // chart was shown with, or all rows from the moment it was shown without one.
  // Loading starts over.
  const fitsAllRowsRef = useRef(false);
  if (!isTargetPhase) {
    fitsAllRowsRef.current = false;
  } else if (windowSignature === "") {
    fitsAllRowsRef.current = true;
  }
  const targetByAxis =
    allRowsByAxis && fitsAllRowsRef.current && windowSignature !== "" && !tweenOnTargetChange
      ? allRowsByAxis
      : visibleByAxis;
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
  const [restingByAxis, setRestingByAxis] = useState(destinationByAxis);
  const restOn = useCallback(
    (domains: Record<string, YDomain>) =>
      setRestingByAxis((prev) => (domainsEqual(prev, domains) ? prev : domains)),
    [],
  );
  const animatedRef = useRef(animatedByAxis);
  const prevPhaseRef = useRef(chartPhase);
  const onSettledRef = useRef(onSettled);
  onSettledRef.current = onSettled;
  // The one running tween. Held here, not stopped by effect cleanups: a cleanup
  // also runs when an unrelated dependency changes, which would strand the axis
  // halfway.
  const controlRef = useRef<ReturnType<typeof tweenDomains>>(undefined);
  const targetSignature = JSON.stringify(targetByAxis);
  const targetSignatureRef = useRef(targetSignature);
  targetSignatureRef.current = targetSignature;
  // The last target the axis was sent to. A held pan does not count, so the axis
  // still moves when a later target equals one it was held back from.
  const appliedRef = useRef(isTargetPhase ? targetSignature : "");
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

    appliedRef.current = isTargetPhase ? targetSignatureRef.current : "";

    const settle = () => {
      onSettledRef.current?.();
    };
    const snapTo = (domains: Record<string, YDomain>) => {
      restOn(domains);
      snapDomains(domains, setAnimatedByAxis, animatedRef);
    };

    // Keep grid spacing frozen while the series exits the viewport.
    if (chartPhase === "exiting") {
      snapTo(skeletonRef.current);
      return;
    }
    if (chartPhase === "exitingReady") {
      snapTo(targetRef.current);
      return;
    }
    if (chartPhase === "loading") {
      snapTo(skeletonRef.current);
      return;
    }
    if (chartPhase === "revealing" || chartPhase === "ready") {
      snapTo(targetRef.current);
      return;
    }

    if (!isYDomainTweenPhase(chartPhase)) {
      return;
    }

    restOn(destinationRef.current);
    controlRef.current = tweenDomains({
      destination: destinationRef.current,
      durationMs,
      enabled,
      reducedMotion,
      animatedRef,
      setAnimatedByAxis,
      onSettled: settle,
    });
  }, [chartPhase, durationMs, enabled, isTargetPhase, reducedMotion, restOn]);

  // One effect for every reason the target can move while the axis already shows
  // real data: a legend toggle (RM-118), new `data` (#672) and, opted in, a brush.
  // Kept as ONE so a toggle and a data change in the same commit start one tween,
  // not two that overwrite each other.
  //
  // It also runs during the entrance, so a change that lands there does not wait
  // for the reveal to finish. Not during `"gridTweenReady"`: that phase ends when
  // ITS tween ends, and data arriving faster than that would restart it forever.
  // The next phase snaps to the latest target.
  const isLiveDomainPhase = chartPhase === "ready" || chartPhase === "revealing";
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
    if (appliedRef.current === targetSignature) {
      return;
    }
    // Under a window the axis holds still unless there is a reason to move it:
    // a toggled series, new rows, or a target that changed in the same window.
    const changedInPlace = seen.window === windowSignature && seen.target !== targetSignature;
    const hasReason =
      seen.hidden !== hiddenKeysSignature || seen.data !== dataSignature || changedInPlace;
    if (windowSignature !== "" && !tweenOnTargetChange && !hasReason) {
      return;
    }

    appliedRef.current = targetSignature;
    controlRef.current?.stop();
    restOn(targetRef.current);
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
    restOn,
    targetSignature,
    tweenOnTargetChange,
    windowSignature,
  ]);

  return { animatedByAxis, restingByAxis };
}
