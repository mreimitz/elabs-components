import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createRef } from "react";

import {
  Question,
  QuestionOption,
  QuestionOptions,
  QuestionOther,
  QuestionPrompt,
  QuestionSubmit,
  type QuestionProps,
} from "./question";

const card = (props: QuestionProps = {}) => (
  <Question {...props}>
    <QuestionPrompt>Which database?</QuestionPrompt>
    <QuestionOptions>
      <QuestionOption description="Relational." label="PostgreSQL" value="postgres" />
      <QuestionOption label="SQLite" value="sqlite" />
      <QuestionOther label="Something else" />
    </QuestionOptions>
    <QuestionSubmit />
  </Question>
);

const submit = () => screen.getByRole("button", { name: "Submit" });

describe("Question", () => {
  it("names the card and its group by the prompt, and describes an option", () => {
    const ref = createRef<HTMLDivElement>();
    render(
      <Question ref={ref} className="extra">
        <QuestionPrompt>Which database?</QuestionPrompt>
        <QuestionOptions>
          <QuestionOption description="Relational." label="PostgreSQL" value="postgres" />
        </QuestionOptions>
      </Question>,
    );
    expect(screen.getByRole("group", { name: "Which database?" })).toBe(ref.current);
    expect(ref.current).toHaveClass("extra");
    expect(ref.current).toHaveAttribute("data-slot", "question");
    expect(screen.getByRole("radiogroup", { name: "Which database?" })).toBeInTheDocument();
    const radio = screen.getByRole("radio");
    expect(radio).toHaveAccessibleName("PostgreSQL");
    expect(radio).toHaveAccessibleDescription("Relational.");
  });

  it("sends one value in single mode and shows only the chosen option", async () => {
    const onAnswer = vi.fn();
    render(card({ onAnswer }));
    await userEvent.click(screen.getByText("Relational."));
    await userEvent.click(screen.getByRole("radio", { name: "SQLite" }));
    await userEvent.click(submit());

    expect(onAnswer).toHaveBeenCalledExactlyOnceWith({ values: ["sqlite"] });
    expect(screen.getByRole("listitem")).toHaveTextContent("SQLite");
    expect(screen.queryByText("PostgreSQL")).toBeNull();
    expect(screen.queryByRole("radio")).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("does nothing while nothing is chosen", async () => {
    const onAnswer = vi.fn();
    render(card({ onAnswer }));
    expect(submit()).toHaveAttribute("aria-disabled", "true");
    await userEvent.click(submit());
    expect(onAnswer).not.toHaveBeenCalled();
  });

  it("requires text for the free-text choice, then sends it trimmed", async () => {
    const onAnswer = vi.fn();
    render(card({ onAnswer }));
    await userEvent.click(screen.getByRole("radio", { name: "Something else" }));
    expect(submit()).toHaveAttribute("aria-disabled", "true");
    await userEvent.type(screen.getByRole("textbox", { name: "Something else" }), " Redis {Enter}");
    expect(onAnswer).toHaveBeenCalledExactlyOnceWith({ values: [], other: "Redis" });
  });

  it.each([
    ["single", "radio"],
    ["multiple", "checkbox"],
  ] as const)("chooses with Enter in %s mode", async (mode, role) => {
    render(card({ mode }));
    await userEvent.tab();
    const first = screen.getByRole(role, { name: "PostgreSQL" });
    expect(first).toHaveFocus();
    expect(first).not.toBeChecked();
    await userEvent.keyboard("{Enter}");
    expect(first).toBeChecked();
  });

  it("sends several values in multiple mode", async () => {
    const onAnswer = vi.fn();
    render(card({ mode: "multiple", onAnswer }));
    await userEvent.click(screen.getByRole("checkbox", { name: "PostgreSQL" }));
    await userEvent.click(screen.getByRole("checkbox", { name: "SQLite" }));
    await userEvent.click(submit());
    expect(onAnswer).toHaveBeenCalledExactlyOnceWith({ values: ["postgres", "sqlite"] });
  });

  it("stays open until a controlling host hands the answer back", async () => {
    const onAnswer = vi.fn();
    const { rerender } = render(card({ answer: null, onAnswer }));
    await userEvent.click(screen.getByRole("radio", { name: "SQLite" }));
    await userEvent.click(submit());
    expect(onAnswer).toHaveBeenCalledOnce();
    expect(submit()).toBeInTheDocument();

    rerender(card({ answer: { values: ["sqlite"] }, onAnswer }));
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByRole("listitem")).toHaveTextContent("SQLite");
  });

  it("sends once while a controlling host has not answered, and again after a reset", async () => {
    const onAnswer = vi.fn();
    const { rerender } = render(card({ answer: null, onAnswer }));
    await userEvent.click(screen.getByRole("radio", { name: "SQLite" }));
    await userEvent.click(submit());
    await userEvent.click(submit());
    expect(onAnswer).toHaveBeenCalledOnce();
    expect(submit()).toHaveAttribute("aria-disabled", "true");
    expect(submit()).toBeEnabled();

    rerender(card({ answer: { values: ["sqlite"] }, onAnswer }));
    rerender(card({ answer: null, onAnswer }));
    await userEvent.click(submit());
    expect(onAnswer).toHaveBeenCalledTimes(2);
  });

  it("takes focus when answered, unless the reader has moved on", async () => {
    const tree = (answer: QuestionProps["answer"]) => (
      <>
        {card({ answer })}
        <input aria-label="Composer" />
      </>
    );
    const { rerender } = render(tree(null));
    await userEvent.click(screen.getByRole("radio", { name: "SQLite" }));
    await userEvent.click(submit());
    await userEvent.click(screen.getByRole("textbox", { name: "Composer" }));
    rerender(tree({ values: ["sqlite"] }));
    expect(screen.getByRole("textbox", { name: "Composer" })).toHaveFocus();
  });

  it("keeps focus on the card after a submit that removes the button", async () => {
    render(card());
    await userEvent.click(screen.getByRole("radio", { name: "SQLite" }));
    await userEvent.click(submit());
    expect(screen.getByRole("group", { name: "Which database?" })).toContainElement(
      document.activeElement as HTMLElement,
    );
  });

  it("keeps ref, className and other props on the answered rows", () => {
    const option = createRef<HTMLElement>();
    const other = createRef<HTMLDivElement>();
    render(
      <Question defaultAnswer={{ values: ["sqlite"], other: "Redis" }} mode="multiple">
        <QuestionPrompt>Which database?</QuestionPrompt>
        <QuestionOptions>
          <QuestionOption
            ref={option}
            className="mine"
            data-testid="option"
            label="SQLite"
            value="sqlite"
          />
          <QuestionOther ref={other} className="theirs" data-testid="other" label="Other" />
        </QuestionOptions>
      </Question>,
    );
    expect(screen.getByTestId("option")).toBe(option.current);
    expect(option.current).toHaveClass("mine");
    expect(screen.getByTestId("other")).toBe(other.current);
    expect(other.current).toHaveClass("theirs");
  });

  it("cannot be answered when disabled", () => {
    render(card({ disabled: true }));
    for (const radio of screen.getAllByRole("radio")) expect(radio).toBeDisabled();
    expect(submit()).toBeDisabled();
  });
});
