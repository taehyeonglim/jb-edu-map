/**
 * Check 8 of validate.ts: the yearly files must say what the official totals,
 * the published series and the latest-year files say. Everything is measured
 * through schoolsForYear/factsForYear, the functions the app itself draws an
 * earlier year with. Pure, so tests can feed it broken copies.
 */
import type { FeatureCollection, MultiPolygon, Polygon } from "geojson";

import { YEARLY_FIELDS, type GradesFile, type SchoolHistoryFile } from "../../../src/lib/history/types";
import { factsForYear, schoolsForYear } from "../../../src/lib/history/year";
import { INDICATOR_IDS } from "../../../src/lib/indicators/registry";
import type { Manifest, SchoolLevel, SeriesFile } from "../../../src/lib/indicators/types";
import type { EducationIssuesFile } from "../../../src/lib/issues/types";
import { chartMaximum, schoolChartMetric } from "../../../src/lib/schools/chart";
import type { School, SchoolsFile } from "../../../src/lib/schools/types";
import { OFFICIAL_EARLIER_YEARS, PROVINCE_CODE } from "../sources";
import { pointInPolygon } from "./point-in-polygon";

export interface HistoryFiles {
  schools: SchoolsFile;
  history: SchoolHistoryFile;
  grades: GradesFile;
  issues: EducationIssuesFile;
  manifest: Manifest;
  series: Record<string, SeriesFile>;
  /** 읍면동 boundaries by 시군 code: unlike regions.geojson they keep the small islands. */
  districts: Record<string, FeatureCollection<Polygon | MultiPolygon, { name: string }>>;
}

export function checkHistory({ schools: { schools }, history, grades, issues, manifest, series, districts }: HistoryFiles): string[] {
  const problems: string[] = [];
  const { years } = history;
  if (years.at(-1) !== manifest.latestYear || JSON.stringify(years) !== JSON.stringify(grades.years))
    return [`school-history.json covers ${years}, grades.json ${grades.years}, manifest.json ends in ${manifest.latestYear}`];

  for (const [id, school] of [...Object.entries(history.schools), ...history.closed.map((s) => [s.id, s] as const)])
    for (const field of YEARLY_FIELDS)
      if (school[field].length !== years.length || school[field].some((value, i) => (value === null) !== (school.students[i] === null)))
        problems.push(`${id}: ${field} is not reported for the same years as students`);

  const maxima = new Map<string, number>();
  years.forEach((year, index) => {
    const open = schoolsForYear(schools, history, year);
    const facts = factsForYear(issues, history, year);
    const one = (yes: boolean) => (yes ? 1 : 0);
    const measures: Record<string, (school: School) => number | null> = {
      students_total: (s) => s.students,
      classes_total: (s) => s.classes,
      teachers_total: (s) => s.teachers,
      schools_total: (s) => one(!s.branch),
      small_schools: (s) => one(!s.branch && s.small),
      zero_entrant_schools: (s) => one(!s.branch && facts.schools[s.id].entrants === 0),
      special_classes: (s) => facts.schools[s.id].specialClasses,
      special_students: (s) => facts.schools[s.id].specialStudents,
    };
    const sum = (id: string, among: (school: School) => boolean) => open.filter(among).reduce((total, s) => total + (measures[id](s) ?? 0), 0);

    for (const id of Object.keys(measures))
      for (const row of series[id].rows.filter((r) => r.year === year)) {
        const total = sum(id, (s) => row.regionCode === PROVINCE_CODE || s.regionCode === row.regionCode);
        if (total !== row.value) problems.push(`${year} ${id} ${row.regionCode}: schools add up to ${total}, series says ${row.value}`);
      }

    for (const [level, official] of Object.entries(OFFICIAL_EARLIER_YEARS[year] ?? {}) as [SchoolLevel, { schools: number; classes: number; students: number }][])
      for (const [name, id] of [["schools", "schools_total"], ["classes", "classes_total"], ["students", "students_total"]] as const) {
        const total = sum(id, (s) => s.level === level);
        if (total !== official[name]) problems.push(`${year} ${level} ${name}: ${total}, official ${official[name]}`);
      }
    if (!OFFICIAL_EARLIER_YEARS[year] && year !== manifest.latestYear) problems.push(`${year}: no official totals to compare with in sources.ts`);

    for (const row of series.students_total.rows.filter((r) => r.year === year)) {
      const { elem, mid, high } = grades.regions[row.regionCode];
      const total = [...elem[index], ...mid[index], ...high[index], grades.specialSchools[row.regionCode][index]].reduce((a, b) => a + b, 0);
      if (total !== row.value) problems.push(`${year} ${row.regionCode}: grades and 특수학교 add up to ${total} students, series says ${row.value}`);
    }

    for (const id of INDICATOR_IDS) {
      const metric = schoolChartMetric(id, undefined, facts);
      if (metric && !metric.heightMode) maxima.set(id, Math.max(maxima.get(id) ?? 0, chartMaximum(open, metric)));
    }
  });
  for (const [id, maximum] of maxima)
    if (manifest.indicators[id].schoolMax !== maximum) problems.push(`${id}: manifest.json says no school exceeds ${manifest.indicators[id].schoolMax}, but one has ${maximum}`);

  for (const school of schools) {
    const past = history.schools[school.id];
    const latest = { ...issues.schools[school.id], students: school.students, classes: school.classes, teachers: school.teachers };
    for (const field of YEARLY_FIELDS)
      if (past?.[field].at(-1) !== latest[field]) problems.push(`${school.id} ${school.name}: ${field} is ${past?.[field].at(-1)} in school-history.json and ${latest[field]} in the latest files`);
  }

  const places = [
    ...history.closed,
    ...schools.flatMap((s) => (history.schools[s.id]?.formerSites ?? []).map((site) => ({ ...site, id: s.id, regionCode: s.regionCode }))),
  ];
  for (const { id, regionCode, lat, lng, near } of places) {
    const district = districts[regionCode].features.find((feature) => pointInPolygon([lng, lat], feature.geometry))?.properties.name;
    if (!district) problems.push(`${id}: (${lng}, ${lat}) is not inside ${regionCode}`);
    else if (near && near.split(" ")[0] !== district) problems.push(`${id}: said to be near ${near}, but (${lng}, ${lat}) is in ${district}`);
  }
  return problems;
}
