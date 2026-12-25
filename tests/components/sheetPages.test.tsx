import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import RegionPage, { generateMetadata as regionMetadata, generateStaticParams as regionParams } from "@/app/(sheet)/region/[code]/page";
import SchoolPage, { generateMetadata as schoolMetadata } from "@/app/(sheet)/school/[id]/page";

const openSchool = async (id: string) => render(await SchoolPage({ params: Promise.resolve({ id }) }));
const openRegion = async (code: string) => render(await RegionPage({ params: Promise.resolve({ code }) }));

/** Lights in the column of one survey, counted from what is drawn. */
function lightsOf(column: HTMLElement, kind: "lit" | "out"): number {
  const pitch = Number(column.querySelector("svg")!.dataset.pitch);
  return Math.round([...column.querySelectorAll(`[data-lights="${kind}"]`)].reduce((sum, rect) =>
    sum + (Number(rect.getAttribute("width")) / pitch) * (Number(rect.getAttribute("height")) / pitch), 0));
}

describe("the page of a school", () => {
  it("opens with its name, its pupils and the way to the map", async () => {
    await openSchool("B000005959");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("전주초등학교");
    expect(screen.getByText("학생 228명이 다닙니다. 2022년보다 11명 많습니다.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "전주시" })).toHaveAttribute("href", "/region/52110");
    expect(screen.getByRole("link", { name: "지도에서 보기" })).toHaveAttribute("href", "/?region=52110&school=B000005959");
    expect(screen.getByText(/2026년 4월 1일/)).toBeInTheDocument();
  });

  it("draws one light for every pupil over the year, and says so", async () => {
    await openSchool("B000026489");
    expect(screen.getByText(/빛 하나가 학생 한 명입니다/)).toBeInTheDocument();
    const columns = screen.getAllByRole("columnheader").filter(({ textContent }) => /20\d\d년/.test(textContent!));
    expect(columns.map(({ textContent }) => textContent)).toEqual(["2022년", "2023년", "2024년", "2025년", "2026년"]);
    expect(columns.map((column) => lightsOf(column, "lit"))).toEqual([1683, 1704, 1666, 1551, 1494]);
    expect(columns.map((column) => lightsOf(column, "out"))).toEqual([0, 0, 17, 132, 189]);
  });

  it("explains dark lights only where there are any", async () => {
    await openSchool("B000005959");
    expect(screen.queryByText(/어두운 점/)).toBeNull();
  });

  it("reads as a table, with what is missing told apart from zero", async () => {
    await openSchool("closed-geumam-gunsan");
    const row = screen.getByRole("row", { name: /^신입생/ });
    // As read aloud: the dash is for the eyes.
    expect(within(row).getAllByRole("cell").map((cell) => (cell.querySelector(".sr-only") ?? cell).textContent)).toEqual(["2명", "3명", "0명", "자료 없음", "자료 없음"]);
    expect(screen.getByText("2025년 조사부터 폐교입니다. 2024년에는 학생 14명이 다녔습니다.")).toBeInTheDocument();
    expect(screen.getByText(/에 있던 초등학교입니다/)).toBeInTheDocument();
    expect(screen.getByText("위치는 서수면 중심으로 어림했습니다.")).toBeInTheDocument();
  });

  it("puts the school among the others and leads to the nearest", async () => {
    await openSchool("B000005959");
    expect(screen.getByRole("heading", { name: "학생 수는 전주시 초등학교 75곳 중 48번째입니다" })).toBeInTheDocument();
    const near = screen.getByRole("region", { name: "가까운 초등학교" });
    expect(within(near).getAllByRole("link")[0]).toHaveAttribute("href", expect.stringMatching(/^\/school\/B0000/));
    expect(within(near).getAllByRole("listitem")[0]).toHaveTextContent("전주진북초등학교750m192명");
  });

  it("names its sources", async () => {
    await openSchool("kedi-450061771");
    const sources = screen.getByRole("region", { name: "자료" });
    expect(sources).toHaveTextContent("한국교육개발원");
    // This one was looked up at the school itself.
    expect(within(sources).getByRole("link", { name: "학교 공식 위치 안내" })).toHaveAttribute("href", expect.stringContaining("school.jbedu.kr"));
  });

  it("does not say that the file of places has a school that is not in it", async () => {
    // Its place was worked out from the borders of its 면, as the page says above. Those of the schools nearby are from the file.
    await openSchool("closed-geumam-gunsan");
    const sources = screen.getByRole("region", { name: "자료" });
    expect(sources).not.toHaveTextContent("학교 위치:");
    expect(sources).toHaveTextContent("가까운 학교의 위치: 한국교육시설안전원");
  });

  it("names the file of places for a closed school that is still in it", async () => {
    await openSchool("closed-jangsin");
    expect(screen.getByRole("region", { name: "자료" })).toHaveTextContent("학교 위치: 한국교육시설안전원");
  });

  it("says in the preview of a link what it is, under its own address", async () => {
    expect(await schoolMetadata({ params: Promise.resolve({ id: "kedi-450061771" }) })).toMatchObject({
      title: "전북맹아학교 | 전북교육지도",
      description: expect.stringMatching(/^익산시 특수학교. 학생 103명이 다닙니다./),
      alternates: { canonical: "/school/kedi-450061771" },
      openGraph: { url: "/school/kedi-450061771", title: "전북맹아학교" },
    });
  });

  it("does not exist for anything else", async () => {
    await expect(openSchool("nowhere")).rejects.toThrow(/NEXT_HTTP_ERROR_FALLBACK;404/);
    await expect(openRegion("52000")).rejects.toThrow(/NEXT_HTTP_ERROR_FALLBACK;404/);
  });
});

describe("the page of a 시군", () => {
  it("opens with its pupils and says what one light stands for", async () => {
    await openRegion("52110");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("전주시");
    expect(document.body).toHaveTextContent("학생 70,444명이 다닙니다. 전북 학생의 42.4%입니다. 2022년보다 9,815명 적습니다.");
    expect(screen.getByText(/빛 하나가 학생 100명입니다/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "지도에서 보기" })).toHaveAttribute("href", "/?region=52110");
  });

  it("lists all its schools by kind, with their change", async () => {
    await openRegion("52110");
    const schools = screen.getByRole("region", { name: "학교 149곳" });
    expect(within(schools).getAllByRole("listitem")).toHaveLength(149);
    expect(within(schools).getByRole("heading", { name: "초등학교 75곳" })).toBeInTheDocument();
    expect(within(schools).getByRole("link", { name: "전주화정초등학교" }).closest("li")).toHaveTextContent("전주화정초등학교1,494명−189");
  });

  it("counts branch schools by themselves", async () => {
    await openRegion("52710");
    expect(screen.getByRole("region", { name: "학교 51곳과 분교장 1곳" })).toBeInTheDocument();
  });

  it("leads to every other 시군, from the list and from the picture", async () => {
    await openRegion("52110");
    for (const place of [screen.getByRole("region", { name: "전북 14개 시군" }), screen.getByRole("navigation", { name: "사진에서 다른 시군 고르기" })]) {
      expect(new Set(within(place).getAllByRole("link").map((link) => link.getAttribute("href"))).size).toBe(13);
    }
  });

  it("does not forget the schools that are gone, nor the pupils without a grade", async () => {
    await openRegion("52130");
    const gone = screen.getByRole("region", { name: /2022년 뒤로 폐교한 학교/ });
    expect(within(gone).getByRole("link", { name: "금암초등학교" }).closest("li")).toHaveTextContent("금암초등학교2025년 조사부터 폐교2024년 학생 14명");
    expect(screen.getByText(/특수학교 학생 206명은 학년 자료가 없어/)).toBeInTheDocument();
  });

  it("is built ahead for all fourteen, each under its own address", async () => {
    expect(regionParams()).toHaveLength(14);
    expect(await regionMetadata({ params: Promise.resolve({ code: "52130" }) })).toMatchObject({ title: "군산시 | 전북교육지도", alternates: { canonical: "/region/52130" }, openGraph: { url: "/region/52130" } });
  });
});
