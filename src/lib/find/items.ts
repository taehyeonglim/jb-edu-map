/** Everything the finder can go to. Pure, no React import. */
import type { MapCommand } from "../commands/mapCommand";
import type { DataBundle } from "../data/types";
import { regionName, REGIONS } from "../geo/regions";
import type { SchoolHistoryFile } from "../history/types";
import { GROUP_LABELS } from "../indicators/groups";
import { INDICATORS } from "../indicators/registry";
import { METRIC_LABELS, PUBLISHED_ISSUES } from "../issues/registry";
import type { SchoolLevel } from "../indicators/types";
import { displayLabel, valueMap } from "../stats";

export type FindKind = "region" | "school" | "indicator" | "issue" | "year" | "action";

export interface FindItem {
  id: string;
  kind: FindKind;
  name: string;
  /** Shown next to the name, and searched after it. */
  detail: string;
  /** Other names it is found by. */
  also?: string[];
  /** Shown at the end of the line. */
  aside?: string;
  command?: MapCommand;
}

const LEVELS: Record<SchoolLevel, string> = { elem: "초등학교", mid: "중학교", high: "고등학교", special: "특수학교" };

/** How people shorten the names of schools, where that is not simply the start of the name. */
const SHORTER: [RegExp, string][] = [
  [/여자상업고등학교$/, "여상"],
  [/여자고등학교$/, "여고"],
  [/여자중학교$/, "여중"],
  [/공업고등학교$/, "공고"],
  [/상업고등학교$/, "상고"],
  [/외국어고등학교$/, "외고"],
  [/학교사범대학부설고등학교$/, "사대부고"],
  [/교육대학교.*부설초등학교$/, "교대부초"],
];
const shortNames = (name: string) => SHORTER.filter(([long]) => long.test(name)).slice(0, 1).map(([long, short]) => name.replace(long, short));

/** Words for a metric that its label does not have. */
const ALSO: Record<string, string[]> = {
  students_total: ["재학생"],
  students_per_class: ["과밀학급"],
  teachers_total: ["교사수", "선생님"],
  students_per_teacher: ["교사 1인당 학생수"],
  small_schools: ["작은학교 수"],
  small_school_share: ["작은학교 비율"],
  zero_entrant_schools: ["입학생 없는 학교"],
  rural_school_share: ["농어촌 학교"],
};

/** `history` adds the schools that have closed and the names that have changed; null while it is still loading. */
export function findItems({ schools, indicators, series, manifest }: DataBundle, history: SchoolHistoryFile | null): FindItem[] {
  const [students, open] = [valueMap(indicators.students_total), valueMap(indicators.schools_total)];
  const people = (count: number | null | undefined) => (count == null ? undefined : `학생 ${count.toLocaleString("ko-KR")}명`);
  const former = (id: string) => history?.schools[id]?.formerNames?.map(({ name }) => name) ?? [];

  return [
    ...REGIONS.map(({ code, name }): FindItem =>
      ({ id: `region:${code}`, kind: "region", name, detail: `학교 ${open.get(code)}곳`, aside: people(students.get(code)), command: { region: code } })),
    // Equally good names: the larger school first.
    ...[...schools.schools].sort((a, b) => (b.students ?? 0) - (a.students ?? 0)).map((school): FindItem => ({
      id: `school:${school.id}`, kind: "school", name: school.name,
      detail: [regionName(school.regionCode), LEVELS[school.level], ...former(school.id).map((name) => `옛 이름 ${name}`)].join(" · "),
      also: [...shortNames(school.name), ...former(school.id)],
      aside: people(school.students), command: { school: school.id },
    })),
    ...(history?.closed ?? []).map((school): FindItem => ({
      id: `school:${school.id}`, kind: "school", name: school.name,
      detail: `${regionName(school.regionCode)} · ${LEVELS[school.level]} · ${school.closedIn}년 조사부터 폐교`,
      aside: "폐교", command: { school: school.id },
    })),
    ...INDICATORS.map((def): FindItem =>
      ({ id: `indicator:${def.id}`, kind: "indicator", name: displayLabel(def, series), detail: `지표 · ${GROUP_LABELS[def.group]}`, also: ALSO[def.id], command: { indicator: def.id } })),
    ...PUBLISHED_ISSUES.flatMap((issue): FindItem[] => [
      { id: `issue:${issue.id}`, kind: "issue", name: issue.title, detail: "교육문제", also: [METRIC_LABELS[issue.metrics[0]]], command: { issue: issue.id } },
      ...issue.metrics.slice(1).map((metric): FindItem =>
        ({ id: `issue:${issue.id}:${metric}`, kind: "issue", name: METRIC_LABELS[metric], detail: `교육문제 · ${issue.title}`, command: { issue: issue.id, issueMetric: metric } })),
    ]),
    ...manifest.indicators.students_total.years.map((year, index): FindItem =>
      ({ id: `year:${year}`, kind: "year", name: `${year}년 조사`, detail: history ? `${history.referenceDates[index]} 기준` : "조사 연도", command: { year } })),
  ];
}
