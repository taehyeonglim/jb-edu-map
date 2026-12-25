import { readFileSync } from "node:fs";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { withNuqsTestingAdapter } from "nuqs/adapters/testing";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { DataProvider, useData } from "@/lib/data/DataProvider";
import { useLatestData, useSchoolHistory, useYear, YearProvider } from "@/lib/history/YearProvider";
import { HISTORY_URL, serveData } from "./serveData";

/** The yearly file waits until `release` is called, then answers or fails. */
let release: () => void;
let fail = false;
let requests: string[];
beforeEach(() => {
  fail = false;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  requests = serveData({
    [HISTORY_URL]: async () => {
      await gate;
      return fail ? new Response("", { status: 500 }) : new Response(readFileSync(`public${HISTORY_URL}`));
    },
  });
});
afterEach(() => vi.unstubAllGlobals());

const seen: string[] = [];
function Screen() {
  const data = useData();
  const latest = useLatestData();
  const { years, year, pending, fixedBecause, error, setYear, retry } = useYear();
  const shown = data.status === "ready"
    ? `${data.bundle.manifest.latestYear}: ${data.bundle.schools.schools.length} schools, ${data.bundle.indicators.students_total.rows.find((row) => row.regionCode === "52000")!.value}`
    : data.status;
  if (seen.at(-1) !== shown) seen.push(shown);
  return <>
    <output data-testid="screen">{shown}</output>
    <output data-testid="latest">{latest.status === "ready" ? latest.bundle.manifest.latestYear : latest.status}</output>
    <output data-testid="year">{JSON.stringify({ years, year, pending, fixedBecause, error })}</output>
    {years.map((value) => <button key={value} onClick={() => setYear(value)}>{value}</button>)}
    <button onClick={retry}>다시 시도</button>
  </>;
}
const open = (searchParams = "", extra: React.ReactNode = null) => {
  seen.length = 0;
  const onUrlUpdate = vi.fn();
  render(<DataProvider><YearProvider><Screen />{extra}</YearProvider></DataProvider>, { wrapper: withNuqsTestingAdapter({ searchParams, hasMemory: true, onUrlUpdate }) });
  return onUrlUpdate;
};
const state = () => JSON.parse(screen.getByTestId("year").textContent!) as ReturnType<typeof useYear>;
const shows = (text: string) => waitFor(() => expect(screen.getByTestId("screen")).toHaveTextContent(text));

it("opens on the latest survey without asking for the yearly file", async () => {
  open();
  await shows("2026: 753 schools, 165958");
  expect(state()).toEqual({ years: [2022, 2023, 2024, 2025, 2026], year: 2026, pending: null, fixedBecause: null, error: null });
  expect(requests).not.toContain(HISTORY_URL);
});

it("keeps the current screen until the chosen survey is loaded, then changes everything at once", async () => {
  const user = userEvent.setup();
  const onUrlUpdate = open();
  await shows("2026:");
  await user.click(screen.getByRole("button", { name: "2023" }));
  await waitFor(() => expect(state()).toMatchObject({ year: 2026, pending: 2023 }));
  await act(async () => release());
  await shows("2023: 778 schools, 184736");
  expect(state()).toMatchObject({ year: 2023, pending: null });
  expect(screen.getByTestId("latest")).toHaveTextContent("2026");
  expect(seen).toEqual(["loading", "2026: 753 schools, 165958", "2023: 778 schools, 184736"]);
  const update = onUrlUpdate.mock.calls.at(-1)![0];
  expect(update.queryString).toBe("?year=2023");
  expect(update.options.history).toBe("replace");
});

it("goes back to a clean address at the latest survey", async () => {
  const user = userEvent.setup();
  release();
  const onUrlUpdate = open("?year=2022");
  await shows("2022: 780 schools, 189764");
  await user.click(screen.getByRole("button", { name: "2026" }));
  await shows("2026: 753 schools, 165958");
  expect(onUrlUpdate.mock.calls.at(-1)![0].queryString).toBe("");
});

it("never flashes the latest survey when a link asks for an earlier one", async () => {
  open("?year=2024");
  await waitFor(() => expect(screen.getByTestId("latest")).toHaveTextContent("2026"));
  expect(screen.getByTestId("screen")).toHaveTextContent("loading");
  await act(async () => release());
  await shows("2024: 770 schools, 179984");
  expect(seen).toEqual(["loading", "2024: 770 schools, 179984"]);
});

it.each(["?year=1999", "?year=abc", "?year=2026"])("treats %s as the latest survey", async (searchParams) => {
  open(searchParams);
  await shows("2026:");
  expect(requests).not.toContain(HISTORY_URL);
});

it.each([
  ["an indicator that was published once", "?year=2023&indicator=closed_schools", "2026-07-16"],
  ["an education issue", "?year=2023&view=issues&issue=special-education", "2026-04-01"],
])("shows the latest survey for %s and says which date it has", async (_, searchParams, date) => {
  open(searchParams);
  await shows("2026: 753 schools, 165958");
  expect(state().years).toEqual([2022, 2023, 2024, 2025, 2026]);
  expect(state()).toMatchObject({ year: 2026, pending: null });
  expect(state().fixedBecause).toContain(date);
  expect(requests).not.toContain(HISTORY_URL);
});

it("stays on the latest survey when the yearly file fails, and can try again", async () => {
  const user = userEvent.setup();
  fail = true;
  open("?year=2022");
  await act(async () => release());
  await shows("2026: 753 schools, 165958");
  expect(state()).toMatchObject({ year: 2026, pending: null });
  expect(state().error).toBeTruthy();
  fail = false;
  await user.click(screen.getByText("다시 시도"));
  await shows("2022: 780 schools, 189764");
  expect(state().error).toBeNull();
});

it("refuses a yearly file that was built for other school data", async () => {
  serveData({
    [HISTORY_URL]: async () => {
      const file = JSON.parse(readFileSync(`public${HISTORY_URL}`, "utf8"));
      delete file.schools.B000005959;
      return Response.json(file);
    },
  });
  open("?year=2022");
  await shows("2026:");
  expect(state().error).toContain("갱신");
});

it("loads the yearly file for a part of the screen that needs it, at any year", async () => {
  function Trend() {
    const history = useSchoolHistory();
    return <output data-testid="trend">{history?.schools.B000005959.students.join(" ") ?? "none"}</output>;
  }
  release();
  open("", <Trend />);
  await waitFor(() => expect(screen.getByTestId("trend")).toHaveTextContent(/^\d+ \d+ \d+ \d+ 228$/));
  expect(screen.getByTestId("screen")).toHaveTextContent("2026:");
  expect(requests.filter((url) => url === HISTORY_URL)).toHaveLength(1);
});
