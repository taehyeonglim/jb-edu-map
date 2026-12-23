import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { openDashboard, stubBrowser } from "./openDashboard";

beforeEach(() => stubBrowser());
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

const JEONJU_ELEMENTARY = "B000005959";
const card = () => screen.findByRole("region", { name: "선택한 학교" });
const panel = () => screen.getByRole("complementary", { name: "학교 탐색 및 시군 통계", hidden: true });

const finder = () => screen.getByRole("dialog", { name: "찾기" });

/** Presses ⌘K, types, and gives the lines that are found. */
async function find(query: string) {
  await userEvent.keyboard("{Meta>}k{/Meta}");
  const box = await screen.findByRole("combobox", { name: "찾기" });
  if (query) await userEvent.type(box, query);
  return () => within(finder()).queryAllByRole("option");
}
const choose = async (query: string, name: RegExp) => {
  await find(query);
  await userEvent.click(await within(finder()).findByRole("option", { name }));
};

it("goes to a school found by its first consonants, in one step of the history", async () => {
  const { address, updates } = await openDashboard("");
  const lines = await find("ㅈㅈㅊㄷ");
  await waitFor(() => expect(lines()[0]).toHaveTextContent("전주초등학교"));
  expect(lines()[0]).toHaveAttribute("aria-selected", "true");
  await userEvent.keyboard("{Enter}");
  await waitFor(() => expect(address().toString()).toBe(`school=${JEONJU_ELEMENTARY}`));
  expect(updates.map((update) => update.options.history)).toEqual(["push"]);
  expect(await card()).toHaveTextContent("전주초등학교");
  expect(screen.queryByRole("dialog", { name: "찾기" })).toBeNull();
});

it("offers the two views under the names they have in the settings of the map", async () => {
  await openDashboard("");
  const lines = await find("지도");
  await waitFor(() => expect(lines().map((line) => line.textContent)).toEqual(expect.arrayContaining([
    expect.stringMatching(/^입체 지도/), expect.stringMatching(/^평면 지도/),
  ])));
});

it("takes the conditions away that would hide the school", async () => {
  const { address, updates } = await openDashboard("?region=52130&q=군산&schoolLevel=mid&indicator=teachers_total");
  await choose("전주초등", /^전주초등학교/);
  expect(await card()).toHaveTextContent("전주초등학교");
  expect(Object.fromEntries(address())).toEqual({ region: "52110", indicator: "teachers_total", school: JEONJU_ELEMENTARY });
  expect(updates).toHaveLength(1);
});

it("leaves an education question the school is not part of, and keeps one it is", async () => {
  const { address } = await openDashboard("?view=issues&issue=school-size&issueMetric=school-size&issueLevel=mid");
  await screen.findAllByText(/학교 규모/);
  await choose("전주중학교", /^전주중학교/);
  await waitFor(() => expect(address().get("school")).toBe("B000010230"));
  expect(address().get("issue")).toBe("school-size");
  await choose("전주초등", /^전주초등학교/);
  await waitFor(() => expect(address().get("school")).toBe(JEONJU_ELEMENTARY));
  expect(address().get("issue")).toBeNull();
  expect(await card()).toHaveTextContent("전주초등학교");
});

it("shows a closed school in its last survey, with a metric that has one", async () => {
  const { address } = await openDashboard("?indicator=closed_schools");
  await choose("금암초", /^금암초등학교/);
  await waitFor(() => expect(address().get("year")).toBe("2024"));
  expect(address().get("indicator")).toBeNull();
  expect(await card()).toHaveTextContent("14명");
  expect(await card()).toHaveTextContent("2025년 조사부터 폐교");
});

it("goes to a 시군 and closes the card in front of it", async () => {
  const { address } = await openDashboard(`?school=${JEONJU_ELEMENTARY}`);
  await choose("군산", /^군산시/);
  await waitFor(() => expect(Object.fromEntries(address())).toEqual({ region: "52130" }));
  expect(screen.queryByRole("region", { name: "선택한 학교" })).toBeNull();
});

it("opens the analysis of a metric", async () => {
  const { address } = await openDashboard("");
  await choose("교원수", /^교원수/);
  await waitFor(() => expect(Object.fromEntries(address())).toEqual({ indicator: "teachers_total", view: "statistics" }));
  expect(panel()).toHaveAttribute("data-open", "true");
});

it("shows another survey", async () => {
  const { address } = await openDashboard("");
  await choose("2023", /^2023년/);
  await waitFor(() => expect(address().get("year")).toBe("2023"));
});

it("closes with Escape and leaves everything behind it as it was", async () => {
  const { address } = await openDashboard("?region=52110&view=statistics");
  await find("군산");
  await userEvent.keyboard("{Escape}");
  // jsdom has no close watcher; the browser itself closes a modal dialog on Escape.
  expect(panel()).toHaveAttribute("data-open", "true");
  expect(address().get("region")).toBe("52110");
});

it("offers what it can do before anything is typed, and starts empty every time", async () => {
  await openDashboard("?region=52110");
  const lines = await find("");
  expect(lines().map((line) => line.textContent).join()).toContain("전북 전체 보기");
  await userEvent.type(screen.getByRole("combobox", { name: "찾기" }), "호그와트");
  expect(lines()).toHaveLength(0);
  expect(finder()).toHaveTextContent("‘호그와트’를 찾지 못했습니다");
  await userEvent.keyboard("{Meta>}k{/Meta}");
  await waitFor(() => expect(screen.queryByRole("dialog", { name: "찾기" })).toBeNull());
  await userEvent.click(within(screen.getByRole("banner")).getByRole("button", { name: "찾기" }));
  expect(await screen.findByRole("combobox", { name: "찾기" })).toHaveValue("");
});
