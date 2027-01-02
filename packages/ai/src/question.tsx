"use client";

/**
 * Question — a card in which the agent asks the user something mid-run, with
 * options to pick and an optional free-text answer. Presentation only (D5): the
 * answer goes to the host through `onAnswer`.
 *
 * Not `ApprovalCard` (may this tool call run?), not `MessageForm` (a
 * model-emitted form with several fields), not `Suggestion` (a prompt shortcut).
 */

import {
  Button,
  Card,
  Checkbox,
  Input,
  RadioGroup,
  RadioGroupItem,
  StatusBadge,
  useLocale,
} from "@elabs-ai/components-ui";
import { cn } from "@elabs-ai/components-ui/lib/cn";
import { useControllableState } from "@radix-ui/react-use-controllable-state";
import { Check } from "lucide-react";
import {
  createContext,
  forwardRef,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
  type FormEvent,
  type HTMLAttributes,
  type KeyboardEvent,
  type ReactNode,
  type Ref,
} from "react";

export type QuestionMode = "single" | "multiple";

export interface QuestionAnswerValue {
  /** The `value`s of the chosen options. At most one in `single` mode. */
  values: string[];
  /** The typed text, when the free-text "other" choice was chosen. */
  other?: string;
}

/** Stands for the free-text choice in the selection; never reaches the host. */
const OTHER = "__question-other__";

interface QuestionContextValue {
  mode: QuestionMode;
  /** Set once the question is answered. */
  answer: QuestionAnswerValue | null;
  disabled: boolean;
  selected: string[];
  setSelected: (selected: string[]) => void;
  otherText: string;
  setOtherText: (text: string) => void;
  canSubmit: boolean;
  promptId: string;
}

const QuestionContext = createContext<QuestionContextValue | null>(null);

const useQuestion = () => {
  const context = useContext(QuestionContext);
  if (!context) throw new Error("Question parts must be used within <Question>");
  return context;
};

export type QuestionProps = Omit<ComponentProps<"div">, "onSubmit"> & {
  /** One choice or several. @default "single" */
  mode?: QuestionMode;
  /**
   * Controlled answer: `null` while open, the value once answered. Omit it and
   * the card marks itself answered on submit.
   */
  answer?: QuestionAnswerValue | null;
  /** Uncontrolled starting answer, for a question restored from history. */
  defaultAnswer?: QuestionAnswerValue;
  /** The user submitted an answer. */
  onAnswer?: (answer: QuestionAnswerValue) => void;
  /** The question can be read but not answered (e.g. the run was stopped). */
  disabled?: boolean;
  /** Text of the status badge on an answered card. Defaults to the badge's own label. */
  answeredLabel?: ReactNode;
};

export const Question = forwardRef<HTMLDivElement, QuestionProps>(function Question(
  {
    mode = "single",
    answer: answerProp,
    defaultAnswer,
    onAnswer,
    disabled = false,
    answeredLabel,
    className,
    children,
    ...props
  },
  ref,
) {
  const promptId = useId();
  const [selected, setSelected] = useState<string[]>([]);
  const [otherText, setOtherText] = useState("");
  const [answer, setAnswer] = useControllableState<QuestionAnswerValue | null>({
    prop: answerProp,
    defaultProp: defaultAnswer ?? null,
    onChange: (next) => {
      if (next) onAnswer?.(next);
    },
  });
  const otherChosen = selected.includes(OTHER);
  // A controlling host may take a while to hand the answer back: send it once.
  const [sent, setSent] = useState(false);
  const sentRef = useRef(false);
  const canSubmit = !sent && selected.length > 0 && (!otherChosen || otherText.trim() !== "");

  // Submitting removes the control that had focus; keep it on the card.
  const formRef = useRef<HTMLFormElement>(null);
  const submittedRef = useRef(false);
  useEffect(() => {
    if (!answer) {
      // Open again (a host reset the answer): it can be sent again.
      sentRef.current = false;
      setSent(false);
      return;
    }
    if (!submittedRef.current) return;
    submittedRef.current = false;
    // Only if the reader has not moved on, e.g. to the composer.
    const active = document.activeElement;
    if (!active || active === document.body || formRef.current?.contains(active)) {
      formRef.current?.focus();
    }
  }, [answer]);

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    // A chat card may sit inside a host's own form.
    event.stopPropagation();
    if (disabled || answer || sentRef.current || !canSubmit) return;
    const next: QuestionAnswerValue = {
      values: selected.filter((value) => value !== OTHER),
      ...(otherChosen ? { other: otherText.trim() } : null),
    };
    submittedRef.current = true;
    sentRef.current = true;
    setSent(true);
    setAnswer(next);
  };

  const context = useMemo<QuestionContextValue>(
    () => ({
      mode,
      answer,
      disabled,
      selected,
      setSelected,
      otherText,
      setOtherText,
      canSubmit,
      promptId,
    }),
    [mode, answer, disabled, selected, otherText, canSubmit, promptId],
  );

  return (
    <QuestionContext.Provider value={context}>
      <Card
        ref={ref}
        aria-labelledby={promptId}
        className={cn("w-full p-4", className)}
        data-slot="question"
        data-state={answer ? "answered" : "open"}
        role="group"
        {...props}
      >
        <form
          ref={formRef}
          className="focus-ring flex flex-col items-stretch gap-3 rounded-md"
          noValidate
          onSubmit={handleSubmit}
          tabIndex={-1}
        >
          {answer ? (
            <StatusBadge className="self-start" status="complete">
              {answeredLabel}
            </StatusBadge>
          ) : null}
          {children}
        </form>
      </Card>
    </QuestionContext.Provider>
  );
});

export type QuestionPromptProps = ComponentProps<"p">;

/** The question itself; it names the card and the option group. */
export const QuestionPrompt = forwardRef<HTMLParagraphElement, QuestionPromptProps>(
  function QuestionPrompt({ className, ...props }, ref) {
    const { promptId } = useQuestion();
    return (
      <p
        ref={ref}
        className={cn("text-subtitle break-words", className)}
        data-slot="question-prompt"
        id={promptId}
        {...props}
      />
    );
  },
);

export type QuestionOptionsProps = Omit<ComponentProps<"div">, "dir" | "defaultValue" | "onChange">;

/** Holds the `QuestionOption`s and the optional `QuestionOther`. */
export const QuestionOptions = forwardRef<HTMLDivElement, QuestionOptionsProps>(
  function QuestionOptions({ className, ...props }, ref) {
    const { mode, answer, disabled, selected, setSelected, promptId } = useQuestion();
    const shared = {
      "aria-labelledby": promptId,
      className: cn("grid gap-2", className),
      "data-slot": "question-options",
    };

    if (answer) return <div ref={ref} role="list" {...shared} {...props} />;
    if (mode === "multiple") return <div ref={ref} role="group" {...shared} {...props} />;
    return (
      <RadioGroup
        ref={ref}
        disabled={disabled}
        onValueChange={(value) => setSelected([value])}
        value={selected[0] ?? ""}
        {...shared}
        {...props}
      />
    );
  },
);

// Radix swallows Enter on radios and checkboxes; here it chooses, like Space.
// On capture: the radio item replaces a plain `onKeyDown` with its own.
const chooseOnEnter = (event: KeyboardEvent<HTMLButtonElement>) => {
  if (event.key !== "Enter") return;
  event.preventDefault();
  event.currentTarget.click();
};

interface ChoiceProps extends Omit<ComponentProps<"label">, "children"> {
  value: string;
  label: ReactNode;
  description?: ReactNode;
}

const Choice = forwardRef<HTMLLabelElement, ChoiceProps>(function Choice(
  { value, label, description, className, ...props },
  ref,
) {
  const { mode, disabled, selected, setSelected } = useQuestion();
  const id = useId();
  const labelId = `${id}-label`;
  const descriptionId = description ? `${id}-description` : undefined;
  const control = {
    "aria-describedby": descriptionId,
    "aria-labelledby": labelId,
    className: "mt-0.5",
    id,
    onKeyDownCapture: chooseOnEnter,
  };

  return (
    <label
      ref={ref}
      className={cn(
        "flex items-start gap-3 rounded-lg border border-border p-3",
        "has-[[data-state=checked]]:border-primary",
        className,
      )}
      data-slot="question-option"
      htmlFor={id}
      {...props}
    >
      {mode === "multiple" ? (
        <Checkbox
          {...control}
          checked={selected.includes(value)}
          disabled={disabled}
          onCheckedChange={(checked) =>
            setSelected(
              checked === true ? [...selected, value] : selected.filter((item) => item !== value),
            )
          }
        />
      ) : (
        <RadioGroupItem {...control} value={value} />
      )}
      <span className="grid min-w-0 flex-1 gap-1">
        <span className="text-body font-medium break-words" id={labelId}>
          {label}
        </span>
        {description ? (
          <span
            className="text-meta text-muted-foreground break-words"
            data-slot="question-option-description"
            id={descriptionId}
          >
            {description}
          </span>
        ) : null}
      </span>
    </label>
  );
});

interface ChosenRowProps extends HTMLAttributes<HTMLDivElement> {
  description?: ReactNode;
}

/** A chosen option on an answered card: plain text, nothing left to operate. */
const ChosenRow = forwardRef<HTMLDivElement, ChosenRowProps>(function ChosenRow(
  { children, description, className, ...props },
  ref,
) {
  return (
    <div
      ref={ref}
      className={cn("flex items-start gap-3 rounded-lg border border-border p-3", className)}
      data-slot="question-answer"
      role="listitem"
      {...props}
    >
      <Check aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-success" />
      <div className="grid min-w-0 flex-1 gap-1">
        <span className="text-body font-medium break-words">{children}</span>
        {description ? (
          <span className="text-meta text-muted-foreground break-words">{description}</span>
        ) : null}
      </div>
    </div>
  );
});

export type QuestionOptionProps = ChoiceProps;

/**
 * One choice. On an answered card only the chosen ones stay, as plain rows:
 * `ref` and the other props land on that row.
 */
export const QuestionOption = forwardRef<HTMLElement, QuestionOptionProps>(
  function QuestionOption(props, ref) {
    const { answer } = useQuestion();
    if (!answer) return <Choice ref={ref as Ref<HTMLLabelElement>} {...props} />;
    if (!answer.values.includes(props.value)) return null;
    const { value: _value, label, htmlFor: _htmlFor, description, ...rest } = props;
    return (
      <ChosenRow
        ref={ref as Ref<HTMLDivElement>}
        description={description}
        {...(rest as HTMLAttributes<HTMLDivElement>)}
      >
        {label}
      </ChosenRow>
    );
  },
);

export type QuestionOtherProps = Omit<ComponentProps<"div">, "children"> & {
  /** Names the free-text choice and its text field. */
  label: string;
  description?: ReactNode;
  /** Hint inside the text field. */
  placeholder?: string;
};

/** The free-text choice. Choosing it shows a text field; an empty field cannot be submitted. */
export const QuestionOther = forwardRef<HTMLDivElement, QuestionOtherProps>(function QuestionOther(
  { label, description, placeholder, className, ...props },
  ref,
) {
  const { answer, disabled, selected, otherText, setOtherText } = useQuestion();

  if (answer) {
    return answer.other ? (
      <ChosenRow ref={ref} className={className} description={label} {...props}>
        {answer.other}
      </ChosenRow>
    ) : null;
  }

  return (
    <div ref={ref} className={cn("grid gap-2", className)} data-slot="question-other" {...props}>
      <Choice description={description} label={label} value={OTHER} />
      {selected.includes(OTHER) ? (
        <Input
          aria-label={label}
          data-slot="question-other-input"
          disabled={disabled}
          onChange={(event) => setOtherText(event.target.value)}
          placeholder={placeholder}
          value={otherText}
        />
      ) : null}
    </div>
  );
});

export type QuestionSubmitProps = ComponentProps<typeof Button>;

/** Sends the answer. Gone once answered; inert while nothing is chosen. */
export const QuestionSubmit = forwardRef<HTMLButtonElement, QuestionSubmitProps>(
  function QuestionSubmit({ className, children, disabled: disabledProp, ...props }, ref) {
    const { answer, disabled, canSubmit } = useQuestion();
    const { t } = useLocale();
    if (answer) return null;
    return (
      <Button
        ref={ref}
        aria-disabled={!canSubmit || undefined}
        className={cn("self-end aria-disabled:opacity-50", className)}
        data-slot="question-submit"
        disabled={disabled || disabledProp}
        type="submit"
        {...props}
      >
        {children ?? t("ai.promptInput.submit")}
      </Button>
    );
  },
);
