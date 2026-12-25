import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { REGION_CODES } from "@/lib/geo/regions";
import type { SchoolHistoryFile } from "@/lib/history/types";
import type { SchoolsFile } from "@/lib/schools/types";
import { regionSheet } from "@/lib/sheet/region";
import { schoolSheet } from "@/lib/sheet/school";

const { schools } = JSON.parse(readFileSync("public/data/schools.json", "utf8")) as SchoolsFile;
const history = JSON.parse(readFileSync("public/data/school-history.json", "utf8")) as SchoolHistoryFile;
const jeonju = regionSheet("52110")!;

it("has a page for each of the fourteen 시군 only", () => {
  for (const code of REGION_CODES) expect(regionSheet(code)?.code).toBe(code);
  for (const code of ["52000", "", "11110", "constructor"]) expect(regionSheet(code)).toBeNull();
});

describe("전주시", () => {
  it("opens with its pupils, its share and the change", () => {
    expect(jeonju).toMatchObject({ name: "전주시", mapHref: "/?region=52110", students: [80259, 78622, 76763, 74099, 70444] });
    expect(jeonju.lead).toEqual(["학생 70,444명이 다닙니다. 전북 학생의 42.4%입니다.", "2022년보다 9,815명 적습니다."]);
  });

  it("shows five surveys side by side, as the map has them", () => {
    expect(jeonju.rows.map(({ label, values }) => [label, ...values])).toEqual([
      ["학교", "149곳", "149곳", "149곳", "149곳", "149곳"],
      ["학급", "3,400개", "3,405개", "3,407개", "3,362개", "3,323개"],
      ["학급당 학생", "23.6명", "23.1명", "22.5명", "22.0명", "21.2명"],
      ["교원", "6,346명", "6,404명", "6,467명", "6,415명", "6,374명"],
      ["교원 1인당 학생", "12.6명", "12.3명", "11.9명", "11.6명", "11.1명"],
      ["소규모학교", "4곳", "4곳", "6곳", "6곳", "8곳"],
      ["신입생 없는 학교", "0곳", "0곳", "0곳", "0곳", "0곳"],
    ]);
  });
});

describe("the schools of a 시군", () => {
  it("lists every school once, the largest first, with a page behind each", () => {
    const listed = REGION_CODES.flatMap((code) => {
      const { levels } = regionSheet(code)!;
      for (const { schools: rows } of levels) {
        const sizes = rows.map(({ students }) => students ?? -1);
        expect(sizes).toEqual([...sizes].sort((a, b) => b - a));
      }
      return levels.flatMap((level) => level.schools.map(({ path }) => path));
    });
    expect(listed).toHaveLength(schools.length);
    expect(new Set(listed).size).toBe(schools.length);
    for (const path of listed) expect(schoolSheet(path.split("/").pop()!)?.open).toBe(true);
  });

  it("says how each has changed since the first survey", () => {
    const [largest] = jeonju.levels[0].schools;
    expect(jeonju.levels[0].label).toBe("초등학교");
    expect(largest).toMatchObject({ students: Math.max(...schools.filter((s) => s.regionCode === "52110" && s.level === "elem").map((s) => s.students!)) });
    const jeonjuElementary = jeonju.levels[0].schools.find(({ name }) => name === "전주초등학교")!;
    expect(jeonjuElementary.change).toBe(11);
    // Opened after it.
    const deogyusaem = regionSheet("52740")!.levels.find(({ label }) => label === "특수학교")!.schools[0];
    expect(deogyusaem).toMatchObject({ name: "덕유샘학교", change: null });
  });

  it("does not forget the schools that are gone", () => {
    const gone = REGION_CODES.flatMap((code) => regionSheet(code)!.gone);
    expect(gone).toHaveLength(history.closed.length);
    expect(regionSheet("52130")!.gone.find(({ name }) => name === "금암초등학교")).toEqual({ path: "/school/closed-geumam-gunsan", name: "금암초등학교", closedIn: 2025, last: { year: 2024, students: 14 } });
    expect(jeonju.gone).toEqual([]);
  });
});

it("compares the grades, and leaves out no pupil without saying so", () => {
  const { oldest, youngest, special } = jeonju.grades;
  expect(oldest.name).toBe("고3");
  expect(youngest.name).toBe("초1");
  const listed = jeonju.grades.rows.reduce((sum, { now }) => sum + now, 0);
  expect(listed + special).toBe(70444);
});

it("orders the fourteen by pupils and adds up to the province", () => {
  expect(jeonju.ranking.map(({ name }) => name).slice(0, 3)).toEqual(["전주시", "군산시", "익산시"]);
  expect(jeonju.ranking.reduce((sum, { students }) => sum + students, 0)).toBe(165958);
  expect(jeonju.ranking.filter(({ current }) => current).map(({ code }) => code)).toEqual(["52110"]);
});

it("can write every page", () => {
  for (const code of REGION_CODES) expect(JSON.stringify(regionSheet(code)), code).not.toMatch(/NaN|undefined|Infinity/);
});
