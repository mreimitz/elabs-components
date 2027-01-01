import type { CSSProperties } from "react";
import { useThemeScope } from "@elabs-ai/components-tokens";
import { useProvidedDirection } from "../components/locale-provider/locale-provider";

/**
 * Props for an element that portals to `<body>`. Opened inside a region-scoped
 * `ThemeProvider`, the element leaves the region's DOM and with it the region's
 * tokens, so it carries the region's theme attributes, `tokenOverrides` and
 * direction itself. It stays on `<body>`, where no ancestor can clip it, stack
 * over it or hide it from assistive technology. The caller's props win.
 *
 * Outside a scoped region this returns `props` untouched.
 */
export function useThemeScopeProps<P extends { style?: CSSProperties }>(props: P): P {
  const scope = useThemeScope();
  const dir = useProvidedDirection();
  if (!scope) return props;
  return {
    ...scope,
    ...(dir ? { dir } : null),
    ...props,
    style: { ...scope.style, ...props.style },
  };
}
