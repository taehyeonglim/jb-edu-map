import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, it, expect, vi } from "vitest";
import { withNuqsTestingAdapter } from "nuqs/adapters/testing";
import ExploreToolbar from "@/components/panels/ExploreToolbar";
import { DataProvider, useData } from "@/lib/data/DataProvider";
import { YearProvider } from "@/lib/history/YearProvider";
import { useMapQuery } from "@/lib/state/urlState";
import { serveData } from "./serveData";

afterEach(() => { vi.unstubAllGlobals(); });

function Harness() {
  const query = useMapQuery();
  return (
    <>
      <button onClick={() => query.setSearch("전주")}>검색 입력</button>
      <ExploreToolbar title="학생수" />
    </>
  );
}

it("copies the latest search and the other active URL filters", async () => {
  const user = userEvent.setup();
  const copy = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue();
  render(<Harness />, {
    wrapper: withNuqsTestingAdapter({
      searchParams: "?region=52110&compareRegion=52130&schoolLevel=elem",
      hasMemory: true,
    }),
  });
  await user.click(screen.getByText("검색 입력"));
  await user.click(screen.getByText("링크 복사"));
  const url = new URL(copy.mock.calls[0][0]);
  expect(url.searchParams.get("q")).toBe("전주");
  expect(url.searchParams.get("schoolLevel")).toBe("elem");
  expect(url.searchParams.get("compareRegion")).toBe("52130");
  expect(screen.getByRole("status")).toHaveTextContent("링크를 복사했습니다.");
  copy.mockRestore();
});

/** The toolbar under the data of the year on screen, as in the app. */
async function openWithData(searchParams: string) {
  const Screen = () => (useData().status === "ready" ? <Harness /> : null);
  serveData();
  render(<DataProvider><YearProvider><Screen /></YearProvider></DataProvider>, { wrapper: withNuqsTestingAdapter({ searchParams, hasMemory: true }) });
  await screen.findByRole("region", { name: "현재 탐색 조건" });
}
const yearChip = () => screen.queryByRole("button", { name: "연도 조건 해제" });

it("shows an earlier survey as a condition, shares it, and can drop it", async () => {
  const user = userEvent.setup();
  const copy = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue();
  await openWithData("?year=2023");
  expect(yearChip()).toHaveTextContent("2023년");
  await user.click(screen.getByText("링크 복사"));
  expect(new URL(copy.mock.calls[0][0]).searchParams.get("year")).toBe("2023");
  await user.click(yearChip()!);
  await user.click(screen.getByText("링크 복사"));
  expect(new URL(copy.mock.calls[1][0]).searchParams.has("year")).toBe(false);
  expect(yearChip()).toBeNull();
  copy.mockRestore();
});

it.each([
  ["교육문제는 최신 조사로 본다", "?year=2022&issue=school-size"],
  ["해마다 조사한 값이 없는 지표", "?year=2022&indicator=closed_schools"],
  ["없는 조사", "?year=2019"],
  ["연도가 아닌 수", "?year=-1"],
])("does not name a year that is not on screen: %s", async (_, address) => {
  await openWithData(address);
  expect(yearChip()).toBeNull();
});

it("offers a selectable link if clipboard permission is denied", async () => {
  const user = userEvent.setup();
  const copy = vi
    .spyOn(navigator.clipboard, "writeText")
    .mockRejectedValue(new Error("denied"));
  render(<Harness />, {
    wrapper: withNuqsTestingAdapter({
      searchParams: "?q=군산&schoolLevel=bad",
      hasMemory: true,
    }),
  });
  await user.click(screen.getByText("링크 복사"));
  const url = new URL(
    (screen.getByLabelText("공유 주소") as HTMLInputElement).value,
  );
  expect(url.searchParams.get("q")).toBe("군산");
  expect(url.searchParams.has("schoolLevel")).toBe(false);
  expect(screen.getByRole("status")).toHaveTextContent(
    "주소를 선택해 복사하세요.",
  );
  copy.mockRestore();
});
