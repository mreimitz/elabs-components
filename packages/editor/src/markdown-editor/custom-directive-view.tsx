"use client";

/**
 * The host for an app's own directive view (`directiveViews`, #669): hands the
 * view its {@link DirectiveViewProps} and settles who gets which event, so the
 * view's controls work by mouse and keyboard and the editor keeps its own keys.
 */
import { useNodeViewContext } from "@prosemirror-adapter/react";
import type { MilkdownPlugin } from "@milkdown/kit/ctx";
import { NodeSelection, Plugin } from "@milkdown/kit/prose/state";
import { $prose } from "@milkdown/kit/utils";
import {
  createContext,
  useContext,
  useLayoutEffect,
  useRef,
  type ComponentType,
  type KeyboardEvent,
  type ReactNode,
} from "react";

import { sameAttributes } from "./directive-source";

/** What a custom directive view receives. */
export interface DirectiveViewProps {
  /** Directive name, e.g. `"kpi"` for `::kpi`. */
  name: string;
  /** The directive's attributes (`{key="value"}`), strings only. */
  attributes: Record<string, string>;
  /** Verbatim `[label]` text, if the directive has one. */
  label?: string;
  /**
   * The editable content of a container directive (`:::name`); `undefined` for a
   * leaf (`::name`). Always render it for a container, exactly once.
   */
  children?: ReactNode;
  /**
   * Replace the directive's attributes; spread `attributes` to keep the others.
   * Only this directive's text changes. Does nothing while the editor is read-only.
   */
  updateAttributes: (next: Record<string, string>) => void;
  /** The editor is read-only: show the directive without its controls. */
  readOnly: boolean;
}

/** Custom directive views by directive name. */
export type DirectiveViews = Record<string, ComponentType<DirectiveViewProps>>;

/** The app's views, read live so a new object never rebuilds the editor. */
export const DirectiveViewsContext = createContext<DirectiveViews | undefined>(undefined);

export function useDirectiveView(name: string): ComponentType<DirectiveViewProps> | undefined {
  const views = useContext(DirectiveViewsContext);
  return views && Object.hasOwn(views, name) ? views[name] : undefined;
}

const VIEW_ATTR = "data-directive-view";
/** Set by @prosemirror-adapter on the element that holds a node's editable content. */
const CONTENT_ATTR = "data-node-view-content";
const CONTROL =
  'a[href],button,input,select,textarea,summary,[contenteditable="true"],[contenteditable=""],[tabindex]';
const TEXT_CONTROL = 'input,textarea,select,[contenteditable="true"],[contenteditable=""]';

/** The view host `element` belongs to; `null` inside editable content or elsewhere. */
function viewHostOf(element: Element): Element | null {
  const boundary = element.closest(`[${VIEW_ATTR}],[${CONTENT_ATTR}]`);
  return boundary?.hasAttribute(VIEW_ATTR) ? boundary : null;
}

function isUndoRedo(event: Event): boolean {
  if (!(event instanceof window.KeyboardEvent) || !(event.metaKey || event.ctrlKey)) return false;
  return /^[zy]$/i.test(event.key);
}

/**
 * True when an event belongs to a control of a custom view, so ProseMirror must
 * leave it alone (Backspace on a focused button would delete the directive).
 * Undo and redo still reach the editor, except from a text field with its own.
 */
export function isCustomViewControlEvent(event: Event): boolean {
  const { target } = event;
  if (!(target instanceof Element)) return false;
  const host = viewHostOf(target);
  const control = target.closest(CONTROL);
  if (!host || !control || !host.contains(control)) return false;
  return !isUndoRedo(event) || control.matches(TEXT_CONTROL);
}

/**
 * Keep the caret out of a container view's own markup: everything beside the
 * editable content is marked non-editable, or typing there would alter DOM that
 * React owns. An element with its own `contentEditable` is respected.
 */
function lockChrome(host: Element, content: Element): void {
  for (let el = content.parentElement; el; el = el.parentElement) {
    for (const child of el.children) {
      if (!child.contains(content) && !child.hasAttribute("contenteditable")) {
        child.setAttribute("contenteditable", "false");
      }
    }
    if (el === host) return;
  }
}

export interface CustomDirectiveViewProps {
  view: ComponentType<DirectiveViewProps>;
  /** The editable body of a container directive. */
  children?: ReactNode;
}

export function CustomDirectiveView({ view: View, children }: CustomDirectiveViewProps) {
  const { node, view, getPos, setAttrs, selected } = useNodeViewContext();
  const hostRef = useRef<HTMLDivElement>(null);
  const name = String(node.attrs.name);
  const attributes = (node.attrs.attributes ?? {}) as Record<string, string>;
  const container = !node.isLeaf;

  useLayoutEffect(() => {
    const host = hostRef.current;
    if (!host || !container) return;
    const lock = () => {
      const content = host.querySelector(`[${CONTENT_ATTR}]`);
      if (content) lockChrome(host, content);
    };
    lock();
    // The app's view re-renders on its own state too.
    const observer = new MutationObserver(lock);
    observer.observe(host, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [container]);

  // Escape hands the keyboard back to the editor, with the directive selected.
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== "Escape" || event.defaultPrevented) return;
    const target = event.target as Element;
    if (viewHostOf(target) !== event.currentTarget) return;
    const pos = getPos();
    if (pos == null) return;
    event.preventDefault();
    view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, pos)));
    view.focus();
  };

  return (
    <div
      ref={hostRef}
      className="brand-directive"
      data-directive-view=""
      data-selected={selected ? "" : undefined}
      {...{ [container ? "data-brand-directive" : "data-brand-leaf"]: name }}
      onKeyDown={onKeyDown}
    >
      <View
        name={name}
        attributes={attributes}
        label={(node.attrs.label as string | null) ?? undefined}
        readOnly={!view.editable}
        updateAttributes={(next) => {
          // Read the document, not this render: a view may call twice in a row.
          const pos = getPos();
          const current = pos == null ? null : view.state.doc.nodeAt(pos);
          if (!view.editable || !current) return;
          if (!sameAttributes(current.attrs.attributes, next)) setAttrs({ attributes: next });
        }}
      >
        {children}
      </View>
    </div>
  );
}

/** Enter on a selected custom view moves focus to its first control. */
export const enterCustomView = $prose(
  () =>
    new Plugin({
      props: {
        handleKeyDown: (view, event) => {
          if (event.key !== "Enter" || event.metaKey || event.ctrlKey || event.altKey) return false;
          const { selection } = view.state;
          if (!(selection instanceof NodeSelection)) return false;
          const dom = view.nodeDOM(selection.from);
          const host = dom instanceof Element ? dom.querySelector(`[${VIEW_ATTR}]`) : null;
          const control = [...(host?.querySelectorAll<HTMLElement>(CONTROL) ?? [])].find(
            (el) => viewHostOf(el) === host && el.tabIndex >= 0 && !el.matches(":disabled"),
          );
          if (!control) return false;
          event.preventDefault();
          control.focus();
          return true;
        },
      },
    }),
) as unknown as MilkdownPlugin;
