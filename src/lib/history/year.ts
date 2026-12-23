/**
 * An earlier survey in the shapes the app already draws, so the map, legend,
 * panels and CSV need no idea of time. Pure functions, no React import: the
 * pipeline validates the published files through the same code.
 */
import type { DataBundle } from "../data/types";
import type { EducationIssuesFile, SchoolIssueFacts } from "../issues/types";
import type { School } from "../schools/types";
import type { ClosedSchool, SchoolHistory, SchoolHistoryFile } from "./types";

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
  const closed = history.closed.filter((school) => openIn(school, index)).map((school: ClosedSchool): School => ({
    id: school.id, name: school.name, level: school.level, branch: school.branch, regionCode: school.regionCode,
    lat: school.lat, lng: school.lng, near: school.near, ...numbers(school), later: { closedIn: school.closedIn },
  }));
  return [...open, ...closed];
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
