import { fireEvent, render, screen, within } from "@testing-library/react";
import { withNuqsTestingAdapter } from "nuqs/adapters/testing";
import { describe, expect, it } from "vitest";

import MetricCommandRail from "@/components/panels/MetricCommandRail";
import { GROUP_LABELS, GROUP_ORDER } from "@/lib/indicators/groups";
import { INDICATORS } from "@/lib/indicators/registry";
import { useMapQuery } from "@/lib/state/urlState";

/** Stands for the menus, links and search that change the metric from outside the rail. */
function Elsewhere() {
  const query = useMapQuery();
  return <>
    <output data-testid="metric">{query.indicatorId}</output>
    <button type="button" onClick={() => query.setIndicator("teachers_total")}>다른 곳에서 교원수로</button>
  </>;
}

const show = (searchParams = "") => render(<><MetricCommandRail /><Elsewhere /></>, { wrapper: withNuqsTestingAdapter({ searchParams, hasMemory: true }) });
const rail = () => screen.getByRole("navigation", { name: "전체 지도 지표" });
const metrics = () => within(rail()).getAllByRole("button").map((button) => button.textContent);
const labels = (group: string) => INDICATORS.filter((item) => item.group === group).map((item) => item.label);

describe("MetricCommandRail", () => {
  it("lists the group of the metric on the map, and only that one", () => {
    show("?indicator=small_schools");
    expect(within(rail()).getByRole("radio", { name: "소규모·통폐합" })).toBeChecked();
    expect(metrics()).toEqual(labels("smallSchool"));
    expect(within(rail()).getByRole("button", { name: "소규모학교 수" })).toHaveAttribute("aria-pressed", "true");
  });

  it("reaches every metric through its group without touching the map", () => {
    show();
    const seen = GROUP_ORDER.flatMap((group) => {
      fireEvent.click(within(rail()).getByRole("radio", { name: GROUP_LABELS[group] }));
      expect(within(rail()).getByRole("group", { name: GROUP_LABELS[group] })).toBeVisible();
      return metrics();
    });
    expect([...seen].sort()).toEqual(INDICATORS.map((item) => item.label).sort());
    expect(screen.getByTestId("metric")).toHaveTextContent("students_total");
  });

  it("follows the map to another group, also after someone looked elsewhere", () => {
    show();
    fireEvent.click(within(rail()).getByRole("radio", { name: "취약·특수" }));
    fireEvent.click(screen.getByRole("button", { name: "다른 곳에서 교원수로" }));
    expect(within(rail()).getByRole("radio", { name: "교원·인프라" })).toBeChecked();
    expect(within(rail()).getByRole("button", { name: "교원수" })).toHaveAttribute("aria-pressed", "true");
  });

  it("marks the group that holds the metric while another one is open", () => {
    show();
    fireEvent.click(within(rail()).getByRole("radio", { name: "취약·특수" }));
    const marked = GROUP_ORDER.filter((group) => within(rail()).getByRole("radio", { name: GROUP_LABELS[group] }).closest("label")!.dataset.current === "true");
    expect(marked).toEqual(["scale"]);
  });

  it("marks nothing while an education issue is on the map", () => {
    show("?issue=special-education&indicator=special_classes");
    expect(within(rail()).queryByRole("button", { pressed: true })).toBeNull();
    expect(rail().querySelector('[data-current="true"]')).toBeNull();
  });
});
