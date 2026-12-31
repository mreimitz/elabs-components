/**
 * React Flow's own stylesheet, scoped to the canvases that need it (issue 539).
 * `@elabs-ai/components-flow` asks its consumer to load it: without it `.react-flow__node` loses
 * `position: absolute` and the background layer swallows pointer events. Wrap the dynamic
 * `import()` of anything that renders a `CanvasShell` or `ProcessMap` in `withFlowStyles`; it
 * resolves only once the stylesheet has loaded, so a canvas never paints unstyled.
 */
export function withFlowStyles<T>(load: Promise<T>): Promise<T> {
  return Promise.all([load, import("./flow-styles.css")]).then(([loaded]) => loaded);
}
