/**
 * Joins the yearly KESS school lists into one history per school. Pure
 * functions only; scripts/pipeline/build-history.ts wires them to files and
 * scripts/pipeline/school-lineage.ts holds the reviewed links they check.
 */
import {
  YEARLY_FIELDS,
  type ClosedSchool,
  type FormerSite,
  type GradesFile,
  type SchoolHistory,
  type SchoolHistoryFile,
} from "../../../src/lib/history/types";
import type { SchoolLevel } from "../../../src/lib/indicators/types";
import type { School } from "../../../src/lib/schools/types";
import { INCLUDED_STATUSES, KESS_STATS_SOURCE, PROVINCE_CODE } from "../sources";
import type { RegionGrades, SchoolRow } from "./kess-xlsx";

/** One data/interim/kess-<year>.json. */
export interface Survey {
  year: number;
  referenceDate: string;
  rows: SchoolRow[];
  grades: Record<string, RegionGrades>;
}

interface SchoolKey {
  regionCode: string;
  level: SchoolLevel;
}

export interface Lineage {
  renames: readonly (SchoolKey & {
    from: string;
    to: string;
    /** First survey with the new name. */
    since: number;
  })[];
  closed: readonly (SchoolKey & {
    id: string;
    name: string;
    /** Last survey that lists it as open. */
    lastYear: number;
    lat: number;
    lng: number;
    near?: string;
  })[];
  formerSites: readonly (FormerSite & { schoolId: string })[];
  opened: readonly { schoolId: string; year: number }[];
  /** Schools whose survey address changed although they did not move. */
  sameSite: readonly string[];
  /** Schools that kept their identity but got a new KEDI code, with the first survey that uses it. */
  newCodes: readonly { schoolId: string; year: number }[];
}

/**
 * "시군 도로명 번호" of a survey address, without the 구·읍·면, the 동 in
 * brackets, whatever follows it, and the school name KESS often glues to the
 * number. Road names are unique within a 시군, and the dropped parts are where
 * the surveys contradict themselves for schools that never moved.
 */
export function roadAddress(address: string): string {
  const [, region, rest] = /([가-힣]+[시군])\s+(.*)$/.exec(address.split("(")[0]) ?? [];
  const street = rest?.replace(/^(?:[가-힣]+[구읍면]\s+)+/, "").replace(/\s+/g, "") ?? "";
  const match = /^(.+?(?:로|길)(?:\d+번?[가-힣]*길)?)(\d+(?:-\d+)?)/.exec(street);
  if (!match) throw new Error(`No road address in ${JSON.stringify(address)}`);
  return `${region} ${match[1]} ${match[2]}`;
}

const keyOf = (school: SchoolKey, name: string) => `${school.regionCode}|${school.level}|${name.replace(/\s+/g, "")}`;

/** Throws one error naming every school the lineage does not explain. */
export function buildHistory(
  surveys: readonly Survey[],
  schools: readonly Pick<School, "id" | "kediCode">[],
  lineage: Lineage,
): SchoolHistoryFile {
  const sorted = [...surveys].sort((a, b) => a.year - b.year);
  const years = sorted.map((survey) => survey.year);
  const last = sorted.length - 1;
  const problems: string[] = [];

  // Every name a school has carried, resolved to its id: the latest survey
  // through the KEDI code, closed schools through the reviewed list.
  const idByCode = new Map(schools.map((school) => [school.kediCode, school.id]));
  const idByKey = new Map<string, string>(lineage.closed.map((school) => [keyOf(school, school.name), school.id]));
  const openRows = (survey: Survey) => survey.rows.filter((row) => INCLUDED_STATUSES.includes(row.status));
  for (const row of openRows(sorted[last])) {
    const id = row.kediCode && idByCode.get(row.kediCode);
    if (id) idByKey.set(keyOf(row, row.name), id);
    else problems.push(`${years[last]} ${row.name}: no school with KEDI code ${row.kediCode} in schools.json`);
  }
  const renames = [...lineage.renames].sort((a, b) => a.since - b.since);
  const latestName = (row: SchoolRow, year: number) =>
    renames.reduce(
      (name, r) => (r.regionCode === row.regionCode && r.level === row.level && r.from === name && year < r.since ? r.to : name),
      row.name,
    );

  const rowsById = new Map<string, (SchoolRow | undefined)[]>();
  sorted.forEach((survey, i) => {
    for (const row of openRows(survey)) {
      const id = idByKey.get(keyOf(row, latestName(row, survey.year)));
      if (!id) {
        if (i < last) problems.push(`${survey.year} ${row.name} (${row.regionCode}): gone from the ${years[last]} survey, and in neither \`renames\` nor \`closed\``);
        continue;
      }
      const found = rowsById.get(id) ?? new Array<SchoolRow | undefined>(years.length).fill(undefined);
      if (found[i]) problems.push(`${survey.year} ${row.name}: second row for ${id}`);
      found[i] = row;
      rowsById.set(id, found);
    }
  });

  const histories = new Map<string, SchoolHistory>();
  for (const [id, rows] of rowsById) {
    const first = rows.findIndex(Boolean);
    const end = rows.findLastIndex(Boolean);
    const name = rows[end]!.name;
    if (first > 0 && !lineage.opened.some((o) => o.schoolId === id && o.year === years[first]))
      problems.push(`${name}: first seen in ${years[first]}, but not in \`opened\``);
    if (rows.slice(first, end + 1).some((row) => !row)) problems.push(`${name}: missing from a survey between ${years[first]} and ${years[end]}`);

    const sites = lineage.formerSites.filter((site) => site.schoolId === id);
    const formerNames: { name: string; until: number }[] = [];
    const moved = new Set<number>(); // index of the first survey at a new address
    for (let i = first; i <= end; i++) {
      const row = rows[i];
      const previous = rows[i - 1];
      if (!row) continue;
      for (const field of YEARLY_FIELDS)
        if (row[field] === null) problems.push(`${years[i]} ${row.name}: ${field} is blank`);
      if (!previous) continue;
      const [before, after] = [roadAddress(previous.address), roadAddress(row.address)];
      const rename = previous.name === row.name ? undefined : renames.find((r) => r.since === years[i] && r.to === row.name && r.regionCode === row.regionCode);
      if (previous.name !== row.name) formerNames.push({ name: previous.name, until: years[i - 1] });
      if (previous.kediCode && row.kediCode && previous.kediCode !== row.kediCode && !lineage.newCodes.some((c) => c.schoolId === id && c.year === years[i]))
        problems.push(`${years[i]} ${row.name}: KEDI code changed from ${previous.kediCode} to ${row.kediCode}`);
      if (before === after) continue;
      if (rename) problems.push(`${years[i]} ${previous.name} → ${row.name}: renamed, but ${before} is not ${after}`);
      else if (!lineage.sameSite.includes(id)) {
        moved.add(i);
        if (!sites.some((site) => site.to === years[i - 1] || site.from === years[i]))
          problems.push(`${years[i]} ${row.name}: moved from ${before} to ${after}, but not in \`formerSites\` or \`sameSite\``);
      }
    }
    for (const site of sites) {
      const starts = years.indexOf(site.from);
      const next = years.indexOf(site.to) + 1;
      if (starts < 0 || next < 1 || (starts > first && !moved.has(starts)) || (next <= end && !moved.has(next)))
        problems.push(`${id} ${name}: the surveys show no move around ${site.from}-${site.to}`);
    }

    histories.set(id, {
      ...(Object.fromEntries(YEARLY_FIELDS.map((field) => [field, rows.map((row) => row?.[field] ?? null)])) as Pick<SchoolHistory, (typeof YEARLY_FIELDS)[number]>),
      ...(formerNames.length ? { formerNames } : {}),
      ...(sites.length ? { formerSites: sites.map((site) => ({ from: site.from, to: site.to, lat: site.lat, lng: site.lng, ...(site.near ? { near: site.near } : {}) })) } : {}),
    });
  }

  for (const r of renames)
    if (!sorted.some((survey) => survey.year === r.since - 1 && survey.rows.some((row) => keyOf(row, row.name) === keyOf(r, r.from))))
      problems.push(`${r.from} → ${r.to}: no such school in ${r.since - 1}`);
  for (const { id } of schools) if (!histories.has(id)) problems.push(`${id}: in schools.json, but not in the ${years[last]} survey`);

  const closed: ClosedSchool[] = [];
  for (const entry of lineage.closed) {
    const history = histories.get(entry.id);
    histories.delete(entry.id);
    const next = sorted.find((survey) => survey.year === entry.lastYear + 1);
    const row = rowsById.get(entry.id)?.findLast(Boolean);
    if (!history || !row || rowsById.get(entry.id)!.findLastIndex(Boolean) !== years.indexOf(entry.lastYear))
      problems.push(`${entry.name}: ${entry.lastYear} is not the last survey that lists it as open`);
    else if (!next?.rows.some((r) => r.status === "폐교" && keyOf(r, r.name) === keyOf(entry, entry.name)))
      problems.push(`${entry.name}: the ${entry.lastYear + 1} survey does not list it as 폐교`);
    else {
      const { id, name, level, regionCode, lat, lng, near } = entry;
      closed.push({ id, name, level, branch: row.branch, regionCode, lat, lng, ...(near ? { near } : {}), closedIn: next.year, ...history });
    }
  }

  if (problems.length) throw new Error(`school lineage: ${problems.length} problem(s)\n- ${problems.join("\n- ")}`);
  return {
    version: 1,
    years,
    referenceDates: sorted.map((survey) => survey.referenceDate),
    source: { name: KESS_STATS_SOURCE.name, url: KESS_STATS_SOURCE.url },
    schools: Object.fromEntries([...histories].sort(([a], [b]) => a.localeCompare(b))),
    closed,
  };
}

/** 시군 and province totals per grade, and the 특수학교 pupils who have none. */
export function buildGrades(surveys: readonly Survey[]): GradesFile {
  const sorted = [...surveys].sort((a, b) => a.year - b.year);
  const codes = Object.keys(sorted[0].grades);
  const add = (lists: number[][]) => lists[0].map((_, grade) => lists.reduce((sum, list) => sum + list[grade], 0));
  const levels = ["elem", "mid", "high"] as const;
  const regions = Object.fromEntries(
    [...codes, PROVINCE_CODE].map((code) => [
      code,
      Object.fromEntries(
        levels.map((level) => [
          level,
          sorted.map((survey) => (code === PROVINCE_CODE ? add(codes.map((c) => survey.grades[c][level])) : survey.grades[code][level])),
        ]),
      ),
    ]),
  ) as GradesFile["regions"];
  const special = (survey: Survey, code: string) =>
    survey.rows
      .filter((row) => row.level === "special" && INCLUDED_STATUSES.includes(row.status) && (code === PROVINCE_CODE || row.regionCode === code))
      .reduce((sum, row) => sum + (row.students ?? 0), 0);
  return {
    version: 1,
    years: sorted.map((survey) => survey.year),
    referenceDates: sorted.map((survey) => survey.referenceDate),
    source: { name: KESS_STATS_SOURCE.name, url: KESS_STATS_SOURCE.url },
    regions,
    specialSchools: Object.fromEntries([...codes, PROVINCE_CODE].map((code) => [code, sorted.map((survey) => special(survey, code))])),
  };
}
