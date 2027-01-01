/**
 * @elabs-ai/components-ui — foundation + app UI components.
 *
 * Source-owned shadcn-style components built on Radix primitives and the
 * @elabs-ai/components-tokens semantic theme. Import the token stylesheet once at the app
 * root ("import \"@elabs-ai/components-tokens/styles.css\"") and wrap in <ThemeProvider>.
 *
 * NOTE: this barrel is generated to include every component folder. Some
 * components require their own peer libs (declared in package.json), e.g.
 * Drawer (vaul), Command (cmdk), Toast (sonner), Calendar (react-day-picker),
 * Carousel (embla-carousel-react), Resizable (react-resizable-panels),
 * InputOTP (input-otp). Form (react-hook-form + zod) is NOT on this barrel —
 * it lives on the "@elabs-ai/components-ui/form" subpath (issue #26).
 */

// Utilities
export { cn } from "./lib/cn";
// Initials for an `AvatarFallback` (one rule, no per-consumer copies).
export { initialsOf } from "./lib/initials";
// Forwarded ref + a locally owned ref on one node (a measured root that is also
// the consumer's handle) — exported so siblings don't fork a callback-ref merger.
export { mergeRefs } from "./lib/merge-refs";
// The shared controlled/uncontrolled primitive (`pnpm check --rule use-controllable`) —
// exported so sibling packages reuse it instead of hand-rolling `value ?? internal`.
export { useControllableState } from "./lib/use-controllable-state";
// The canonical mobile-breakpoint check (Sidebar / ContextPanel Sheet fallback
// pattern, research 09 §B.4) — exported so siblings don't fork a matchMedia hook.
export { useIsMobile } from "./lib/use-mobile";
// Scroll progress for site motion (ParallaxPlane): a native scroll timeline, a lazy
// `motion` fallback (optional peer, dynamic import only), or static under reduced motion.
export {
  MOTION_FACTOR_FLOOR,
  isMotionAtFloor,
  readMotionFactor,
  supportsScrollTimeline,
  useScrollProgress,
  type ScrollProgress,
  type ScrollProgressMode,
  type ScrollProgressOptions,
} from "./lib/use-scroll-progress";
// Browser file-download mechanics — one home for the Blob/URL → <a download> dance
// (shared by ConversationDownload, downloadCsv, and Gallery). SSR-guarded.
export { downloadBlob, downloadUrl } from "./lib/download";
// Shared CSV (RFC 4180) value stringification + injection-guarded field
// quoting — one home for logic `@elabs-ai/components-data`'s `toCsv` and
// `@elabs-ai/components-charts`'s ChartFrame serializer both need (charts may
// not depend on data, so both build on this instead).
export { csvStringifyValue, csvQuoteField } from "./lib/csv";
// Clipboard write + transient "copied" flag — one implementation for the
// editor's copy button and `CopyableValue`, so the timing and the
// "no clipboard in this context" answer are defined once.
export {
  COPY_FEEDBACK_MS,
  useCopyToClipboard,
  type CopyToClipboard,
  type UseCopyToClipboardOptions,
} from "./lib/use-copy-to-clipboard";
// The shared file model (ADR 0024) — one input union + one coarse, CLOSED
// category, so `ai`, `viewer` and future surfaces stop each inventing their own.
// Fine-grained format matching belongs to the adapter manifests, not here.
export { type FileSource, type ResolvedFileSource, normalizeFileSource } from "./lib/file-source";
export {
  type FileCategory,
  type FileKind,
  extensionOf,
  mediaTypeFromName,
  resolveFileKind,
} from "./lib/file-kind";
export { FILE_CATEGORY_ICONS, fileIconFor } from "./lib/file-icon";
// How one PART of a document is addressed (ADR 0025). Lives here for the same
// reason `FileSource` does: the producer of a citation (`ai`) and its consumer
// (`viewer`) are Layer-2 siblings that may not import each other.
export {
  DOCUMENT_ADDRESS_KINDS,
  type DocumentAddress,
  type DocumentAddressKind,
  type DocumentRect,
  type NormalizedText,
  type QuoteAddress,
  type RangeAddress,
  type RectAddress,
  normalizeQuoteText,
  normalizeQuoteTextWithOffsets,
} from "./lib/document-address";
// Streamdown's in-markdown chrome, resolved through `t()` (#310). Shared here
// because both `ai` and `viewer` render Streamdown and may not import each other.
export {
  STREAMDOWN_TRANSLATION_KEYS,
  useStreamdownTranslations,
  type StreamdownTranslationKey,
  type StreamdownTranslationMap,
} from "./lib/streamdown-translations";
// A verification verdict (linter/type-check/test run/policy hook) — shared
// vocabulary between `ChangeReview` (this package) and `ai`'s `AgentEvent`
// (docs/decisions/2026-09-01-brainless-adoption-architecture.md § 6). `ai`
// imports this rather than declaring its own.
export { type CheckResult, type CheckSummary } from "./lib/check-result";
// One elapsed-time formatter for every "how long did this take" surface —
// `TurnStatus` (ai), `ChangeReview`'s check rows, `AgentEvent`'s hook
// durations (§ 6 / § 6.1 of the doc above).
export { formatElapsed } from "./lib/format-duration";
// A media clock (`m:ss` / `h:mm:ss`) — `MediaPlayerTime` and any consumer
// surface showing a playhead or a clip length.
export { formatMediaTime, type FormatMediaTimeOptions } from "./lib/format-media-time";
// Optional-peer detection, promoted from `@elabs-ai/components-ai` (§ 2 of the
// doc above) — `ui` is upstream of every layer-2 package, so this is the one
// legal home for a helper shared by DAG siblings.
export { isModuleNotFoundMessage, isOptionalPeerMissing } from "./lib/optional-peer";
// The generic trigger-driven-query algorithm behind `MentionInput`'s popup,
// generalised (§ 5 of the doc above) so a second trigger surface (a
// slash-command palette) reuses it instead of re-implementing it.
export {
  findTriggerQuery,
  replaceTriggerRun,
  type FindTriggerQueryOptions,
  type TriggerBoundary,
  type TriggerQuery,
} from "./lib/trigger-query";
// The T0 promotion wave (issue #117 — see
// docs/decisions/2026-09-01-brainless-adoption-architecture.md § 4/§ 10(b)):
// headless models/helpers behind several `@elabs-ai/components-ai` composer
// and transcript surfaces, promoted here (never duplicated) because
// `@elabs-ai/components-ai` and `@elabs-ai/components-terminal` are layer-2
// DAG siblings that may not import each other — `ui` is upstream of both.
export { defaultSlashCommandFilter, stepIndex, type SlashCommand } from "./lib/slash-command";
export {
  APPROVAL_SCOPE_DESCRIPTION_KEYS,
  type ApprovalOption,
  type ApprovalScope,
} from "./lib/approval-option";
export {
  diffLineAccessibleLabel,
  diffLineMarker,
  type DiffLine,
  type DiffLineType,
} from "./lib/diff-line";
export { collapseDiffRows, useDiffRows, type DiffRow } from "./lib/diff-rows";
export { effortRungForIndex, type EffortLevel, type OperatingMode } from "./lib/operating-mode";
export {
  agentEventOutcomeStatus,
  type AgentEventOutcome,
  type AgentEventPhase,
} from "./lib/agent-event-model";
export {
  type SessionCapability,
  type SessionQuickAction,
  type SessionWhatsNewItem,
} from "./lib/session-launch";
// Empty/error/success/etc. state illustrations for StatePanel's `illustration`
// slot (#24) — token-driven line art, kept alongside the utilities above
// because it lives outside the folder-per-component `./components/` tree.
export * from "./illustrations";

// Components
export * from "./components/accordion";
export * from "./components/advanced-group";
export * from "./components/app-sidebar";
export * from "./components/alert";
export * from "./components/alert-dialog";
export * from "./components/ambient-field";
export * from "./components/app-shell";
export * from "./components/aspect-ratio";
export * from "./components/asset-frame";
export * from "./components/attribution-panel";
export * from "./components/avatar";
export * from "./components/badge";
export * from "./components/bento-grid";
export * from "./components/bounded-number";
export * from "./components/breadcrumb";
export * from "./components/button";
export * from "./components/button-group";
export * from "./components/calendar";
export * from "./components/card";
export * from "./components/carousel";
export * from "./components/change-review";
export * from "./components/checkbox";
export * from "./components/collapsible";
export * from "./components/collapsible-panel";
export * from "./components/color-picker";
export * from "./components/combobox";
export * from "./components/command";
export * from "./components/command-trigger";
export * from "./components/confirm-dialog";
export * from "./components/context-menu";
export * from "./components/context-rail";
export * from "./components/copyable-value";
export * from "./components/date-picker";
export * from "./components/date-range-picker";
export * from "./components/descriptions";
export * from "./components/dialog";
export * from "./components/drawer";
export * from "./components/drafting-marks";
export * from "./components/dropdown-menu";
export * from "./components/empty-state";
export * from "./components/error-state";
export * from "./components/expand-dialog";
export * from "./components/field";
export * from "./components/field-row";
export * from "./components/file-upload";
// `Form`/`FormField`/… are NOT re-exported from the main barrel — they are the
// ONLY module in this package that imports `react-hook-form`/`@hookform/resolvers`
// (peer, optional per issue #26). Re-exporting them here would pull that static
// import into every consumer's bundled `dist/index.js` (bundlers must resolve a
// top-level ESM import to build the module graph, even if the binding is never
// used), forcing react-hook-form on every consumer regardless of whether they
// use Form. Import the RHF-bound family from the dedicated subpath instead:
// `import { Form, FormField, … } from "@elabs-ai/components-ui/form"`.
export * from "./components/hover-card";
export * from "./components/icon-button";
export * from "./components/input";
export * from "./components/input-group";
export * from "./components/input-otp";
export * from "./components/kbd";
export * from "./components/keyboard-shortcuts";
export * from "./components/key-value-editor";
export * from "./components/label";
export * from "./components/link-preview";
export * from "./components/list-editor";
export * from "./components/locale-provider";
export * from "./components/loading-state";
export * from "./components/match-highlight";
export * from "./components/mention-input";
export * from "./components/menubar";
export * from "./components/model-picker";
export * from "./components/metric-card";
export * from "./components/nav-main";
export * from "./components/nav-notifications";
export * from "./components/nav-user";
export * from "./components/navigation-menu";
export * from "./components/number-input";
export * from "./components/page-shell";
export * from "./components/pagination";
export * from "./components/parallax-plane";
export * from "./components/popover";
export * from "./components/meter";
export * from "./components/progress";
export * from "./components/radio-group";
export * from "./components/rating";
export * from "./components/resizable";
export * from "./components/reveal";
export * from "./components/reveal-on-enter";
export * from "./components/schema-form";
export * from "./components/scroll-area";
export * from "./components/section";
export * from "./components/section-header";
export * from "./components/segmented-field";
export * from "./components/select";
export * from "./components/separator";
export * from "./components/sheet";
export * from "./components/side-dock";
export * from "./components/sidebar";
export * from "./components/skeleton";
export * from "./components/site-footer";
export * from "./components/site-header";
export * from "./components/site-nav";
export * from "./components/site-shell";
export * from "./components/skip-link";
export * from "./components/slider";
export * from "./components/slider-number";
export * from "./components/sonner";
export * from "./components/spinner";
export * from "./components/state-panel";
export * from "./components/status-badge";
export * from "./components/split-panel";
export * from "./components/switch";
export * from "./components/table";
export * from "./components/table-of-contents";
export * from "./components/tabs";
export * from "./components/tag-input";
export * from "./components/team-switcher";
export * from "./components/textarea";
export * from "./components/theme-switcher";
export * from "./components/theme-family-switch";
export * from "./components/revision-timeline";
export * from "./components/timeline";
export * from "./components/toggle";
export * from "./components/toggle-group";
export * from "./components/toolbar";
export * from "./components/tooltip";
export * from "./components/top-nav";
export * from "./components/transfer";
export * from "./components/tree";
export * from "./components/tree-select";
export * from "./components/typography";
export * from "./components/view-toolbar";
export * from "./components/virtual-select";
export * from "./components/workspace-picker";
export * from "./components/wizard";
export * from "./components/command-chip";
// SurfaceTour — RM-096
export * from "./components/surface-tour";
// SpecPlayground — RM-101
export * from "./components/spec-playground";
// IntegrationMatrix, InstallTabs — RM-102
export * from "./components/integration-matrix";
export * from "./components/install-tabs";
// TokenSpotlight — RM-103
export * from "./components/token-spotlight";
// colorScaleFor — RM-124: the one value → colour-token scale (continuous / stepped,
// quantile, Jenks, …) shared by `charts`, `data` and `maps`, which may not import each other.
export {
  colorScaleFor,
  type ColorScale,
  type ColorScaleCategory,
  type ColorScaleDomain,
  type ColorScaleMethod,
  type ColorScalePalette,
  type ColorScaleSpec,
  type ColorScaleStep,
  type ColorScaleStop,
  type ColorScaleType,
  type ColorScaleValue,
  type ContinuousColorScaleMethod,
  type ContinuousColorScaleSpec,
  type SteppedColorScaleMethod,
  type SteppedColorScaleSpec,
} from "./lib/color-scale";

// Image — RM-155
export * from "./components/image";

// Audio, Video, MediaPlayer — RM-156
export * from "./components/media-player";
