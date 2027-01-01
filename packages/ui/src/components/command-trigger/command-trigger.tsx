"use client";

import { forwardRef, useSyncExternalStore, type ComponentProps } from "react";
import { Search } from "lucide-react";
import { cn } from "../../lib/cn";
import { Kbd } from "../kbd";
import { useLocale } from "../locale-provider/locale-provider";

export interface CommandTriggerProps extends ComponentProps<"button"> {
  /** The visible and announced label. Defaults to the localized "Search". */
  label?: string;
  /** The shortcut hint. Defaults to ⌘ K on Apple devices and Ctrl K elsewhere. */
  shortcut?: string;
}

const DEFAULT_SHORTCUT = "Ctrl K";
// The platform never changes while the page is open.
const subscribe = () => () => {};
const serverShortcut = () => DEFAULT_SHORTCUT;

function platformShortcut(): string {
  // `userAgentData.platform` where available, else the legacy string. Both are
  // hints, not guarantees — the trigger is a hint too, so a wrong guess is cosmetic.
  const platform =
    (navigator as { userAgentData?: { platform?: string } }).userAgentData?.platform ??
    navigator.platform ??
    "";
  return /mac|iphone|ipad/i.test(platform) ? "⌘ K" : DEFAULT_SHORTCUT;
}

/**
 * The command-palette opener, shaped like a search field: label left, shortcut
 * pinned right, collapsing to the icon alone under `sm`.
 *
 * The button’s accessible name comes entirely from `aria-label` — that is what
 * stops the `Kbd`’s shortcut glyph from concatenating into it (#117); a
 * non-empty `aria-label` short-circuits accessible-name computation before the
 * DOM is ever consulted. The visible label and the `Kbd` are ALSO marked
 * `aria-hidden`, per `accessibility.md`, as defence in depth: if `aria-label`
 * is ever dropped, that turns a silent regression into a loud one — an empty
 * accessible name rather than a plausible wrong one. They do not do the work
 * themselves.
 *
 * Without `shortcut`, server HTML carries Ctrl K and the reader’s own platform
 * replaces it right after hydration: the server’s `navigator` names the
 * server’s platform, so reading it there would be a hydration mismatch.
 */
export const CommandTrigger = forwardRef<HTMLButtonElement, CommandTriggerProps>(
  function CommandTrigger({ label: labelProp, shortcut, className, ...props }, ref) {
    const { t } = useLocale();
    const label = labelProp ?? t("ui.commandTrigger.label");
    const platform = useSyncExternalStore(subscribe, platformShortcut, serverShortcut);
    const hint = shortcut ?? platform;
    return (
      <button
        ref={ref}
        type="button"
        data-slot="command-trigger"
        aria-label={label}
        className={cn(
          "inline-flex h-8 items-center gap-2 rounded-md border border-input bg-background px-2 text-body text-muted-foreground",
          "hover:bg-accent hover:text-accent-foreground focus-ring focus-visible:border-input-focus",
          "sm:w-56 sm:justify-between sm:ps-2 sm:pe-1.5",
          className,
        )}
        {...props}
      >
        <span className="flex min-w-0 items-center gap-2">
          <Search aria-hidden="true" className="size-4 shrink-0" />
          <span aria-hidden="true" className="hidden truncate sm:inline">
            {label}
          </span>
        </span>
        <Kbd aria-hidden="true" className="hidden sm:inline-flex">
          {hint}
        </Kbd>
      </button>
    );
  },
);
