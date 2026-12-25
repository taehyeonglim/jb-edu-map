/**
 * An earlier survey in the shapes the app already draws, so the map, legend,
 * panels and CSV need no idea of time. Pure functions, no React import: the
 * pipeline validates the published files through the same code.
 */
import type { DataBundle } from "../data/types";
import type { EducationIssuesFile, SchoolIssueFacts } from "../issues/types";
import type { School } from "../schools/types";
import type { ClosedSchool, FormerSite, SchoolHistory, SchoolHistoryFile, YearlyField } from "./types";

function yearIndex(history: SchoolHistoryFile, year: number): number {
  const index = history.years.indexOf(year);
  if (index < 0) throw new Error(`school-history.json has no ${year} survey`);
  return index;
}

const openIn = (school: SchoolHistory, index: number) => school.students[index] !== null;

/** The schools open in one survey, with the name, place and numbers they had in it. */
export function schoolsForYear(schools: readonly School[], history: SchoolHistoryFile, year: number): School[] {
  const index = yearIndex(history, year);
  const numbers = (past: SchoolHistory) => {
    const [students, classes, teachers] = [past.students[index], past.classes[index], past.teachers[index]];
    return {
      students, classes, teachers,
      studentsPerClass: students !== null && classes ? Math.round((students / classes) * 100) / 100 : null,
      small: students !== null && students <= 60,
      status: `${year}년 조사`,
    };
  };
  const open = schools.flatMap((school): School[] => {
    const past = history.schools[school.id];
    if (!past || !openIn(past, index)) return [];
    const name = past.formerNames?.find((former) => year <= former.until)?.name;
    const site = past.formerSites?.find((former) => former.from <= year && year <= former.to);
    return [{
      ...school,
      ...numbers(past),
      ...(name ? { name } : {}),
      ...(site ? { lat: site.lat, lng: site.lng, near: site.near } : {}),
      ...(name || site ? { later: { ...(name ? { name: school.name } : {}), ...(site ? { moved: true as const } : {}) } } : {}),
    }];
  });
  const closed = history.closed.filter((school) => openIn(school, index))
    .map((school): School => ({ ...closedPlace(school), ...numbers(school), later: { closedIn: school.closedIn } }));
  return [...open, ...closed];
}

const closedPlace = ({ id, name, level, branch, regionCode, lat, lng, near }: ClosedSchool) => ({ id, name, level, branch, regionCode, lat, lng, near });

/** A known school in a survey it is not part of, so that its card can stay open while the years play. */
export function absentSchool(schools: readonly School[], history: SchoolHistoryFile, id: string, year: number): School | null {
  const closed = history.closed.find((school) => school.id === id);
  const past = closed ?? history.schools[id];
  if (!past || openIn(past, yearIndex(history, year))) return null;
  const numbers = { students: null, classes: null, teachers: null, studentsPerClass: null, small: false };
  if (closed) return { ...closedPlace(closed), ...numbers, status: `${closed.closedIn}년 조사부터 폐교` };
  const opened = history.years[past.students.findIndex((value) => value !== null)];
  return { ...schools.find((school) => school.id === id)!, ...numbers, status: `${opened}년 조사부터 있는 학교` };
}

export function historyOf(history: SchoolHistoryFile, id: string): SchoolHistory | null {
  return history.schools[id] ?? history.closed.find((school) => school.id === id) ?? null;
}

/** What the schools, or those `among` them, lost and gained between two surveys, added up school by school. The totals only tell the difference of the two. */
export function turnover(history: SchoolHistoryFile, field: YearlyField, from: number, to: number, among?: ReadonlySet<string>): { gone: number; come: number } {
  const [before, after] = [yearIndex(history, from), yearIndex(history, to)];
  const sum = { gone: 0, come: 0 };
  for (const [id, school] of [...Object.entries(history.schools), ...history.closed.map((one) => [one.id, one] as const)]) {
    if (among && !among.has(id)) continue;
    const change = (school[field][after] ?? 0) - (school[field][before] ?? 0);
    if (change < 0) sum.gone -= change;
    else sum.come += change;
  }
  return sum;
}

/** The surveys at a former site: "2023년까지", or "2023~2024년" where the school had stood in its present place before. */
export function periodAt({ from, to }: FormerSite, firstSurvey: number): string {
  return from <= firstSurvey ? `${to}년까지` : `${from < to ? `${from}~` : ""}${to}년`;
}

/** What was different about a school in earlier surveys, for its card on the newest one. */
export function changesBefore({ formerNames = [], formerSites = [] }: SchoolHistory, firstSurvey: number): string[] {
  return [
    ...formerNames.map(({ name, until }) => `${until}년까지 ${name}`),
    ...formerSites.slice(-1).map((site) => `${periodAt(site, firstSurvey)} 다른 위치`),
  ];
}

/** What has changed about a school since the survey on screen, in short notes for its card and the CSV. */
export function changesSince({ later, near }: Pick<School, "later" | "near">): string[] {
  return [
    later?.name && `지금 이름 ${later.name}`,
    later?.moved && "그 뒤 지금 위치로 이전",
    later?.closedIn && `${later.closedIn}년 조사부터 폐교`,
    near && `위치 근사 · ${near} 중심`,
  ].filter((note): note is string => !!note);
}

/** The per-school facts three indicators read, from the survey itself. Teacher placements have no yearly data. */
export function factsForYear(latest: EducationIssuesFile, history: SchoolHistoryFile, year: number): EducationIssuesFile {
  const index = yearIndex(history, year);
  const facts = (past: SchoolHistory, kediCode: string, isMain: boolean): SchoolIssueFacts => ({
    kediCode, isMain, status: `${year}년 조사`,
    entrants: past.entrants[index], specialClasses: past.specialClasses[index], specialStudents: past.specialStudents[index],
  });
  return {
    ...latest,
    statsReferenceDate: history.referenceDates[index],
    schools: Object.fromEntries([
      ...Object.entries(history.schools).filter(([, past]) => openIn(past, index))
        .map(([id, past]) => [id, facts(past, latest.schools[id].kediCode, latest.schools[id].isMain)] as const),
      ...history.closed.filter((past) => openIn(past, index)).map((past) => [past.id, facts(past, "", !past.branch)] as const),
    ]),
  };
}

/** The loaded bundle as of one survey. Indicators without yearly data keep their own file and date. */
export function bundleForYear<B extends DataBundle>(bundle: B, history: SchoolHistoryFile, year: number): B {
  const referenceDate = history.referenceDates[yearIndex(history, year)];
  if (year === bundle.manifest.latestYear) return bundle;
  const { schools, manifest } = bundle;
  return {
    ...bundle,
    manifest: {
      ...manifest,
      latestYear: year,
      sources: manifest.sources.map((source) => (source.name === history.source.name ? { ...source, referenceDate } : source)),
    },
    schools: {
      referenceDate: { ...schools.referenceDate, stats: referenceDate },
      source: { ...schools.source, stats: { ...schools.source.stats, referenceDate } },
      schools: schoolsForYear(schools.schools, history, year),
    },
    indicators: Object.fromEntries(Object.entries(bundle.indicators).map(([id, file]) => {
      const rows = bundle.series[id]?.rows.filter((row) => row.year === year);
      return [id, rows?.length
        ? { ...file, year, referenceDate, source: { ...file.source, year }, rows: rows.map(({ regionCode, value }) => ({ regionCode, value })) }
        : file];
    })),
  };
}
