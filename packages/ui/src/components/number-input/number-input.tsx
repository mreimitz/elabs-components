"use client";

// a2ui.exposed: yes
import { forwardRef, useCallback, useMemo, useRef, useState, type HTMLAttributes } from "react";
import { Minus, Plus } from "lucide-react";
import { InputGroup, InputGroupButton, InputGroupInput } from "../input-group";
import { useLocale } from "../locale-provider";

export interface NumberInputProps extends Omit<
  HTMLAttributes<HTMLDivElement>,
  "onChange" | "defaultValue"
> {
  /** Controlled value. Pass `null` to represent an empty state. */
  value?: number | null;
  /** Uncontrolled default value. */
  defaultValue?: number | null;
  /** Called when the numeric value changes. */
  onValueChange?: (value: number | null) => void;
  /** Minimum allowed value. */
  min?: number;
  /** Maximum allowed value. */
  max?: number;
  /** Step increment/decrement amount (default 1). */
  step?: number;
  /**
   * When true (default), the value is clamped to [min, max] on blur.
   * Clamping does NOT happen per-keystroke — only on blur.
   */
  clamp?: boolean;
  /**
   * Decimal places the value is rounded to when it is committed. Defaults to what
   * `formatOptions` can show (3 for a plain number, 2 for USD, whole percents), and
   * never fewer than `step` has. Counted on the value, so a percent field that
   * accepts `12.5%` (0.125) needs `3`. Use `0` for whole numbers.
   */
  precision?: number;
  /**
   * Intl.NumberFormat options used to format the displayed value. Typed text is
   * read in the same format: a percent field takes `60` or `60%` as 0.6.
   */
  formatOptions?: Intl.NumberFormatOptions;
  /** Placeholder text for the underlying input. */
  placeholder?: string;
  /** Whether the input is disabled. */
  disabled?: boolean;
  /** Whether the input is read-only. */
  readOnly?: boolean;
  /** Name attribute forwarded to the underlying <input>. */
  name?: string;
  /** id attribute forwarded to the underlying <input>. */
  id?: string;
  /** aria-label forwarded to the underlying <input>. */
  "aria-label"?: string;
  /** aria-labelledby forwarded to the underlying <input>. */
  "aria-labelledby"?: string;
  /** aria-describedby forwarded to the underlying <input>. */
  "aria-describedby"?: string;
  /** aria-invalid forwarded to the underlying <input>. */
  "aria-invalid"?: boolean | "true" | "false" | "grammar" | "spelling";
  /** aria-required forwarded to the underlying <input>. */
  "aria-required"?: boolean | "true" | "false";
}

function clampValue(val: number, min?: number, max?: number): number {
  let result = val;
  if (min !== undefined) result = Math.max(min, result);
  if (max !== undefined) result = Math.min(max, result);
  return result;
}

/** `value × 10^places`, moved on the decimal string so no float noise appears (7% → 0.07). */
function shiftDecimal(value: number, places: number): number {
  const [mantissa, exponent = "0"] = String(value).split("e");
  return Number(`${mantissa}e${Number(exponent) + places}`);
}

/** Number of decimal places a number is written with (0.1 → 1, 1e-7 → 7, 1 → 0). */
function countDecimals(value: number): number {
  const [mantissa = "", exponent = "0"] = String(value).split("e");
  const fraction = mantissa.split(".")[1]?.length ?? 0;
  return Math.max(0, fraction - Number(exponent));
}

/** Round half away from zero, as `Intl.NumberFormat` does, so value and display agree. */
function roundTo(value: number, decimals: number): number {
  const rounded = shiftDecimal(Math.round(shiftDecimal(Math.abs(value), decimals)), -decimals);
  return value < 0 ? -rounded : rounded;
}

/** Used when a format sets no fixed number of decimals; still removes float noise. */
const UNCAPPED_DECIMALS = 12;

/** Decimal places of the VALUE that a format can show (a percent shows two fewer than it holds). */
function getFormatDecimals(locale: string, options?: Intl.NumberFormatOptions): number {
  const resolved = new Intl.NumberFormat(locale, options).resolvedOptions();
  if (resolved.notation !== "standard" || resolved.maximumSignificantDigits !== undefined) {
    return UNCAPPED_DECIMALS;
  }
  return (resolved.maximumFractionDigits ?? 0) + (resolved.style === "percent" ? 2 : 0);
}

/** `precision` as whole decimals `Intl` accepts everywhere (0–20); anything non-finite is ignored. */
function sanitizePrecision(precision: number | undefined): number | undefined {
  if (precision === undefined || !Number.isFinite(precision)) return undefined;
  return Math.min(20, Math.max(0, Math.trunc(precision)));
}

/** Let an explicit `precision` decide the decimals shown, unless the format already does. */
function withPrecision(
  locale: string,
  options: Intl.NumberFormatOptions | undefined,
  precision: number | undefined,
): Intl.NumberFormatOptions | undefined {
  if (
    precision === undefined ||
    options?.minimumFractionDigits !== undefined ||
    options?.maximumFractionDigits !== undefined ||
    options?.minimumSignificantDigits !== undefined ||
    options?.maximumSignificantDigits !== undefined
  ) {
    return options;
  }
  const shown = Math.max(0, options?.style === "percent" ? precision - 2 : precision);
  const { minimumFractionDigits = 0 } = new Intl.NumberFormat(locale, options).resolvedOptions();
  return {
    ...options,
    maximumFractionDigits: shown,
    // A currency defaults to 2; older engines throw when the maximum is below that.
    ...(shown < minimumFractionDigits && { minimumFractionDigits: shown }),
  };
}

/** Drop whitespace and invisible direction marks, and use one minus sign. */
function normalizeText(text: string): string {
  return text.replace(/[\s\u200e\u200f\u061c]/g, "").replace(/\u2212/g, "-");
}

/** Plural forms differ ("1 day", "2 days"), so the literals come from several samples. */
const LITERAL_SAMPLES = [0, 1, 2, 3, 11, 100, -1234567.5];

/**
 * Parse text in the format the field displays — currency symbol, unit, percent
 * sign, separators and digits of the locale. A percent field reads `60` and
 * `60%` alike as 0.6. Returns NaN when the text holds anything else.
 */
function parseFormattedNumber(
  raw: string,
  locale: string,
  options?: Intl.NumberFormatOptions,
): number {
  const format = new Intl.NumberFormat(locale, options);
  const { style, numberingSystem } = format.resolvedOptions();
  const plain = new Intl.NumberFormat(locale, { numberingSystem });
  const formatParts = LITERAL_SAMPLES.flatMap((n) => format.formatToParts(n));
  // The plain format fills in a separator this format never shows (`$1,235`).
  const separatorParts = [...formatParts, ...plain.formatToParts(-1234567.5)];
  const decimal = separatorParts.find((p) => p.type === "decimal")?.value ?? ".";
  const group = separatorParts.find((p) => p.type === "group")?.value ?? ",";

  let text = normalizeText(raw);

  const digits = [
    ...new Intl.NumberFormat(locale, { numberingSystem, useGrouping: false }).format(9876543210),
  ].reverse();
  text = [...text].map((char) => (digits.includes(char) ? digits.indexOf(char) : char)).join("");

  // Accounting formats write a negative amount in parentheses.
  const isParenthesized = text.startsWith("(") && text.endsWith(")");
  if (isParenthesized) text = text.slice(1, -1);

  const literals = formatParts
    .filter(({ type }) => ["currency", "unit", "percentSign", "literal"].includes(type))
    .map(({ value }) => normalizeText(value))
    .filter(Boolean);
  if (style === "percent") literals.push("%");
  // Longest first, so "days" goes before "day".
  for (const literal of [...new Set(literals)].sort((a, b) => b.length - a.length)) {
    text = text.replace(literal, "");
  }

  const groupText = normalizeText(group);
  if (groupText) text = text.split(groupText).join("");
  if (decimal !== ".") text = text.replace(decimal, ".");

  const parsed = /\d/.test(text) ? Number(text) : NaN;
  if (!Number.isFinite(parsed)) return NaN;
  const signed = isParenthesized ? -parsed : parsed;
  return style === "percent" ? shiftDecimal(signed, -2) : signed;
}

/**
 * NumberInput — a numeric stepper that composes InputGroup + two step buttons.
 *
 * Controlled via `value`/`onValueChange`; uncontrolled via `defaultValue`.
 * Keyboard ↑/↓ = ±step; Shift+↑/↓ = ±step×10. Typed text is committed on blur —
 * parsed, rounded and clamped there, not per keystroke — and only if the value changed.
 */
export const NumberInput = forwardRef<HTMLInputElement, NumberInputProps>(function NumberInput(
  {
    value: valueProp,
    defaultValue,
    onValueChange,
    min,
    max,
    step = 1,
    clamp = true,
    precision: precisionProp,
    formatOptions: formatOptionsProp,
    placeholder,
    disabled,
    readOnly,
    name,
    id,
    "aria-label": ariaLabel,
    "aria-labelledby": ariaLabelledby,
    "aria-describedby": ariaDescribedby,
    "aria-invalid": ariaInvalid,
    "aria-required": ariaRequired,
    className,
    ...props
  },
  ref,
) {
  const { locale, formatNumber, t } = useLocale();
  const isControlled = valueProp !== undefined;

  const precision = sanitizePrecision(precisionProp);
  const formatOptions = useMemo(
    () => withPrecision(locale, formatOptionsProp, precision),
    [locale, formatOptionsProp, precision],
  );
  const decimals = useMemo(
    () => precision ?? Math.max(getFormatDecimals(locale, formatOptions), countDecimals(step)),
    [precision, locale, formatOptions, step],
  );

  const formatValue = useCallback(
    (n: number) => formatNumber(n, formatOptions),
    [formatNumber, formatOptions],
  );

  const [internalValue, setInternalValue] = useState<number | null>(
    defaultValue !== undefined ? defaultValue : null,
  );
  const [inputText, setInputText] = useState<string>(() => {
    const initial = isControlled ? valueProp : defaultValue;
    return initial != null ? formatValue(initial) : "";
  });
  // Track whether the user is actively editing to avoid overwriting their input
  const isEditing = useRef(false);

  const currentValue = isControlled ? valueProp : internalValue;

  const commit = useCallback(
    (next: number | null) => {
      if (!isControlled) setInternalValue(next);
      onValueChange?.(next);
    },
    [isControlled, onValueChange],
  );

  const applyStep = useCallback(
    (delta: number) => {
      if (disabled || readOnly) return;
      const base = currentValue ?? 0;
      let next = roundTo(base + delta, decimals);
      if (clamp) next = clampValue(next, min, max);
      setInputText(formatValue(next));
      commit(next);
    },
    [disabled, readOnly, currentValue, decimals, clamp, min, max, formatValue, commit],
  );

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLInputElement>) => {
      if (e.key === "ArrowUp" || e.key === "ArrowDown") {
        e.preventDefault();
        const multiplier = e.shiftKey ? 10 : 1;
        const delta = e.key === "ArrowUp" ? step * multiplier : -step * multiplier;
        applyStep(delta);
      }
    },
    [applyStep, step],
  );

  const handleChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    isEditing.current = true;
    setInputText(e.target.value);
  }, []);

  const handleBlur = useCallback(() => {
    const wasEdited = isEditing.current;
    isEditing.current = false;
    const raw = inputText.trim();
    if (raw === "") {
      if (currentValue != null) commit(null);
      return;
    }
    const currentText = currentValue != null ? formatValue(currentValue) : "";
    let next = currentValue;
    // Untouched text keeps the exact value: the display may show fewer digits than it holds.
    if (next == null || (wasEdited && inputText !== currentText)) {
      const parsed = parseFormattedNumber(raw, locale, formatOptions);
      if (isNaN(parsed)) {
        // Revert to last known good value
        setInputText(currentText);
        return;
      }
      next = roundTo(parsed, decimals);
    }
    if (clamp) next = clampValue(next, min, max);
    setInputText(formatValue(next));
    // NaN is never typed (it is rejected above), so here it is the value already held.
    if (next !== currentValue && !Number.isNaN(next)) commit(next);
  }, [
    inputText,
    currentValue,
    clamp,
    min,
    max,
    decimals,
    locale,
    formatOptions,
    formatValue,
    commit,
  ]);

  // Keep display text in sync with controlled value changes (only when not editing)
  const prevControlledValue = useRef(valueProp);
  if (isControlled && valueProp !== prevControlledValue.current && !isEditing.current) {
    prevControlledValue.current = valueProp;
    const nextText = valueProp != null ? formatValue(valueProp) : "";
    if (nextText !== inputText) setInputText(nextText);
  }

  const decrementDisabled =
    disabled || readOnly || (min !== undefined && (currentValue ?? 0) <= min);
  const incrementDisabled =
    disabled || readOnly || (max !== undefined && (currentValue ?? 0) >= max);

  return (
    <InputGroup className={className} {...props}>
      <InputGroupButton
        aria-label={t("ui.numberInput.decrease")}
        tabIndex={-1}
        disabled={decrementDisabled}
        onClick={() => applyStep(-step)}
        className="rounded-e-none"
      >
        <Minus aria-hidden="true" />
      </InputGroupButton>
      <InputGroupInput
        ref={ref}
        type="text"
        inputMode="decimal"
        role="spinbutton"
        aria-valuenow={currentValue ?? undefined}
        aria-valuemin={min}
        aria-valuemax={max}
        id={id}
        name={name}
        value={inputText}
        placeholder={placeholder}
        disabled={disabled}
        readOnly={readOnly}
        aria-label={ariaLabel}
        aria-labelledby={ariaLabelledby}
        aria-describedby={ariaDescribedby}
        aria-invalid={ariaInvalid}
        aria-required={ariaRequired}
        className="text-center"
        onChange={handleChange}
        onKeyDown={handleKeyDown}
        onBlur={handleBlur}
      />
      <InputGroupButton
        aria-label={t("ui.numberInput.increase")}
        tabIndex={-1}
        disabled={incrementDisabled}
        onClick={() => applyStep(step)}
        className="rounded-s-none"
      >
        <Plus aria-hidden="true" />
      </InputGroupButton>
    </InputGroup>
  );
});
