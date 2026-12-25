import { readFileSync } from "node:fs";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { withNuqsTestingAdapter } from "nuqs/adapters/testing";
import { afterEach, expect, it, vi } from "vitest";

import GradePyramid from "@/components/panels/GradePyramid";
import { DataProvider, useData } from "@/lib/data/DataProvider";
import { YearProvider } from "@/lib/history/YearProvider";
import { serveData } from "./serveData";

afterEach(() => vi.unstubAllGlobals());
const GRADES_URL = "/data/grades.json";

function Screen({ region }: { region: "52740" | null }) {
  return useData().status === "ready" ? <GradePyramid region={region} /> : null;
}
async function open(searchParams = "", region: "52740" | null = null, replace: Parameters<typeof serveData>[0] = {}) {
  serveData(replace);
  const view = render(<DataProvider><YearProvider><Screen region={region} /></YearProvider></DataProvider>, { wrapper: withNuqsTestingAdapter({ searchParams, hasMemory: true }) });
  await screen.findByRole("region", { name: /^학년별 학생수/ });
  return view;
}
const rows = async () => (await screen.findAllByRole("listitem")).map((row) => within(row).getByTestId("spoken").textContent);
const px = (element: Element, side: "left" | "width") => parseFloat((element as HTMLElement).style[side]);

it("stacks the grades from 고3 down to 초1 with the numbers of the survey", async () => {
  await open();
  const listed = await rows();
  expect(listed).toHaveLength(12);
  expect(listed[0]).toBe("고3 15,616명, 2022년 16,686명");
  expect(listed[11]).toBe("초1 9,056명, 2022년 14,047명");
  expect(screen.getByRole("region")).toHaveTextContent("초1은 고3의 58%");
});

it("keeps one scale for all years, so that a smaller grade looks smaller", async () => {
  const { container } = await open();
  await rows();
  const bars = container.querySelectorAll(".grade-bar");
  const marks = container.querySelectorAll(".grade-mark");
  // The largest grade of the five surveys: 고1 of 2023.
  expect(px(bars[11], "width")).toBeCloseTo((9056 / 17467) * 100, 5);
  expect(px(marks[11], "left")).toBeCloseTo((14047 / 17467) * 100, 5);
});

it("follows the year on screen and has nothing to compare the first one with", async () => {
  const { container } = await open("?year=2022");
  expect((await rows())[11]).toBe("초1 14,047명");
  expect(container.querySelectorAll(".grade-mark")).toHaveLength(0);
});

it("shows a selected 시군 on its own scale", async () => {
  const { container } = await open("", "52740");
  expect((await rows())[11]).toMatch(/^초1 65명/);
  expect(screen.getByRole("region")).toHaveAccessibleName("학년별 학생수 · 장수군");
  expect(px(container.querySelectorAll(".grade-bar")[11], "width")).toBeCloseTo((65 / 184) * 100, 5);
});

it("says who is counted and who is not", async () => {
  await open();
  await rows();
  expect(screen.getByRole("region")).toHaveTextContent("2026-04-01");
  expect(screen.getByRole("region")).toHaveTextContent("특수학교 1,321명은 학년 자료가 없어 빠졌습니다");
  expect(screen.getByRole("region")).toHaveTextContent("특수학급 학생은 들어 있습니다");
});

it("has the same numbers as a table", async () => {
  await open();
  await rows();
  await userEvent.click(screen.getByText("표로 보기"));
  const row = screen.getByRole("row", { name: /초1/ });
  expect(within(row).getAllByRole("cell").map((cell) => cell.textContent)).toEqual(["14,047", "9,056", "−35.5%"]);
});

it("offers another try when the file does not come", async () => {
  let broken = true;
  await open("", null, { [GRADES_URL]: async () => broken ? new Response("", { status: 500 }) : new Response(readFileSync(`public${GRADES_URL}`)) });
  const again = await screen.findByRole("button", { name: "다시 시도" });
  broken = false;
  await userEvent.click(again);
  expect(await rows()).toHaveLength(12);
});
