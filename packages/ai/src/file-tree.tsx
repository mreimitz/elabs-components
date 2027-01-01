"use client";

import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
  fileIconFor,
  useLocale,
  useTreeKeyboard,
  type TreeNode,
} from "@elabs-ai/components-ui";
import { cn } from "@elabs-ai/components-ui/lib/cn";
import { cva, type VariantProps } from "class-variance-authority";
import type { LucideIcon } from "lucide-react";
import {
  ChevronRightIcon,
  DatabaseIcon,
  FileCode2Icon,
  FileIcon,
  FileTextIcon,
  FolderIcon,
  FolderOpenIcon,
  ImageIcon,
  TableIcon,
} from "lucide-react";
import type { FocusEvent, HTMLAttributes, KeyboardEvent, ReactNode } from "react";
import {
  createContext,
  forwardRef,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from "react";
import type { ContextAsset, ContextAssetType } from "./context-panel";

interface FileTreeContextType {
  expandedPaths: Set<string>;
  togglePath: (path: string) => void;
  selectedPath?: string;
  onSelect?: (path: string) => void;
  /** The one row in the page's tab order (roving tabindex). */
  tabStopPath?: string;
  /** Move the tab stop and DOM focus to a row. */
  focusPath: (path: string) => void;
  /** Called by every row on mount; the returned cleanup runs on unmount. */
  registerRow: () => () => void;
}

// Default noop for context default value
// oxlint-disable-next-line eslint(no-empty-function)
const noop = () => {};

const FileTreeContext = createContext<FileTreeContextType>({
  // oxlint-disable-next-line eslint-plugin-unicorn(no-new-builtin)
  expandedPaths: new Set(),
  focusPath: noop,
  registerRow: () => noop,
  togglePath: noop,
});

const ROW_SELECTOR = '[role="treeitem"][data-path]';

/** The row `target` IS (not merely sits inside), if it belongs to `tree` itself. */
function rowPathOf(target: EventTarget, tree: HTMLElement): string | undefined {
  if (!(target instanceof HTMLElement) || !target.matches(ROW_SELECTOR)) return undefined;
  return target.closest('[role="tree"]') === tree ? target.dataset.path : undefined;
}

interface FileTreeRows {
  nodes: TreeNode[];
  paths: string[];
}

/**
 * Describe the mounted rows as the `TreeNode[]` that ui's `useTreeKeyboard`
 * navigates. Rows are arbitrary JSX children, so the DOM is the only place
 * their order and nesting are known. Rows under a collapsed folder are left
 * out even while its exit animation still has them mounted.
 */
function readRows(
  container: HTMLElement,
  onRow: (path: string, element: HTMLElement) => void,
): FileTreeRows {
  const tree = container.closest('[role="tree"]');
  const rows: FileTreeRows = { nodes: [], paths: [] };
  const nodeByElement = new Map<Element, TreeNode>();
  for (const element of container.querySelectorAll<HTMLElement>(ROW_SELECTOR)) {
    const path = element.dataset.path;
    if (path === undefined || element.closest('[role="tree"]') !== tree) continue;
    if (element.parentElement?.closest('[role="treeitem"][aria-expanded="false"]')) continue;
    const node: TreeNode = {
      id: path,
      label: (element.getAttribute("aria-label") ?? element.textContent ?? "").trim(),
      hasChildren: element.hasAttribute("aria-expanded"),
    };
    const parentElement = element.parentElement?.closest(ROW_SELECTOR);
    const parent = parentElement ? nodeByElement.get(parentElement) : undefined;
    if (parent) (parent.children ??= []).push(node);
    else rows.nodes.push(node);
    nodeByElement.set(element, node);
    rows.paths.push(path);
    onRow(path, element);
  }
  return rows;
}

/**
 * Visual axis (#193, research 04 §4 ASSET-1): `code` (default, unchanged) is
 * the IDE source tree — mono + hard box; `document` is the produced-asset
 * look — sans body role, no box (section label + spacing separate it,
 * research 08), for trees of documents rather than source files.
 */
const fileTreeVariants = cva("", {
  variants: {
    variant: {
      code: "rounded-lg border bg-background font-mono text-body",
      document: "text-body",
    },
  },
  defaultVariants: { variant: "code" },
});

export type FileTreeVariant = NonNullable<VariantProps<typeof fileTreeVariants>["variant"]>;

export type FileTreeProps = Omit<HTMLAttributes<HTMLDivElement>, "onSelect"> &
  VariantProps<typeof fileTreeVariants> & {
    expanded?: Set<string>;
    defaultExpanded?: Set<string>;
    selectedPath?: string;
    onSelect?: (path: string) => void;
    onExpandedChange?: (expanded: Set<string>) => void;
  };

export const FileTree = forwardRef<HTMLDivElement, FileTreeProps>(function FileTree(
  {
    expanded: controlledExpanded,
    defaultExpanded = new Set(),
    selectedPath,
    onSelect,
    onExpandedChange,
    onKeyDown,
    onFocus,
    variant,
    className,
    children,
    ...props
  },
  ref,
) {
  const [internalExpanded, setInternalExpanded] = useState(defaultExpanded);
  const expandedPaths = controlledExpanded ?? internalExpanded;

  const handleExpandedChange = useCallback(
    (next: Set<string>) => {
      setInternalExpanded(next);
      onExpandedChange?.(next);
    },
    [onExpandedChange],
  );

  const togglePath = useCallback(
    (path: string) => {
      const newExpanded = new Set(expandedPaths);
      if (newExpanded.has(path)) {
        newExpanded.delete(path);
      } else {
        newExpanded.add(path);
      }
      handleExpandedChange(newExpanded);
    },
    [expandedPaths, handleExpandedChange],
  );

  const rowsRef = useRef<HTMLDivElement>(null);
  const registeredPathsRef = useRef<string[]>([]);
  const [rows, setRows] = useState<FileTreeRows>({ nodes: [], paths: [] });
  const selectedPaths = useMemo(
    () => new Set(selectedPath === undefined ? [] : [selectedPath]),
    [selectedPath],
  );
  const handleSelectionChange = useCallback(
    (paths: Set<string>) => {
      for (const path of paths) onSelect?.(path);
    },
    [onSelect],
  );

  const {
    activeId,
    setActiveId: focusPath,
    registerNodeRef,
    onKeyDown: handleTreeKeyDown,
  } = useTreeKeyboard({
    nodes: rows.nodes,
    expandedIds: expandedPaths,
    onExpandedChange: handleExpandedChange,
    selectionMode: "single",
    selectedIds: selectedPaths,
    onSelectionChange: handleSelectionChange,
  });

  const syncRows = useCallback(() => {
    if (!rowsRef.current) return;
    for (const path of registeredPathsRef.current) registerNodeRef(path, null);
    const next = readRows(rowsRef.current, registerNodeRef);
    registeredPathsRef.current = next.paths;
    setRows((prev) => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
  }, [registerNodeRef]);

  // A row can mount or unmount inside a consumer's component without the tree
  // rendering; registration forces that render, and the effect re-reads the rows.
  const [, rowsChanged] = useReducer((count: number) => count + 1, 0);
  const registerRow = useCallback(() => {
    rowsChanged();
    return rowsChanged;
  }, []);
  useEffect(syncRows);

  // Last focused row, else the selected one, else the first: always a visible row.
  const tabStopPath =
    [activeId, selectedPath].find((path) => path != null && rows.paths.includes(path)) ??
    rows.paths[0];

  const handleFocus = (event: FocusEvent<HTMLDivElement>) => {
    onFocus?.(event);
    const path = rowPathOf(event.target, event.currentTarget);
    if (path === undefined) return;
    syncRows();
    focusPath(path);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    onKeyDown?.(event);
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
    // Keys pressed on a control inside a row belong to that control.
    if (rowPathOf(event.target, event.currentTarget) === undefined) return;
    handleTreeKeyDown(event);
  };

  const contextValue = useMemo(
    () => ({
      expandedPaths,
      focusPath,
      onSelect,
      registerRow,
      selectedPath,
      tabStopPath,
      togglePath,
    }),
    [expandedPaths, focusPath, onSelect, registerRow, selectedPath, tabStopPath, togglePath],
  );

  return (
    <FileTreeContext.Provider value={contextValue}>
      <div
        ref={ref}
        className={cn(fileTreeVariants({ variant }), className)}
        role="tree"
        {...props}
        onFocus={handleFocus}
        onKeyDown={handleKeyDown}
      >
        <div ref={rowsRef} className={cn(variant === "document" ? undefined : "p-2")}>
          {children}
        </div>
      </div>
    </FileTreeContext.Provider>
  );
});

export type FileTreeIconProps = HTMLAttributes<HTMLSpanElement>;

export const FileTreeIcon = ({ className, children, ...props }: FileTreeIconProps) => (
  <span className={cn("shrink-0", className)} {...props}>
    {children}
  </span>
);

export type FileTreeNameProps = HTMLAttributes<HTMLSpanElement>;

export const FileTreeName = ({ className, children, ...props }: FileTreeNameProps) => (
  <span className={cn("truncate", className)} {...props}>
    {children}
  </span>
);

interface FileTreeFolderContextType {
  path: string;
  name: string;
  isExpanded: boolean;
}

const FileTreeFolderContext = createContext<FileTreeFolderContextType>({
  isExpanded: false,
  name: "",
  path: "",
});

export type FileTreeFolderProps = HTMLAttributes<HTMLDivElement> & {
  path: string;
  name: string;
};

export const FileTreeFolder = ({
  path,
  name,
  className,
  children,
  ...props
}: FileTreeFolderProps) => {
  const { t } = useLocale();
  const { expandedPaths, togglePath, selectedPath, onSelect, tabStopPath, focusPath, registerRow } =
    useContext(FileTreeContext);
  const isExpanded = expandedPaths.has(path);
  const isSelected = selectedPath === path;

  useEffect(() => registerRow(), [registerRow, path]);

  // The row's buttons are pointer targets only; focus goes to the row they act on.
  const handleOpenChange = useCallback(() => {
    focusPath(path);
    togglePath(path);
  }, [focusPath, togglePath, path]);

  const handleSelect = useCallback(() => {
    focusPath(path);
    onSelect?.(path);
  }, [focusPath, onSelect, path]);

  const folderContextValue = useMemo(() => ({ isExpanded, name, path }), [isExpanded, name, path]);

  return (
    <FileTreeFolderContext.Provider value={folderContextValue}>
      <Collapsible onOpenChange={handleOpenChange} open={isExpanded}>
        {/* The treeitem wraps its children too, so the ring is drawn on the row alone. */}
        <div
          aria-expanded={isExpanded}
          aria-label={name}
          aria-selected={isSelected}
          className={cn(
            "outline-none [&:focus-visible>:first-child]:focus-ring-static-inset",
            className,
          )}
          role="treeitem"
          tabIndex={tabStopPath === path ? 0 : -1}
          {...props}
          data-path={path}
        >
          <div
            className={cn(
              "flex w-full items-center gap-1 rounded px-2 py-1 text-start transition-colors hover:bg-muted/50",
              isSelected && "bg-muted",
            )}
          >
            <CollapsibleTrigger asChild>
              <button
                aria-label={t(
                  isExpanded ? "ai.fileTree.collapseFolder" : "ai.fileTree.expandFolder",
                  { name },
                )}
                className="flex shrink-0 cursor-pointer items-center border-none bg-transparent p-0"
                tabIndex={-1}
                type="button"
              >
                <ChevronRightIcon
                  aria-hidden="true"
                  className={cn(
                    "size-4 shrink-0 text-muted-foreground transition-transform",
                    isExpanded && "rotate-90",
                  )}
                  data-rtl-flip
                />
              </button>
            </CollapsibleTrigger>
            <button
              className="flex min-w-0 flex-1 cursor-pointer items-center gap-1 border-none bg-transparent p-0 text-start"
              onClick={handleSelect}
              tabIndex={-1}
              type="button"
            >
              <FileTreeIcon>
                {isExpanded ? (
                  <FolderOpenIcon className="size-4 text-primary" />
                ) : (
                  <FolderIcon className="size-4 text-primary" />
                )}
              </FileTreeIcon>
              <FileTreeName>{name}</FileTreeName>
            </button>
          </div>
          <CollapsibleContent>
            <div className="ms-4 border-s ps-2" role="group">
              {children}
            </div>
          </CollapsibleContent>
        </div>
      </Collapsible>
    </FileTreeFolderContext.Provider>
  );
};

interface FileTreeFileContextType {
  path: string;
  name: string;
}

const FileTreeFileContext = createContext<FileTreeFileContextType>({
  name: "",
  path: "",
});

export type FileTreeFileProps = HTMLAttributes<HTMLDivElement> & {
  path: string;
  name: string;
  icon?: ReactNode;
};

export const FileTreeFile = ({
  path,
  name,
  icon,
  className,
  children,
  ...props
}: FileTreeFileProps) => {
  const { selectedPath, onSelect, tabStopPath, registerRow } = useContext(FileTreeContext);
  const isSelected = selectedPath === path;

  useEffect(() => registerRow(), [registerRow, path]);

  const handleClick = useCallback(() => {
    onSelect?.(path);
  }, [onSelect, path]);

  const fileContextValue = useMemo(() => ({ name, path }), [name, path]);

  return (
    <FileTreeFileContext.Provider value={fileContextValue}>
      <div
        aria-selected={isSelected}
        className={cn(
          "focus-ring-inset flex cursor-pointer items-center gap-1 rounded px-2 py-1 transition-colors hover:bg-muted/50",
          isSelected && "bg-muted",
          className,
        )}
        onClick={handleClick}
        role="treeitem"
        tabIndex={tabStopPath === path ? 0 : -1}
        {...props}
        data-path={path}
      >
        {children ?? (
          <>
            {/* Spacer for alignment */}
            <span className="size-4 shrink-0" />
            <FileTreeIcon>
              {icon ?? <FileIcon className="size-4 text-muted-foreground" />}
            </FileTreeIcon>
            <FileTreeName>{name}</FileTreeName>
          </>
        )}
      </div>
    </FileTreeFileContext.Provider>
  );
};

export type FileTreeActionsProps = HTMLAttributes<HTMLDivElement>;

const stopPropagation = (e: React.SyntheticEvent) => e.stopPropagation();

export const FileTreeActions = ({ className, children, ...props }: FileTreeActionsProps) => (
  <div
    className={cn("ms-auto flex items-center gap-1", className)}
    onClick={stopPropagation}
    onKeyDown={stopPropagation}
    role="group"
    {...props}
  >
    {children}
  </div>
);

/** Asset-type glyphs (lucide, research 04 §4) — doc / code / sql / csv / image. */
export const PRODUCED_ASSET_ICONS: Record<ContextAssetType, LucideIcon> = {
  markdown: FileTextIcon,
  code: FileCode2Icon,
  sql: DatabaseIcon,
  csv: TableIcon,
  image: ImageIcon,
};

/**
 * The glyph for one asset.
 *
 * A FILE-BACKED asset (`source` set — a PDF, a deck, a video reaching the rail
 * through `AssetPreview`'s `renderPreview` seam) carries a `type` from a closed
 * five-member union that cannot describe it, so the type-keyed glyph above
 * would lie: a PDF typed `code` would draw a code glyph. Its name and MIME do
 * know, so those go through the shared resolver instead (ADR 0024 §6).
 *
 * An asset with inline `content` keeps the type-keyed glyph exactly as before —
 * for those the author's `type` is the better answer, not a guess from a
 * filename.
 */
function assetIcon(asset: ContextAsset): LucideIcon {
  return asset.source ? fileIconFor(asset.name, asset.mediaType) : PRODUCED_ASSET_ICONS[asset.type];
}

export type ProducedAssetTreeProps = Omit<
  FileTreeProps,
  "variant" | "onSelect" | "selectedPath"
> & {
  /** The produced assets, in display order. */
  assets: ContextAsset[];
  /** Selected asset id (mirror `useContextPanel().state.selectedAsset?.id`). */
  selectedId?: string;
  /** Called with the chosen asset — wire to `useContextPanel().actions.openDetail`. */
  onSelect?: (asset: ContextAsset) => void;
};

/**
 * ProducedAssetTree — the document-variant preset (#193, research 04 §4):
 * produced assets are documents, not source code, so the tree reads sans,
 * box-free, with first-class asset-type icons. Pair with `ContextPanelSection`
 * for the label; selection drives the ContextPanel drill-in.
 */
export const ProducedAssetTree = forwardRef<HTMLDivElement, ProducedAssetTreeProps>(
  function ProducedAssetTree({ assets, selectedId, onSelect, ...props }, ref) {
    const { t } = useLocale();
    const assetsById = useMemo(() => new Map(assets.map((asset) => [asset.id, asset])), [assets]);
    const handleSelect = useCallback(
      (path: string) => {
        const asset = assetsById.get(path);
        if (asset) onSelect?.(asset);
      },
      [assetsById, onSelect],
    );
    // Empty: a plain note, not an empty `role="tree"` — a tree with no
    // `treeitem` fails `aria-required-children` and announces nothing useful.
    if (assets.length === 0) {
      return (
        <div
          ref={ref}
          data-slot="file-tree-empty"
          className={cn("px-2 py-1 text-body text-muted-foreground", props.className)}
        >
          {t("ai.fileTree.noAssetsProduced")}
        </div>
      );
    }
    return (
      <FileTree
        ref={ref}
        variant="document"
        selectedPath={selectedId}
        onSelect={handleSelect}
        {...props}
      >
        {assets.map((asset) => {
          const Icon = assetIcon(asset);
          return (
            <FileTreeFile key={asset.id} path={asset.id} name={asset.name}>
              <FileTreeIcon>
                <Icon aria-hidden="true" className="size-4 text-muted-foreground" />
              </FileTreeIcon>
              <FileTreeName>{asset.name}</FileTreeName>
            </FileTreeFile>
          );
        })}
      </FileTree>
    );
  },
);
