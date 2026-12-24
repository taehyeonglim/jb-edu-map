import { WebMercatorViewport } from "@deck.gl/core";
import { render, screen, within } from "@testing-library/react";
import { withNuqsTestingAdapter } from "nuqs/adapters/testing";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import SchoolHud from "@/components/map/SchoolHud";
import { DataProvider, useData } from "@/lib/data/DataProvider";
import { YearProvider } from "@/lib/history/YearProvider";
import { buildMapMetric } from "@/lib/mapMetrics";
import { serveData } from "./serveData";

beforeEach(() => { vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} }); });
afterEach(() => vi.unstubAllGlobals());

function Card({ indicator }: { indicator: string }) {
  const data = useData();
  if (data.status !== "ready") return null;
  const school = data.bundle.schools.schools.find((one) => one.name === "전주초등학교")!;
  const viewport = new WebMercatorViewport({ width: 1440, height: 900, longitude: school.lng!, latitude: school.lat!, zoom: 14 });
  return <SchoolHud school={school} viewport={viewport} metric={buildMapMetric(data.bundle, indicator, null)} onClose={() => {}} />;
}
async function open(indicator: string) {
  serveData();
  render(<DataProvider><YearProvider><Card indicator={indicator} /></YearProvider></DataProvider>, { wrapper: withNuqsTestingAdapter({ hasMemory: true }) });
  return within(await screen.findByRole("region", { name: "선택한 학교" }));
}
const onMap = (card: Awaited<ReturnType<typeof open>>) => card.getAllByRole("term").map((term) => term.textContent).filter((text) => text!.includes("지도에 표시 중"));

it.each([
  ["students_total", "학생", "학생수"],
  ["classes_total", "학급", "학급수"],
  ["teachers_total", "교원", "교원수"],
])("지도가 %s를 보여주면 %s 칸을 강조하고 같은 값을 한 번 더 쓰지 않는다", async (indicator, label, title) => {
  const card = await open(indicator);
  expect(onMap(card)).toEqual([`${label}(지도에 표시 중)`]);
  expect(card.queryByText(title, { exact: true })).toBeNull();
});

it("세 칸에 없는 지표는 아래에 따로 쓴다", async () => {
  const card = await open("students_per_class");
  expect(onMap(card)).toEqual([]);
  expect(card.getByText("학급당 학생수", { exact: true })).toBeInTheDocument();
});
