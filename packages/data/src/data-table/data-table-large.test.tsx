/**
 * data-table-large.test.tsx — what `DataTable` does on its own for large sets.
 *
 * Above 500 rows a table with no `enableRowVirtualization` windows itself, and a
 * mounted row is skipped while nothing it reads has changed. jsdom has no layout,
 * so a virtualized table mounts no data row here: `aria-rowcount` (virtualized
 * tables only) is the signal. The real window is covered by the stories.
 */
import { fireEvent, render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";

import { DataTable, type DataTableProps } from "./data-table";
import { createSelectionColumn } from "./data-table";
import type { ColumnDef } from "./tanstack";

interface Row {
  name: string;
  value: number;
}
const make = (length: number): Row[] =>
  Array.from({ length }, (_, i) => ({ name: `Row ${i}`, value: i }));
const columns: ColumnDef<Row>[] = [
  { accessorKey: "name", header: "Name" },
  { accessorKey: "value", header: "Value" },
];
const large = make(501);

let warn: MockInstance<typeof console.warn>;
beforeEach(() => {
  warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
});
afterEach(() => {
  warn.mockRestore();
});

const isVirtualized = (container: HTMLElement) =>
  container.querySelector("table")!.hasAttribute("aria-rowcount");
const bodyRows = (container: HTMLElement) => container.querySelectorAll("tbody tr").length;
const forcedOffWarnings = () =>
  warn.mock.calls.filter(([message]) =>
    String(message).includes("enableRowVirtualization={false}"),
  );

describe("DataTable — automatic virtualization", () => {
  it("switches on above 500 rows, not at 500", () => {
    expect(isVirtualized(render(<DataTable columns={columns} data={make(500)} />).container)).toBe(
      false,
    );
    expect(isVirtualized(render(<DataTable columns={columns} data={large} />).container)).toBe(
      true,
    );
  });

  it("an explicit value always wins, in both directions", () => {
    const off = render(
      <DataTable columns={columns} data={large} enableRowVirtualization={false} />,
    );
    expect(isVirtualized(off.container)).toBe(false);
    expect(bodyRows(off.container)).toBe(501);
    const on = render(<DataTable columns={columns} data={make(3)} enableRowVirtualization />);
    expect(isVirtualized(on.container)).toBe(true);
  });

  it.each<[string, Partial<DataTableProps<Row, unknown>>]>([
    ["enablePagination", { enablePagination: true }],
    ["manualPagination", { manualPagination: true, rowCount: 5000 }],
    ["enableRowReorder", { enableRowReorder: true, onRowReorder: () => undefined }],
    ["renderDetail", { renderDetail: () => "detail" }],
    ["onLoadMore", { onLoadMore: () => undefined, hasMore: true }],
  ])("stays off with %s, which it would disable or jump", (_, props) => {
    const { container } = render(<DataTable columns={columns} data={large} {...props} />);
    expect(isVirtualized(container)).toBe(false);
    expect(bodyRows(container)).toBeGreaterThan(0);
  });

  it("is decided on `data`, so filtering down to a few rows does not swap the table", () => {
    const { container, rerender } = render(<DataTable columns={columns} data={large} />);
    const table = container.querySelector("table");
    rerender(<DataTable columns={columns} data={large} globalFilter="Row 499" />);
    expect(container.querySelector("table")).toBe(table);
    expect(table).toHaveAttribute("aria-rowcount", "2");
  });

  it("server HTML keeps every row", () => {
    const html = renderToString(<DataTable columns={columns} data={large} />);
    expect(html.match(/<tr/g)).toHaveLength(502);
    expect(html).not.toContain("aria-rowcount");
  });

  it("warns once when it is forced off on a large set, and only then", () => {
    const { rerender } = render(
      <DataTable columns={columns} data={large} enableRowVirtualization={false} />,
    );
    rerender(<DataTable columns={columns} data={make(600)} enableRowVirtualization={false} />);
    expect(forcedOffWarnings()).toHaveLength(1);
    expect(forcedOffWarnings()[0]?.[0]).toContain("501 rows");

    warn.mockClear();
    render(<DataTable columns={columns} data={large} />);
    render(<DataTable columns={columns} data={make(500)} enableRowVirtualization={false} />);
    render(
      <DataTable columns={columns} data={large} enableRowVirtualization={false} enablePagination />,
    );
    expect(forcedOffWarnings()).toHaveLength(0);
  });
});

describe("DataTable — memoised rows", () => {
  const cell = vi.fn((value: string) => value);
  const spied: ColumnDef<Row>[] = [
    createSelectionColumn<Row>(),
    { accessorKey: "name", header: "Name", cell: ({ getValue }) => cell(getValue<string>()) },
  ];
  const data = make(20);

  it("skips every row when the parent re-renders with the same data", () => {
    const view = (title: string) => (
      <DataTable
        columns={spied}
        data={data}
        caption={title}
        onRowClick={() => undefined}
        rowClassName={() => "font-medium"}
      />
    );
    const { rerender } = render(view("a"));
    cell.mockClear();
    rerender(view("b"));
    expect(screen.getByRole("table", { name: "b" })).toBeInTheDocument();
    expect(cell).not.toHaveBeenCalled();
  });

  it("a skipped row still calls the newest onRowClick", () => {
    const first = vi.fn();
    const second = vi.fn();
    const { rerender } = render(<DataTable columns={spied} data={data} onRowClick={first} />);
    rerender(<DataTable columns={spied} data={data} onRowClick={second} />);
    fireEvent.click(screen.getByText("Row 3", { selector: "td" }));
    fireEvent.click(screen.getByRole("button", { name: "Row 4" }));
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(2);
  });

  it("re-renders a row for its class, its selection, its data and its columns", () => {
    const { container, rerender } = render(<DataTable columns={spied} data={data} />);
    const row = () => container.querySelectorAll("tbody tr")[2]!;

    rerender(<DataTable columns={spied} data={data} rowClassName={() => "bg-warning/10"} />);
    expect(row()).toHaveClass("bg-warning/10");

    fireEvent.click(row().querySelector('[role="checkbox"]')!);
    expect(row()).toHaveAttribute("data-state", "selected");
    expect(row().querySelector('[role="checkbox"]')).toHaveAttribute("aria-checked", "true");

    rerender(<DataTable columns={spied} data={data.map((r) => ({ ...r, name: `${r.name}!` }))} />);
    expect(row()).toHaveTextContent("Row 2!");

    rerender(<DataTable columns={columns} data={data} density="compact" />);
    expect(row().querySelectorAll("td")).toHaveLength(2);
    expect(row().querySelector("td")).toHaveClass("py-1");
  });

  it("moves the grid's active cell between rows", () => {
    const { container } = render(<DataTable columns={columns} data={data} interaction="grid" />);
    const at = (r: number) => container.querySelectorAll<HTMLElement>("tbody tr")[r]!.children[0]!;
    fireEvent.pointerDown(at(1));
    (at(1) as HTMLElement).focus();
    fireEvent.keyDown(at(1), { key: "ArrowDown" });
    expect(at(2)).toHaveAttribute("tabindex", "0");
    expect(at(1)).toHaveAttribute("tabindex", "-1");
  });
});
