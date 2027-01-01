"use client";

import * as React from "react";
import { isMotionAtFloor, readMotionFactor } from "../../lib/use-scroll-progress";
import "./reveal-on-enter.css";

/** Elements RevealOnEnter may render as. */
export type RevealOnEnterElement =
  | "div"
  | "section"
  | "article"
  | "aside"
  | "header"
  | "footer"
  | "ul"
  | "ol"
  | "li";

export interface RevealOnEnterProps extends React.HTMLAttributes<HTMLElement> {
  /** The element to render. Default `div`. */
  as?: RevealOnEnterElement;
  /** Reveal each direct child in turn (60 ms × `--motion-factor` apart) instead of the whole. */
  stagger?: boolean;
  /**
   * Called once, the first time any part of the element is on screen — the seam for work that
   * should wait until the content is seen (preload an engine, start a query). It does not depend
   * on the animation: it also fires under reduced motion, and shortly after mount for content
   * that is already on screen. Without `IntersectionObserver` it fires on mount.
   */
  onEnter?: () => void;
}

type RevealPhase = "idle" | "hidden" | "shown";

/**
 * Fades and lifts its content in the first time it scrolls into view — once, never re-hiding.
 * Content is never hidden from a reader or a crawler: the server HTML is fully visible, and the
 * hidden state is applied only after hydration, only when the motion gate is open, only when
 * `IntersectionObserver` exists, and only for content that is not already on screen.
 */
export const RevealOnEnter = React.forwardRef<HTMLElement, RevealOnEnterProps>(
  ({ as: Comp = "div", stagger = false, onEnter, ...props }, ref) => {
    const innerRef = React.useRef<HTMLElement>(null);
    React.useImperativeHandle(ref, () => innerRef.current as HTMLElement, []);
    const [phase, setPhase] = React.useState<RevealPhase>("idle");

    const enteredRef = React.useRef(false);
    const onEnterRef = React.useRef(onEnter);
    React.useEffect(() => {
      onEnterRef.current = onEnter;
    });

    React.useEffect(() => {
      const el = innerRef.current;
      if (!el || enteredRef.current) return; // once: never re-hide, never call `onEnter` again
      const enter = () => {
        if (enteredRef.current) return;
        enteredRef.current = true;
        onEnterRef.current?.();
      };
      if (typeof IntersectionObserver === "undefined") {
        enter();
        return;
      }
      const rect = el.getBoundingClientRect();
      const onScreen = rect.top < window.innerHeight && rect.bottom > 0;
      // Content already seen, or a reader who asked for reduced motion, is never hidden; the
      // observer still runs so `onEnter` fires.
      const animates = !onScreen && !isMotionAtFloor(readMotionFactor(el));
      if (animates) {
        if (stagger) {
          Array.from(el.children).forEach((child, index) => {
            (child as HTMLElement).style.setProperty("--reveal-index", String(index));
          });
        }
        setPhase("hidden");
      }
      const observer = new IntersectionObserver((entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        observer.disconnect();
        setPhase((current) => (current === "hidden" ? "shown" : current));
        enter();
      });
      observer.observe(el);
      return () => observer.disconnect();
    }, [stagger]);

    // Every `as` option is a block element with the same attribute surface; typing the tag as
    // `div` keeps JSX (and its `data-slot` declaration) without a per-tag ref union.
    const Tag = Comp as "div";
    return (
      <Tag
        ref={innerRef as React.Ref<HTMLDivElement>}
        data-slot="reveal-on-enter"
        data-reveal={phase === "idle" ? undefined : phase}
        data-stagger={stagger ? "" : undefined}
        {...props}
      />
    );
  },
);
RevealOnEnter.displayName = "RevealOnEnter";
