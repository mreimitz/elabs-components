import { createRef } from "react";
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { NumberInput } from "./number-input";
import { LocaleProvider } from "../locale-provider";

describe("NumberInput", () => {
  it("renders a spinbutton input", () => {
    render(<NumberInput aria-label="Quantity" defaultValue={5} />);
    expect(screen.getByRole("spinbutton", { name: "Quantity" })).toBeInTheDocument();
  });

  it("renders Increase and Decrease buttons", () => {
    render(<NumberInput aria-label="Qty" />);
    expect(screen.getByRole("button", { name: "Decrease" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Increase" })).toBeInTheDocument();
  });

  it("increments value when Increase is clicked (uncontrolled)", async () => {
    const onValueChange = vi.fn();
    render(<NumberInput aria-label="Qty" defaultValue={3} onValueChange={onValueChange} />);
    await userEvent.click(screen.getByRole("button", { name: "Increase" }));
    expect(onValueChange).toHaveBeenCalledWith(4);
  });

  it("decrements value when Decrease is clicked (uncontrolled)", async () => {
    const onValueChange = vi.fn();
    render(<NumberInput aria-label="Qty" defaultValue={3} onValueChange={onValueChange} />);
    await userEvent.click(screen.getByRole("button", { name: "Decrease" }));
    expect(onValueChange).toHaveBeenCalledWith(2);
  });

  it("clamps to max on Increase at boundary", async () => {
    const onValueChange = vi.fn();
    render(
      <NumberInput
        aria-label="Qty"
        defaultValue={10}
        min={0}
        max={10}
        onValueChange={onValueChange}
      />,
    );
    const increaseBtn = screen.getByRole("button", { name: "Increase" });
    expect(increaseBtn).toBeDisabled();
  });

  it("clamps to min on Decrease at boundary", async () => {
    render(<NumberInput aria-label="Qty" defaultValue={0} min={0} max={10} />);
    expect(screen.getByRole("button", { name: "Decrease" })).toBeDisabled();
  });

  it("is disabled when disabled prop is set", () => {
    render(<NumberInput aria-label="Qty" defaultValue={5} disabled />);
    expect(screen.getByRole("spinbutton", { name: "Qty" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Increase" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Decrease" })).toBeDisabled();
  });

  it("clamps value on blur when clamp=true", async () => {
    const onValueChange = vi.fn();
    render(
      <NumberInput
        aria-label="Qty"
        defaultValue={5}
        min={0}
        max={10}
        onValueChange={onValueChange}
      />,
    );
    const input = screen.getByRole("spinbutton", { name: "Qty" });
    await userEvent.clear(input);
    await userEvent.type(input, "99");
    await userEvent.tab(); // trigger blur
    expect(onValueChange).toHaveBeenLastCalledWith(10);
  });

  it("calls onValueChange with null when cleared and blurred", async () => {
    const onValueChange = vi.fn();
    render(<NumberInput aria-label="Qty" defaultValue={5} onValueChange={onValueChange} />);
    const input = screen.getByRole("spinbutton", { name: "Qty" });
    await userEvent.clear(input);
    await userEvent.tab();
    expect(onValueChange).toHaveBeenLastCalledWith(null);
  });

  it("responds to keyboard ArrowUp/ArrowDown", async () => {
    const onValueChange = vi.fn();
    render(<NumberInput aria-label="Qty" defaultValue={5} onValueChange={onValueChange} />);
    const input = screen.getByRole("spinbutton", { name: "Qty" });
    input.focus();
    await userEvent.keyboard("{ArrowUp}");
    expect(onValueChange).toHaveBeenLastCalledWith(6);
    await userEvent.keyboard("{ArrowDown}");
    expect(onValueChange).toHaveBeenLastCalledWith(5);
  });

  it("forwards the ref to the underlying <input>, not the wrapper", () => {
    const ref = createRef<HTMLInputElement>();
    render(<NumberInput aria-label="Qty" defaultValue={5} ref={ref} />);
    expect(ref.current).toBeInstanceOf(HTMLInputElement);
    expect(ref.current).toBe(screen.getByRole("spinbutton", { name: "Qty" }));
  });

  it("does not hard-fix a width — the caller's className is not fighting a default", () => {
    render(<NumberInput aria-label="Qty" defaultValue={5} className="w-24" />);
    const group = screen.getByRole("group");
    expect(group.className).not.toMatch(/\bw-36\b/);
    expect(group.className).toMatch(/\bw-24\b/);
  });

  it("rounds fp-noisy step increments to the step's precision (0.1 + 0.1 + 0.1)", async () => {
    const onValueChange = vi.fn();
    render(
      <NumberInput aria-label="Amount" defaultValue={0} step={0.1} onValueChange={onValueChange} />,
    );
    const increaseBtn = screen.getByRole("button", { name: "Increase" });
    await userEvent.click(increaseBtn);
    await userEvent.click(increaseBtn);
    await userEvent.click(increaseBtn);
    expect(onValueChange).toHaveBeenLastCalledWith(0.3);
  });

  it("parses a locale-formatted number using the active locale's separators (de-DE: comma decimal)", async () => {
    const onValueChange = vi.fn();
    render(
      <LocaleProvider locale="de-DE">
        <NumberInput
          aria-label="Betrag"
          defaultValue={0}
          step={0.1}
          onValueChange={onValueChange}
        />
      </LocaleProvider>,
    );
    const input = screen.getByRole("spinbutton", { name: "Betrag" });
    await userEvent.clear(input);
    await userEvent.type(input, "1.234,5");
    await userEvent.tab();
    expect(onValueChange).toHaveBeenLastCalledWith(1234.5);
  });

  it("commits a typed decimal with the default step instead of rounding it to the step", async () => {
    const onValueChange = vi.fn();
    render(<NumberInput aria-label="Qty" defaultValue={1} onValueChange={onValueChange} />);
    const input = screen.getByRole("spinbutton", { name: "Qty" });
    await userEvent.clear(input);
    await userEvent.type(input, "2.5");
    await userEvent.tab();
    expect(onValueChange).toHaveBeenLastCalledWith(2.5);
    expect(input).toHaveValue("2.5");
  });

  it.each<{
    name: string;
    locale: string;
    formatOptions: Intl.NumberFormatOptions;
    value: number;
  }>([
    { name: "percent", locale: "en-US", formatOptions: { style: "percent" }, value: 0.6 },
    { name: "percent (de-DE)", locale: "de-DE", formatOptions: { style: "percent" }, value: 0.6 },
    {
      name: "currency",
      locale: "en-US",
      formatOptions: { style: "currency", currency: "USD" },
      value: 1234.5,
    },
    {
      name: "currency (de-DE)",
      locale: "de-DE",
      formatOptions: { style: "currency", currency: "EUR" },
      value: -1234.5,
    },
    {
      name: "accounting currency",
      locale: "en-US",
      formatOptions: { style: "currency", currency: "USD", currencySign: "accounting" },
      value: -1234.5,
    },
    {
      name: "currency (da-DK, a symbol that holds the group separator)",
      locale: "da-DK",
      formatOptions: { style: "currency", currency: "DKK" },
      value: 1234.5,
    },
    {
      name: "unit",
      locale: "en-US",
      formatOptions: { style: "unit", unit: "kilometer-per-hour" },
      value: 80,
    },
    { name: "minus sign (sv-SE)", locale: "sv-SE", formatOptions: {}, value: -1234567.5 },
    { name: "Arabic digits", locale: "ar-EG", formatOptions: {}, value: -1234.5 },
  ])("reads back its own $name output", async ({ locale, formatOptions, value }) => {
    const onValueChange = vi.fn();
    render(
      <LocaleProvider locale={locale}>
        <NumberInput
          aria-label="Amount"
          defaultValue={0}
          formatOptions={formatOptions}
          onValueChange={onValueChange}
        />
      </LocaleProvider>,
    );
    const input = screen.getByRole("spinbutton", { name: "Amount" });
    const text = new Intl.NumberFormat(locale, formatOptions).format(value);
    await userEvent.clear(input);
    await userEvent.type(input, text);
    await userEvent.tab();
    expect(onValueChange).toHaveBeenLastCalledWith(value);
    expect(input).toHaveValue(text);
  });

  it("reads a bare number in a percent field as a percentage", async () => {
    const onValueChange = vi.fn();
    render(
      <NumberInput
        aria-label="Share"
        defaultValue={0.1}
        formatOptions={{ style: "percent" }}
        onValueChange={onValueChange}
      />,
    );
    const input = screen.getByRole("spinbutton", { name: "Share" });
    await userEvent.clear(input);
    await userEvent.type(input, "60");
    await userEvent.tab();
    expect(onValueChange).toHaveBeenLastCalledWith(0.6);
    expect(input).toHaveValue("60%");
  });

  it.each(["$", "abc", "12abc"])("reverts %j, which holds no readable number", async (text) => {
    const onValueChange = vi.fn();
    render(
      <NumberInput
        aria-label="Price"
        defaultValue={5}
        formatOptions={{ style: "currency", currency: "USD" }}
        onValueChange={onValueChange}
      />,
    );
    const input = screen.getByRole("spinbutton", { name: "Price" });
    await userEvent.clear(input);
    await userEvent.type(input, text);
    await userEvent.tab();
    expect(onValueChange).not.toHaveBeenCalled();
    expect(input).toHaveValue("$5.00");
  });

  it("does not call onValueChange on a blur that changed nothing", async () => {
    const onValueChange = vi.fn();
    render(
      <>
        <NumberInput aria-label="Qty" defaultValue={5} onValueChange={onValueChange} />
        <NumberInput aria-label="Empty" onValueChange={onValueChange} />
        {/* Holds more digits than the format shows — a blur must not drop them. */}
        <NumberInput
          aria-label="Price"
          defaultValue={12.3456}
          formatOptions={{ style: "currency", currency: "USD" }}
          onValueChange={onValueChange}
        />
      </>,
    );
    await userEvent.tab();
    expect(screen.getByRole("spinbutton", { name: "Qty" })).toHaveFocus();
    await userEvent.tab();
    await userEvent.tab();
    await userEvent.tab();
    expect(onValueChange).not.toHaveBeenCalled();
  });

  it("still clamps an out-of-range value on an untouched blur", async () => {
    const onValueChange = vi.fn();
    render(
      <NumberInput aria-label="Qty" defaultValue={50} max={10} onValueChange={onValueChange} />,
    );
    await userEvent.tab();
    await userEvent.tab();
    expect(onValueChange.mock.calls).toEqual([[10]]);
  });

  it("takes the precision from formatOptions, or from `precision` when it is set", async () => {
    const onValueChange = vi.fn();
    render(
      <>
        <NumberInput
          aria-label="Price"
          formatOptions={{ style: "currency", currency: "USD" }}
          onValueChange={onValueChange}
        />
        <NumberInput aria-label="Whole" precision={0} onValueChange={onValueChange} />
        <NumberInput
          aria-label="Share"
          precision={3}
          formatOptions={{ style: "percent" }}
          onValueChange={onValueChange}
        />
      </>,
    );
    await userEvent.type(screen.getByRole("spinbutton", { name: "Price" }), "1.005");
    await userEvent.tab();
    expect(onValueChange).toHaveBeenLastCalledWith(1.01);
    await userEvent.type(screen.getByRole("spinbutton", { name: "Whole" }), "2.5");
    await userEvent.tab();
    expect(onValueChange).toHaveBeenLastCalledWith(3);
    const share = screen.getByRole("spinbutton", { name: "Share" });
    await userEvent.type(share, "12.5");
    await userEvent.tab();
    expect(onValueChange).toHaveBeenLastCalledWith(0.125);
    expect(share).toHaveValue("12.5%");
  });
});
