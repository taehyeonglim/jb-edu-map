import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";

import { loadBundle } from "@/lib/data/load";
import type { DataBundle } from "@/lib/data/types";
import type { SchoolHistoryFile } from "@/lib/history/types";
import { absentSchool, bundleForYear, changesSince, factsForYear, schoolsForYear, turnover } from "@/lib/history/year";
import type { EducationIssuesFile } from "@/lib/issues/types";
import type { School } from "@/lib/schools/types";

const read = (file: string) => JSON.parse(readFileSync(`public/data/${file}`, "utf8"));
const history = read("school-history.json") as SchoolHistoryFile;
const issues = read("education-issues.json") as EducationIssuesFile;
let bundle: DataBundle;
beforeAll(async () => {
  bundle = await loadBundle(async (url) => new Response(readFileSync(`public${url}`, "utf8")));
});
const named = (schools: School[], name: string) => schools.find((school) => school.name === name);

describe("schoolsForYear", () => {
  it("lists the schools that were open that year, closed ones included", () => {
    expect(history.years.map((year) => schoolsForYear(bundle.schools.schools, history, year).length)).toEqual([780, 778, 770, 760, 753]);
    const before = schoolsForYear(bundle.schools.schools, history, 2025);
    expect(named(before, "상서초등학교")).toMatchObject({ students: 5, classes: 2, small: true, later: { closedIn: 2026 } });
    expect(named(before, "덕유샘학교")).toBeUndefined();
  });

  it("recomputes every value from that year's survey", () => {
    const school = schoolsForYear(bundle.schools.schools, history, 2022).find((s) => s.id === "B000005957")!;
    expect(school).toMatchObject({ students: 430, classes: 19, teachers: 25, studentsPerClass: 22.63, small: false, status: "2022년 조사" });
    expect(school.later).toBeUndefined();
  });

  it("gives a renamed school the name it had, and says what it is called now", () => {
    const before = named(schoolsForYear(bundle.schools.schools, history, 2024), "영선고등학교")!;
    expect(before.later).toEqual({ name: "전북인공지능고등학교" });
    expect(named(schoolsForYear(bundle.schools.schools, history, 2025), "영선고등학교")).toBeUndefined();
  });

  it("puts a school that moved back at its old site, marked as approximate", () => {
    const now = named(bundle.schools.schools, "전라중학교")!;
    const before = named(schoolsForYear(bundle.schools.schools, history, 2023), "전라중학교")!;
    expect(before).toMatchObject({ id: now.id, near: "덕진동", later: { moved: true } });
    expect([before.lat, before.lng]).not.toEqual([now.lat, now.lng]);
    const after = named(schoolsForYear(bundle.schools.schools, history, 2024), "전라중학교")!;
    expect([after.lat, after.lng, after.near, after.later]).toEqual([now.lat, now.lng, undefined, undefined]);
  });
});

describe("absentSchool", () => {
  const absent = (id: string, year: number) => absentSchool(bundle.schools.schools, history, id, year);

  it("keeps a school's place and name, without numbers, in a year it was not open", () => {
    const closed = history.closed.find((school) => school.name === "금암초등학교")!;
    expect(absent(closed.id, 2025)).toMatchObject({ id: closed.id, name: "금암초등학교", lat: closed.lat, students: null, classes: null, teachers: null, status: "2025년 조사부터 폐교" });
    expect(absent(closed.id, 2026)!.status).toBe("2025년 조사부터 폐교");
    const opened = bundle.schools.schools.find((school) => school.name === "덕유샘학교")!;
    expect(absent(opened.id, 2024)).toMatchObject({ name: "덕유샘학교", lat: opened.lat, students: null, small: false, status: "2026년 조사부터 있는 학교" });
  });

  it("has nothing for a school that was open, or that nobody knows", () => {
    expect(absent("B000005957", 2022)).toBeNull();
    expect(absent("closed:nowhere", 2022)).toBeNull();
  });
});

describe("changesSince", () => {
  const changes = (name: string, year: number) => changesSince(named(schoolsForYear(bundle.schools.schools, history, year), name)!);

  it("says in words what has changed about a school since", () => {
    expect(changes("영선고등학교", 2024)).toEqual(["지금 이름 전북인공지능고등학교"]);
    expect(changes("전라중학교", 2022)).toEqual(["그 뒤 지금 위치로 이전", "위치 근사 · 덕진동 중심"]);
    expect(changes("금암초등학교", 2024)).toEqual(["2025년 조사부터 폐교", "위치 근사 · 서수면 중심"]);
    expect(changes("상서초등학교", 2024)).toEqual(["2026년 조사부터 폐교"]);
    expect(changes("전주초등학교", 2024)).toEqual([]);
  });
});

describe("bundleForYear", () => {
  it("is the loaded bundle itself for the latest year", () => {
    expect(bundleForYear(bundle, history, 2026)).toBe(bundle);
  });

  it("adds up to the published series in every 시군 and year", () => {
    for (const year of [2022, 2023, 2024, 2025]) {
      const past = bundleForYear(bundle, history, year);
      const facts = factsForYear(issues, history, year).schools;
      const measures: Record<string, (school: School) => number> = {
        students_total: (s) => s.students!,
        classes_total: (s) => s.classes!,
        teachers_total: (s) => s.teachers!,
        schools_total: (s) => (s.branch ? 0 : 1),
        small_schools: (s) => (!s.branch && s.small ? 1 : 0),
        zero_entrant_schools: (s) => (!s.branch && facts[s.id].entrants === 0 ? 1 : 0),
        special_classes: (s) => facts[s.id].specialClasses!,
        special_students: (s) => facts[s.id].specialStudents!,
      };
      for (const [id, measure] of Object.entries(measures))
        for (const { regionCode, value } of past.indicators[id].rows)
          expect(
            past.schools.schools.filter((s) => regionCode === "52000" || s.regionCode === regionCode).reduce((sum, s) => sum + measure(s), 0),
            `${year} ${id} ${regionCode}`,
          ).toBe(value);
    }
  });

  it("carries that year's survey date everywhere the latest one stood", () => {
    const past = bundleForYear(bundle, history, 2023);
    expect(past.manifest.latestYear).toBe(2023);
    expect(past.schools.referenceDate).toEqual({ ...bundle.schools.referenceDate, stats: "2023-04-01" });
    expect(past.schools.source.stats.referenceDate).toBe("2023-04-01");
    expect(past.indicators.students_total).toMatchObject({ year: 2023, referenceDate: "2023-04-01" });
    const { closed_schools, closed_schools_unused, closed_schools_recent, students_change_5y, ...surveyed } = past.indicators;
    expect(JSON.stringify([surveyed, past.schools.referenceDate, past.schools.source, past.manifest.sources, factsForYear(issues, history, 2023).statsReferenceDate]))
      .not.toContain("2026-04-01");
    // These have no yearly survey, so they stay what they are.
    for (const file of [closed_schools, closed_schools_unused, closed_schools_recent, students_change_5y]) expect(file).toBe(bundle.indicators[file.id]);
  });

  it("leaves the loaded bundle untouched", () => {
    const before = JSON.stringify([bundle.schools, bundle.manifest, bundle.indicators.students_total]);
    bundleForYear(bundle, history, 2022);
    expect(JSON.stringify([bundle.schools, bundle.manifest, bundle.indicators.students_total])).toBe(before);
  });

  it("refuses a year no survey covers", () => {
    expect(() => bundleForYear(bundle, history, 2021)).toThrow(/2021/);
  });
});

describe("turnover", () => {
  it("adds up what each school lost and gained, which says more than the difference of the totals", () => {
    const { gone, come } = turnover(history, "students", 2022, 2026);
    expect([gone, come]).toEqual([31_183, 7_377]);
    expect(come - gone).toBe(165_958 - 189_764);
  });

  it("can look at one 시군 only, with the schools it has lost", () => {
    const inJeonju = new Set([...bundle.schools.schools, ...history.closed].filter((school) => school.regionCode === "52110").map((school) => school.id));
    const { gone, come } = turnover(history, "students", 2022, 2026, inJeonju);
    expect(come - gone).toBe(70_444 - 80_259);
    expect(gone).toBeLessThan(31_183);
  });

  it("counts a school that closed or opened with everyone in it", () => {
    const one = (students: (number | null)[]) => ({ ...history, years: [2022, 2023], schools: { a: { ...history.schools["B000005959"], students } }, closed: [] });
    expect(turnover(one([40, null]), "students", 2022, 2023)).toEqual({ gone: 40, come: 0 });
    expect(turnover(one([null, 25]), "students", 2022, 2023)).toEqual({ gone: 0, come: 25 });
    expect(turnover(one([40, 25]), "students", 2023, 2023)).toEqual({ gone: 0, come: 0 });
  });
});
