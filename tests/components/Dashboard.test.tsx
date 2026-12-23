import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { withNuqsTestingAdapter } from "nuqs/adapters/testing";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import Dashboard from "@/components/Dashboard";
import { serveData } from "./serveData";

/** The whole app, with the table it shows where the map cannot run. */
beforeEach(() => {
  serveData();
  vi.stubGlobal("matchMedia", (media: string) => ({ matches: false, media, addEventListener() {}, removeEventListener() {} }));
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

async function open(searchParams: string) {
  let address = new URLSearchParams(searchParams);
  render(<Dashboard />, {
    wrapper: withNuqsTestingAdapter({ searchParams, hasMemory: true, onUrlUpdate: (event) => { address = event.searchParams; } }),
  });
  await screen.findByRole("group", { name: "조사 연도" });
  return { address: () => address };
}
const panel = () => screen.getByRole("complementary", { name: "학교 탐색 및 시군 통계" });
const radio = (year: number) => screen.getByRole("radio", { name: new RegExp(`^${year}`) });
/** The text of a CSV that a press on `button` saves. */
async function savedBy(button: HTMLElement) {
  const files: Blob[] = [];
  vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: (file: Blob) => { files.push(file); return "blob:"; }, revokeObjectURL() {} }));
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  await userEvent.click(button);
  return files[0].text();
}

it("shows the chosen survey, and no other date, on every part of the screen", async () => {
  await open("?year=2023&view=statistics");
  expect(document.body).toHaveTextContent("184,736");
  expect(document.body).toHaveTextContent("2023-04-01");
  expect(document.body).not.toHaveTextContent("2026-04-01");
});

it("compares two 시군 with the values of the chosen survey", async () => {
  await open("?year=2023&view=statistics&region=52110&compareRegion=52130");
  // The change since 2022 is only published for the newest survey, and says so.
  const newest = screen.getByTestId("comparison-students_change_5y");
  expect(newest).toHaveTextContent("2026-04-01");
  newest.remove();
  screen.getByText("지표별 출처와 해석 안내").closest("details")!.remove();
  expect(document.body).not.toHaveTextContent("2026-04-01");
  expect(panel()).not.toHaveTextContent("최신 값");
});

it("moves the whole screen from the trend chart too", async () => {
  await open("?year=2023&view=statistics&region=52110");
  const chart = () => within(panel()).getByRole("region", { name: "전주시 학생수 시계열 추이" });
  expect(chart()).toHaveTextContent("2023년 78,622명");
  await userEvent.click(within(chart()).getByRole("button", { name: /^2024/ }));
  await waitFor(() => expect(radio(2024)).toBeChecked());
  expect(screen.getByTestId("region-panel-current-value")).toHaveTextContent("76,763명");
});

it("keeps the students behind a change that has no year of its own", async () => {
  await open("?view=statistics&indicator=students_change_5y&region=52110");
  const chart = within(panel()).getByRole("region", { name: "전주시 학생수 시계열 추이" });
  await userEvent.click(within(chart).getByRole("button", { name: /^2022/ }));
  expect(chart).toHaveTextContent("2022년 80,259명");
});

it("shows the grades of the chosen survey under the number of students", async () => {
  await open("?year=2025&view=statistics");
  expect(await within(panel()).findByRole("region", { name: "학년별 학생수 · 전북 전체" })).toHaveTextContent("초1 9,901명");
});

it("saves the chosen survey, not the newest one", async () => {
  await open("?year=2023&view=schools");
  const csv = await savedBy(within(panel()).getByRole("button", { name: "검색 결과 CSV 저장" }));
  expect(csv).not.toContain("2026-04-01");
  expect(csv.trim().split("\r\n")).toHaveLength(1 + 778);
});

it("breaks special education down with the numbers of that year", async () => {
  await open("?year=2023&view=statistics&indicator=special_students");
  const chart = await within(panel()).findByRole("region", { name: /일반학교·특수학교 학생 수/ });
  // 특수학교 1,120 in 2023; 1,321 in 2026.
  expect(chart).toHaveTextContent("1,120명");
});

it("lists the education questions with the newest survey whatever year is shown", async () => {
  await open("?year=2023&view=issues");
  expect(await within(panel()).findByText("우리 지역 교육, 어디부터 살펴볼까요?")).toBeInTheDocument();
  expect(panel()).toHaveTextContent("2026-04-01");
  expect(panel()).not.toHaveTextContent("2023-04-01");
});

it("keeps a selected school open in a year it did not exist", async () => {
  const { address } = await open("?year=2025&school=kedi:450063186");
  const card = await screen.findByRole("region", { name: "선택한 학교" });
  expect(card).toHaveTextContent("덕유샘학교");
  expect(card).toHaveTextContent("2026년 조사부터 있는 학교");
  expect(card).toHaveTextContent("자료 없음");
  await userEvent.click(radio(2026));
  await waitFor(() => expect(screen.getByRole("region", { name: "선택한 학교" })).toHaveTextContent("16명"));
  expect(address().get("school")).toBe("kedi:450063186");
});

it("follows a school that has closed since, and says what happened to it", async () => {
  const { address } = await open("?year=2024&school=closed:geumam-gunsan");
  const card = () => screen.getByRole("region", { name: "선택한 학교" });
  await waitFor(() => expect(card()).toHaveTextContent("금암초등학교"));
  expect(card()).toHaveTextContent("14명");
  expect(card()).toHaveTextContent("2025년 조사부터 폐교");
  expect(card()).toHaveTextContent("위치 근사 · 서수면 중심");
  await userEvent.click(radio(2026));
  await waitFor(() => expect(card()).toHaveTextContent("자료 없음"));
  expect(card()).toHaveTextContent("2025년 조사부터 폐교");
  expect(address().get("school")).toBe("closed:geumam-gunsan");
});

it("still forgets a school that does not exist", async () => {
  const { address } = await open("?school=nobody");
  await waitFor(() => expect(address().get("school")).toBeNull());
  expect(screen.queryByRole("region", { name: "선택한 학교" })).toBeNull();
});
