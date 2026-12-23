import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";
import { marksFor, type WorldMarks } from "@/components/world/marks";
import { loadBundle } from "@/lib/data/load";
import type { DataBundle } from "@/lib/data/types";
import type { SchoolHistoryFile } from "@/lib/history/types";
import { bundleForYear, factsForYear } from "@/lib/history/year";
import { INDICATORS } from "@/lib/indicators/registry";
import { buildIssueModel } from "@/lib/issues/model";
import { issueById } from "@/lib/issues/registry";
import type { EducationIssuesFile } from "@/lib/issues/types";
import { buildMapMetric, MISSING_COLOR } from "@/lib/mapMetrics";
import { hasCoordinates } from "@/lib/schools/filter";

const facts = JSON.parse(readFileSync("public/data/education-issues.json", "utf8")) as EducationIssuesFile;
const history = JSON.parse(readFileSync("public/data/school-history.json", "utf8")) as SchoolHistoryFile;
let bundle: DataBundle;
beforeAll(async () => { bundle = await loadBundle(async (url) => new Response(readFileSync(`public${url}`, "utf8"))); });

type Extra = Partial<Omit<Parameters<typeof marksFor>[0], "metric" | "schools">>;
function show(indicator: string, extra: Extra = {}, from = bundle, withFacts = facts): WorldMarks {
  return marksFor({
    metric: buildMapMetric(from, indicator, null, withFacts), schools: from.schools.schools.filter(hasCoordinates),
    chart: "auto", selectedCode: null, compareCode: null, chosenId: null, ...extra,
  });
}
const sum = (marks: WorldMarks) => marks.schools.reduce((all, school) => all + school.value, 0);

describe("marksFor", () => {
  it("shows people as lights, other school values as pillars, and 시군 values as plates", () => {
    const kinds = Object.fromEntries(INDICATORS.map(({ id }) => { const marks = show(id); return [id, marks.plates ? "plates" : marks.kind]; }));
    expect(kinds).toEqual({
      students_total: "lights", teachers_total: "lights", special_students: "lights",
      schools_total: "pillars", classes_total: "pillars", students_per_class: "pillars", students_per_teacher: "pillars",
      small_schools: "pillars", zero_entrant_schools: "pillars", special_classes: "pillars",
      students_change_5y: "plates", small_school_share: "plates", rural_school_share: "plates", closed_schools: "plates",
      closed_schools_unused: "plates", closed_schools_recent: "plates", site_area_per_student: "plates", classrooms_per_school: "plates",
    });
  });

  it("names the person one light stands for, and gives other people than pupils another colour", () => {
    const light = (id: string) => buildMapMetric(bundle, id, null, facts).light;
    expect(light("students_total")?.person).toBe("학생");
    expect(light("teachers_total")?.person).toBe("교원");
    expect(light("special_students")?.person).toBe("특수학급·특수학교 학생");
    expect(new Set(["students_total", "teachers_total", "special_students"].map((id) => light(id)?.color?.join())).size).toBe(3);
    for (const id of ["classes_total", "students_per_class", "small_schools", "closed_schools"]) expect(light(id), id).toBeNull();
  });

  it("lights one light for every pupil of every survey", () => {
    const totals = history.years.map((year) => sum(show("students_total", {}, bundleForYear(bundle, history, year), factsForYear(facts, history, year))));
    expect(totals).toEqual([189_764, 184_736, 179_984, 174_003, 165_958]);
    expect(sum(show("teachers_total"))).toBe(18_910);
  });

  it("keeps one height scale for every survey", () => {
    for (const year of history.years) expect(show("students_total", {}, bundleForYear(bundle, history, year)).peak).toBe(1704);
  });

  it("gives a school its own place again after it has moved", () => {
    const place = (year: number, id: string) => show("students_total", {}, bundleForYear(bundle, history, year)).schools.find((school) => school.key.startsWith(id))!.key;
    const [moved] = Object.entries(history.schools).find(([, school]) => school.formerSites?.some((site) => site.from <= 2022))!;
    expect(place(2022, moved)).not.toBe(place(2026, moved));
    expect(place(2026, "B000005959")).toBe(place(2022, "B000005959"));
  });

  it("leaves out schools without a value instead of showing them as nothing", () => {
    const marks = show("zero_entrant_schools");
    const metric = buildMapMetric(bundle, "zero_entrant_schools", null, facts);
    const with0 = bundle.schools.schools.filter((school) => metric.value(school) === 1).length;
    expect(marks.schools.filter((school) => school.value > 0)).toHaveLength(with0);
    expect(marks.schools.every((school) => Number.isFinite(school.value))).toBe(true);
    expect(marks.schools.some((school) => school.color === MISSING_COLOR)).toBe(false);
  });

  it("draws every school of a membership count equally low, and ratios lower than amounts", () => {
    expect(show("schools_total")).toMatchObject({ peak: 1 });
    expect(show("schools_total").reach).toBeLessThan(0.15);
    expect(show("students_per_class").reach).toBeLessThan(show("classes_total").reach);
    expect(show("classes_total").reach).toBe(1);
  });

  it("follows 학교 표현: solid pillars for everything, or only dots", () => {
    expect(show("students_total", { chart: "columns" }).kind).toBe("pillars");
    expect(show("students_total", { chart: "dots" })).toMatchObject({ kind: "none", schools: [] });
    expect(show("closed_schools", { chart: "columns" })).toMatchObject({ kind: "none", schools: [] });
  });

  it("steps back everywhere but in the chosen 시군 and the one it is compared with", () => {
    const marks = show("students_total", { selectedCode: "52110", compareCode: "52130" });
    const clear = new Set(marks.schools.filter((school) => !school.faint).map((school) => bundle.schools.schools.find((s) => school.key.startsWith(s.id))!.regionCode));
    expect([...clear].sort()).toEqual(["52110", "52130"]);
    expect(marks.schools.filter((school) => !school.faint && bundle.schools.schools.find((s) => school.key.startsWith(s.id))!.regionCode === "52110").reduce((all, s) => all + s.value, 0)).toBe(70_444);
    expect(show("students_total").schools.some((school) => school.faint)).toBe(false);
  });

  it("marks the chosen school", () => {
    expect(show("students_total", { chosenId: "B000005959" }).schools.filter((school) => school.chosen).map((school) => school.key.split("@")[0])).toEqual(["B000005959"]);
  });

  it("gives each 시군 the colour its legend names", () => {
    const metric = buildMapMetric(bundle, "small_school_share", null, facts);
    const { plates } = show("small_school_share");
    expect(Object.keys(plates!)).toHaveLength(14);
    for (const color of Object.values(plates!)) expect(metric.legend.map((item) => item.color.join())).toContain(color.join());
  });

  it("puts the small schools of 작은학교 over the colours of the 시군", () => {
    const issue = buildIssueModel(bundle, facts, issueById("regional-sustainability")!, "decline-small");
    const metric = buildMapMetric(bundle, "students_total", issue, facts);
    const marks = marksFor({ metric, schools: issue.schools.filter(hasCoordinates), chart: "auto", selectedCode: null, compareCode: null, chosenId: null });
    expect(marks.kind).toBe("lights");
    expect(Object.keys(marks.plates!)).toHaveLength(14);
    // Measured against each other, not against a school of 1,600: that would leave nothing to see. Low enough to keep the colours below in view.
    expect(marks.peak).toBe(60);
    expect(marks.reach).toBeLessThanOrEqual(0.25);
  });
});
