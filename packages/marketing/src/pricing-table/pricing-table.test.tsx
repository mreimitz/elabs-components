import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { PricingTable } from "./pricing-table";

const plans = [
  { name: "Free", price: "€0", period: "a month" },
  { name: "Team", featured: true, action: { label: "Start", href: "#start" } },
];
const groups = [
  { label: "Core", features: [{ label: "Users", hint: "People who log in.", values: ["1", 10] }] },
  {
    label: "More",
    features: [
      { label: "History", values: [false, true] },
      { label: "API", values: [] },
    ],
  },
];

describe("PricingTable", () => {
  it("is a table with a heading for each plan, group and feature", () => {
    render(<PricingTable plans={plans} groups={groups} />);
    const table = within(screen.getByRole("table", { name: "Features by plan" }));
    expect(table.getAllByRole("columnheader").map((cell) => cell.textContent)).toEqual([
      "Feature",
      "Free€0a month",
      "TeamMost popularStart",
    ]);
    const row = (name: RegExp) =>
      within(table.getByRole("row", { name }))
        .getAllByRole("cell")
        .map((cell) => cell.textContent);
    expect(row(/^Users/)).toEqual(["1", "10"]);
    expect(row(/^History/)).toEqual(["Not included", "Included"]);
    expect(row(/^API/)).toEqual(["—", "—"]);
  });

  it("says the same on one card for each plan", () => {
    const { container } = render(
      <PricingTable
        plans={plans}
        groups={groups}
        labels={{ included: "Ja", featured: "Beliebt" }}
      />,
    );
    const cards = container.querySelectorAll("[data-slot=pricing-table-cards] > li");
    expect(cards).toHaveLength(2);
    expect(cards[1]).toHaveTextContent("TeamBeliebtStartCoreUsers10MoreHistoryJaAPI—");
  });
});
