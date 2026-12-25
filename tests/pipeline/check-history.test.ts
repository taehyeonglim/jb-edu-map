import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { schoolMaximum } from "../../scripts/pipeline/lib/aggregate";
import { checkHistory, type HistoryFiles } from "../../scripts/pipeline/lib/check-history";
import type { SchoolRow } from "../../scripts/pipeline/lib/kess-xlsx";
import { INDICATORS } from "../../src/lib/indicators/registry";

const read = (file: string) => JSON.parse(readFileSync(`public/data/${file}`, "utf8"));
const shipped: HistoryFiles = {
  schools: read("schools.json"),
  history: read("school-history.json"),
  grades: read("grades.json"),
  issues: read("education-issues.json"),
  manifest: read("manifest.json"),
  districts: Object.fromEntries(readdirSync("public/data/emd").map((file) => [file.replace(".geojson", ""), read(`emd/${file}`)])),
  series: Object.fromEntries(readdirSync("public/data/series").map((file) => [file.replace(".json", ""), read(`series/${file}`)])),
};
/** What the check says after one edit to a copy of the shipped files. */
function after(edit: (files: HistoryFiles) => void): string {
  const files = structuredClone(shipped);
  edit(files);
  return checkHistory(files).join("\n");
}

describe("checkHistory", () => {
  it("has nothing to say about the shipped files", () => {
    expect(checkHistory(shipped)).toEqual([]);
  });

  it("notices one pupil too many in an earlier year", () => {
    const report = after(({ history }) => { history.schools.B000005957.students[1]! += 1; });
    expect(report).toMatch(/2023 .*students_total.*52110/);
    expect(report).toMatch(/2023 elem students: 87299.*87298/);
  });

  it("compares the latest year with the files the app opens with", () => {
    expect(after(({ schools }) => { schools.schools[0].teachers! += 1; })).toMatch(/B000005957.*teachers/);
    expect(after(({ issues }) => { issues.schools.B000005957.entrants! += 1; })).toMatch(/B000005957.*entrants/);
  });

  it("notices a year that is closed in one field and open in another", () => {
    expect(after(({ history }) => { history.closed[0].teachers[0] = null; })).toMatch(/닥나무|closed:.*teachers/);
  });

  it("notices grades that no longer add up to the pupils of a 시군", () => {
    expect(after(({ grades }) => { grades.regions["52790"].mid[2][0] += 1; })).toMatch(/2024.*52790.*grades/);
  });

  it("notices an old site or a closed school outside its 시군", () => {
    expect(after(({ history }) => { history.schools.B000026490.formerSites![0].lng += 1; })).toMatch(/B000026490.*52110/);
    expect(after(({ history }) => { history.closed[0].lat += 1; })).toMatch(new RegExp(`${shipped.history.closed[0].id}.*${shipped.history.closed[0].regionCode}`));
  });

  it("notices a point outside the 읍면동 it claims to stand in", () => {
    expect(after(({ history }) => { history.schools.B000026490.formerSites![0].near = "혁신동"; })).toMatch(/B000026490.*혁신동.*덕진동/);
  });

  it("notices a manifest whose five-year maximum is stale", () => {
    expect(after(({ manifest }) => { manifest.indicators.students_total.schoolMax = 1571; })).toMatch(/students_total.*1571.*1704/);
  });
});

describe("schoolMaximum", () => {
  const rows = [
    { students: 90, classes: 4, teachers: 10 }, { students: 40, classes: 1, teachers: 0 }, { students: null, classes: 9, teachers: null },
  ] as SchoolRow[];
  const aggregateOf = (id: string) => INDICATORS.find((def) => def.id === id)!.aggregate;

  it("is the largest single school, not a total", () => {
    expect(schoolMaximum(aggregateOf("students_total"), rows)).toBe(90);
    expect(schoolMaximum(aggregateOf("students_per_class"), rows)).toBe(40);
  });

  it("skips schools with nothing to divide by", () => {
    expect(schoolMaximum(aggregateOf("students_per_teacher"), rows)).toBe(9);
  });

  it("has no value for indicators that count schools", () => {
    expect(schoolMaximum(aggregateOf("schools_total"), rows)).toBeUndefined();
    expect(schoolMaximum(aggregateOf("small_school_share"), rows)).toBeUndefined();
  });
});
