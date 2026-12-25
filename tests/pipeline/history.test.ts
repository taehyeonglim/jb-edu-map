import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { buildGrades, buildHistory, roadAddress, type Lineage, type Survey } from "../../scripts/pipeline/lib/history";
import type { RegionGrades, SchoolRow } from "../../scripts/pipeline/lib/kess-xlsx";
import * as lineage from "../../scripts/pipeline/school-lineage";
import type { SchoolsFile } from "../../src/lib/schools/types";

const NO_GRADES: RegionGrades = { elem: [0, 0, 0, 0, 0, 0], mid: [0, 0, 0], high: [0, 0, 0] };
const NOTHING: Lineage = { renames: [], closed: [], formerSites: [], opened: [], sameSite: [], newCodes: [] };

function row(name: string, students: number, over: Partial<SchoolRow> = {}): SchoolRow {
  return {
    regionCode: "52130", level: "elem", name, branch: false, isMain: 1, status: "기존", areaType: "시",
    address: "전북특별자치도 군산시 중앙로 1", students, classes: 6, teachers: 9, staff: 3, entrants: 5, graduates: 5,
    specialClasses: 1, specialStudents: 2, classrooms: 10, siteArea: 1000, ...over,
  };
}
const survey = (year: number, ...rows: SchoolRow[]): Survey => ({
  year, referenceDate: `${year}-04-01`, rows, grades: { "52130": NO_GRADES },
});
const school = (id: string, kediCode: string) => ({ id, kediCode });

describe("roadAddress", () => {
  it.each([
    ["전라북도 전주시 덕진구 들사평1길 39(덕진동1가. 전라중학교)", "전주시 들사평1길 39"],
    ["전북특별자치도 전주시 덕진구 세병로 196전라중학교", "전주시 세병로 196"],
    ["전라북도 완주군 삼례읍 구와로 13. 삼례동초등학교 (삼례읍)", "완주군 구와로 13"],
    ["전북특별자치도 군산시 사옥2길 33-18. 군산내흥초등학교 (내흥동. 군산내흥초등학교)", "군산시 사옥2길 33-18"],
    ["전북특별자치도 군산시 옥도면 야미도3길 12", "군산시 야미도3길 12"],
    ["전북특별자치도 전주시 완산구 따박골2길 21", "전주시 따박골2길 21"],
    ["전라북도 전주시 완산구 고사평8길 11(서신동)923", "전주시 고사평8길 11"],
    ["전북특별자치도 전주시 덕진구 팔과정로 181(여의동2가) 374-1", "전주시 팔과정로 181"],
  ])("reads the street and number out of %s", (raw, expected) => {
    expect(roadAddress(raw)).toBe(expected);
  });

  it("ignores spacing and a wrong 읍·면 so only a real move changes it", () => {
    expect(roadAddress("전북특별자치도 익산시 왕궁면 온수길 15")).toBe(roadAddress("전라북도 익산시 금마면 온수 길 15"));
  });

  it("throws on an address without a street", () => {
    expect(() => roadAddress("전북특별자치도 군산시")).toThrow(/군산시/);
  });
});

describe("buildHistory", () => {
  it("joins the years of a renamed school at one address", () => {
    const file = buildHistory(
      [survey(2022, row("옛초등학교", 30)), survey(2023, row("새초등학교", 20, { kediCode: "1" }))],
      [school("A", "1")],
      { ...NOTHING, renames: [{ regionCode: "52130", level: "elem", from: "옛초등학교", to: "새초등학교", since: 2023 }] },
    );
    expect(file.schools.A.students).toEqual([30, 20]);
    expect(file.schools.A.formerNames).toEqual([{ name: "옛초등학교", until: 2022 }]);
  });

  it("refuses a rename when the two names stood at different addresses", () => {
    expect(() => buildHistory(
      [survey(2022, row("옛초등학교", 30)), survey(2023, row("새초등학교", 20, { kediCode: "1", address: "전북특별자치도 군산시 다른로 9" }))],
      [school("A", "1")],
      { ...NOTHING, renames: [{ regionCode: "52130", level: "elem", from: "옛초등학교", to: "새초등학교", since: 2023 }] },
    )).toThrow(/옛초등학교.*중앙로 1.*다른로 9/);
  });

  it("names every school whose disappearance nobody has explained", () => {
    expect(() => buildHistory(
      [survey(2022, row("가초등학교", 30), row("나초등학교", 4)), survey(2023, row("가초등학교", 28, { kediCode: "1" }))],
      [school("A", "1")], NOTHING,
    )).toThrow(/2022.*나초등학교/);
  });

  it("names a school that appears without being listed as opened", () => {
    expect(() => buildHistory(
      [survey(2022, row("가초등학교", 30)), survey(2023, row("가초등학교", 28, { kediCode: "1" }), row("나초등학교", 4, { kediCode: "2" }))],
      [school("A", "1"), school("B", "2")], NOTHING,
    )).toThrow(/나초등학교.*2023/);
  });

  it("keeps a closed school with nulls after it closed, once the survey itself says 폐교", () => {
    const closed = { id: "closed:na", regionCode: "52130", level: "elem" as const, name: "나초등학교", lastYear: 2022, lat: 35.9, lng: 126.7, near: "옥도면 어떤섬" };
    const open = [survey(2022, row("가초등학교", 30), row("나초등학교", 4)), survey(2023, row("가초등학교", 28, { kediCode: "1" }))];
    expect(() => buildHistory(open, [school("A", "1")], { ...NOTHING, closed: [closed] })).toThrow(/나초등학교.*폐교/);

    open[1].rows.push(row("나초등학교", 0, { status: "폐교" }));
    const file = buildHistory(open, [school("A", "1")], { ...NOTHING, closed: [closed] });
    expect(file.closed).toHaveLength(1);
    expect(file.closed[0]).toMatchObject({ id: "closed:na", closedIn: 2023, near: "옥도면 어떤섬", students: [4, null], entrants: [5, null] });
    expect(file.schools.A.students).toEqual([30, 28]);
  });

  it("tells an unexplained move from a listed one", () => {
    const surveys = [
      survey(2022, row("가초등학교", 30, { address: "전라북도 군산시 옛길 3" })),
      survey(2023, row("가초등학교", 90, { kediCode: "1" })),
    ];
    expect(() => buildHistory(surveys, [school("A", "1")], NOTHING)).toThrow(/가초등학교.*옛길 3.*중앙로 1/);
    const site = { schoolId: "A", from: 2022, to: 2022, lat: 35.99, lng: 126.75, near: "구암동" };
    expect(buildHistory(surveys, [school("A", "1")], { ...NOTHING, formerSites: [site] }).schools.A.formerSites)
      .toEqual([{ from: 2022, to: 2022, lat: 35.99, lng: 126.75, near: "구암동" }]);
    expect(buildHistory(surveys, [school("A", "1")], { ...NOTHING, sameSite: ["A"] }).schools.A.formerSites).toBeUndefined();
  });

  it("refuses a former site in years when the address did not change", () => {
    expect(() => buildHistory(
      [survey(2022, row("가초등학교", 30)), survey(2023, row("가초등학교", 28, { kediCode: "1" }))],
      [school("A", "1")],
      { ...NOTHING, formerSites: [{ schoolId: "A", from: 2022, to: 2022, lat: 35.99, lng: 126.75 }] },
    )).toThrow(/A.*2022/);
  });

  it("refuses a school whose KEDI code changed until someone has reviewed it", () => {
    const surveys = [survey(2024, row("가초등학교", 30, { kediCode: "0" })), survey(2025, row("가초등학교", 28, { kediCode: "1" }))];
    expect(() => buildHistory(surveys, [school("A", "1")], NOTHING)).toThrow(/2025 가초등학교.*0.*1/);
    expect(buildHistory(surveys, [school("A", "1")], { ...NOTHING, newCodes: [{ schoolId: "A", year: 2025 }] }).schools.A.students).toEqual([30, 28]);
  });

  it("refuses a blank value instead of passing it off as a year the school was closed", () => {
    expect(() => buildHistory([survey(2023, row("가초등학교", 28, { kediCode: "1", teachers: null }))], [school("A", "1")], NOTHING))
      .toThrow(/가초등학교.*teachers/);
  });
});

describe("the five shipped surveys", () => {
  const read = (path: string) => JSON.parse(readFileSync(path, "utf8"));
  const surveys = [2022, 2023, 2024, 2025, 2026].map((year) => read(`data/interim/kess-${year}.json`) as Survey);
  const schools = (read("public/data/schools.json") as SchoolsFile).schools;
  const history = buildHistory(surveys, schools, lineage);
  const all = [...Object.values(history.schools), ...history.closed];
  const total = (field: "students" | "classes" | "teachers") =>
    history.years.map((_, i) => all.reduce((sum, s) => sum + (s[field][i] ?? 0), 0));

  it("covers 781 schools: 753 still open and 28 closed", () => {
    expect(Object.keys(history.schools)).toHaveLength(753);
    expect(history.closed).toHaveLength(28);
    expect(new Set([...Object.keys(history.schools), ...history.closed.map((s) => s.id)]).size).toBe(781);
  });

  it("adds up to the official student totals", () => {
    expect(total("students")).toEqual([189_764, 184_736, 179_984, 174_003, 165_958]);
  });

  it("links 15 renames, 6 former sites and the one school that opened", () => {
    expect(all.flatMap((s) => s.formerNames ?? [])).toHaveLength(15);
    expect(all.flatMap((s) => s.formerSites ?? [])).toHaveLength(6);
    expect(Object.values(history.schools).filter((s) => s.students[0] === null)).toHaveLength(1);
  });

  it("counts lights going out and coming on, not just the net change", () => {
    const change = all.map((s) => (s.students[4] ?? 0) - (s.students[0] ?? 0));
    const off = -change.filter((n) => n < 0).reduce((a, b) => a + b, 0);
    const on = change.filter((n) => n > 0).reduce((a, b) => a + b, 0);
    expect(off - on).toBe(23_806);
    expect([off, on]).toEqual([31_183, 7_377]);
  });

  it("sums the grades to every pupil outside 특수학교", () => {
    const grades = buildGrades(surveys);
    const province = grades.regions["52000"];
    const sum = (y: number) => [...province.elem[y], ...province.mid[y], ...province.high[y]].reduce((a, b) => a + b, 0);
    expect(province.elem[0][0]).toBe(14_047);
    expect(province.elem[4][0]).toBe(9_056);
    expect(province.high[4][2]).toBe(15_616);
    expect([0, 1, 2, 3, 4].map((y) => sum(y) + grades.specialSchools["52000"][y])).toEqual(total("students"));
    expect(grades.specialSchools["52000"]).toEqual([1_125, 1_120, 1_189, 1_240, 1_321]);
    expect(Object.keys(grades.regions)).toHaveLength(15);
  });
});
