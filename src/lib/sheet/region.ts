/** What the page of one 시군 says, from the same yearly files that the map reads. */
import { formatInt, formatPercent } from "../format";
import { PROVINCE_CODE, REGIONS, isRegionCode, regionName } from "../geo/regions";
import { gradeRows, type GradePyramidRows, type GradeRow } from "../history/grades";
import type { SeriesFile } from "../indicators/types";
import { ACTIVE_PROFILE } from "../profiles";
import { SCHOOL_LEVEL_NAMES, SCHOOL_LEVEL_ORDER } from "../schoolVisuals";
import { GRADES, HISTORY, SCHOOLS, SERIES } from "./data";
import { schoolPath } from "./paths";
import { changeSince, sheetRow, type SheetRow } from "./wording";

export interface RegionSheet {
  code: string;
  name: string;
  lead: [string, string];
  years: number[];
  students: number[];
  rows: SheetRow[];
  grades: GradePyramidRows & { oldest: GradeRow; youngest: GradeRow; /** Pupils of 특수학교, of whom the survey gives no grade. */ special: number };
  /** Schools, and 분교장 on top of them: the yearly count leaves those out. */
  counts: { main: number; branch: number };
  /** `change`: since the first survey, null where the school was not in it. */
  levels: { label: string; schools: { path: string; name: string; students: number | null; change: number | null }[] }[];
  gone: { path: string; name: string; closedIn: number; last: { year: number; students: number } }[];
  /** All 시군 by pupils. */
  ranking: { code: string; name: string; students: number; current: boolean }[];
  mapHref: string;
}

const { years } = HISTORY, newest = years.length - 1;

const yearly = (series: SeriesFile, code: string) => years.map((year) => {
  const value = series.rows.find((row) => row.regionCode === code && row.year === year)?.value;
  if (typeof value !== "number") throw new Error(`${series.id} has no value for ${code} in ${year}`);
  return value;
});

export function regionSheet(code: string): RegionSheet | null {
  if (!isRegionCode(code)) return null;
  const students = yearly(SERIES.students, code), now = students[newest];
  const pyramid = gradeRows(GRADES, code, years[newest])!;
  const here = SCHOOLS.filter((school) => school.regionCode === code);
  return {
    code, years, students,
    name: regionName(code),
    lead: [
      `학생 ${formatInt(now)}명이 다닙니다. ${ACTIVE_PROFILE.province.shortName} 학생의 ${formatPercent((now / yearly(SERIES.students, PROVINCE_CODE)[newest]) * 100)}입니다.`,
      changeSince(years[0], students[0], now),
    ],
    rows: [
      sheetRow("학교", "곳", yearly(SERIES.schoolCount, code)),
      sheetRow("학급", "개", yearly(SERIES.classes, code)),
      sheetRow("학급당 학생", "명", yearly(SERIES.perClass, code), 1),
      sheetRow("교원", "명", yearly(SERIES.teachers, code)),
      sheetRow("교원 1인당 학생", "명", yearly(SERIES.perTeacher, code), 1),
      sheetRow("소규모학교", "곳", yearly(SERIES.smallSchools, code)),
      sheetRow("신입생 없는 학교", "곳", yearly(SERIES.withoutEntrants, code)),
    ],
    grades: { ...pyramid, oldest: pyramid.rows[0], youngest: pyramid.rows[pyramid.rows.length - 1], special: GRADES.specialSchools[code]?.[newest] ?? 0 },
    counts: { main: here.filter(({ branch }) => !branch).length, branch: here.filter(({ branch }) => branch).length },
    levels: SCHOOL_LEVEL_ORDER.map((level) => ({
      label: SCHOOL_LEVEL_NAMES[level],
      schools: here.filter((school) => school.level === level)
        .sort((a, b) => (b.students ?? -1) - (a.students ?? -1) || a.name.localeCompare(b.name, "ko"))
        .map(({ id, name, students: count }) => {
          const then = HISTORY.schools[id].students[0];
          return { path: schoolPath(id), name, students: count, change: count === null || then === null ? null : count - then };
        }),
    })).filter(({ schools }) => schools.length > 0),
    gone: HISTORY.closed.filter((school) => school.regionCode === code)
      .sort((a, b) => b.closedIn - a.closedIn || a.name.localeCompare(b.name, "ko"))
      .map(({ id, name, closedIn, students: past }) => {
        const last = past.findLastIndex((value) => value !== null);
        return { path: schoolPath(id), name, closedIn, last: { year: years[last], students: past[last] ?? 0 } };
      }),
    ranking: REGIONS.map((region) => ({ code: region.code, name: region.name, students: yearly(SERIES.students, region.code)[newest], current: region.code === code }))
      .sort((a, b) => b.students - a.students),
    mapHref: `/?region=${code}`,
  };
}
