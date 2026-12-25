import { render, screen, waitFor, within } from "@testing-library/react";
import { withNuqsTestingAdapter } from "nuqs/adapters/testing";
import { afterEach, expect, it, vi } from "vitest";

import SchoolYears from "@/components/panels/SchoolYears";
import { DataProvider, useData } from "@/lib/data/DataProvider";
import { YearProvider } from "@/lib/history/YearProvider";
import { HISTORY_URL, serveData } from "./serveData";

afterEach(() => vi.unstubAllGlobals());

function Card({ name }: { name: string }) {
  const data = useData();
  const school = data.status === "ready" ? data.bundle.schools.schools.find((s) => s.name === name) : null;
  return school ? <><h1>{name}</h1><SchoolYears school={school} /></> : null;
}
async function open(name: string, searchParams = "", replace: Parameters<typeof serveData>[0] = {}) {
  serveData(replace);
  const view = render(<DataProvider><YearProvider><Card name={name} /></YearProvider></DataProvider>, { wrapper: withNuqsTestingAdapter({ searchParams, hasMemory: true }) });
  await screen.findByRole("heading", { name });
  return view;
}
const years = async () => (await screen.findAllByRole("listitem")).map((item) => within(item).getByTestId("spoken").textContent);

it("shows the students of a school in every survey, and marks the one on screen", async () => {
  await open("전주화정초등학교", "?year=2024");
  expect(await years()).toEqual(["2022년 1,683명", "2023년 1,704명", "2024년 1,666명", "2025년 1,551명", "2026년 1,494명"]);
  expect(screen.getAllByRole("listitem").filter((item) => item.dataset.shown === "true")).toHaveLength(1);
  expect(screen.getAllByRole("listitem")[2]).toHaveAttribute("data-shown", "true");
});

it("draws the bars from zero on one scale", async () => {
  const { container } = await open("전주화정초등학교");
  await screen.findAllByRole("listitem");
  const heights = [...container.querySelectorAll<HTMLElement>(".school-years-bar")].map((bar) => parseFloat(bar.style.height));
  expect(heights[1]).toBe(100);
  expect(heights[4]).toBeCloseTo((1494 / 1704) * 100, 5);
});

it("tells a school that was not there from one without students", async () => {
  await open("덕유샘학교");
  expect(await years()).toEqual(["2022년 조사에 없음", "2023년 조사에 없음", "2024년 조사에 없음", "2025년 조사에 없음", "2026년 16명"]);
});

it("remembers earlier names and places on the newest survey", async () => {
  await open("고창부안초등학교");
  expect(await screen.findByText("2023년까지 부안초등학교")).toBeInTheDocument();
});

it("says that a school has moved", async () => {
  await open("전라중학교");
  expect(await screen.findByText("2023년까지 다른 위치")).toBeInTheDocument();
});

it("does not say that a school had always been elsewhere before it came back", async () => {
  await open("군산영광중학교");
  expect(await screen.findByText("2023~2024년 다른 위치")).toBeInTheDocument();
});

it("says what a school of an earlier survey became", async () => {
  await open("부안초등학교", "?year=2022");
  expect(await screen.findByText("지금 이름 고창부안초등학교")).toBeInTheDocument();
  expect(screen.queryByText(/까지 부안초등학교/)).toBeNull();
});

it("holds its place while loading and leaves quietly when the file does not come", async () => {
  let fail = () => {};
  const gate = new Promise<void>((resolve) => { fail = resolve; });
  const { container } = await open("전주화정초등학교", "", { [HISTORY_URL]: async () => { await gate; return new Response("", { status: 503 }); } });
  expect(container.querySelector(".school-years")).toHaveAttribute("aria-busy", "true");
  fail();
  await waitFor(() => expect(container.querySelector(".school-years")).toBeNull());
});
