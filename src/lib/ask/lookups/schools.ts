/**
 * Searches about single schools. How many children with special needs a school
 * has is left to the totals of a 시군: in one school it can point at one child.
 */
import { josa } from "es-hangul";

import { search } from "../../find/search";
import { formatDecimal, formatInt } from "../../format";
import { PROVINCE_CODE, regionName } from "../../geo/regions";
import type { SchoolHistory, YearlyField } from "../../history/types";
import { historyOf, schoolsForYear } from "../../history/year";
import { SCHOOL_LEVEL_NAMES } from "../../schoolVisuals";
import { schoolPath } from "../../sheet/paths";
import { schoolSheet } from "../../sheet/school";
import { BUNDLE, HISTORY, QUESTIONS } from "../data";
import { SCHOOLS, schoolsNamed } from "../names";
import type { Cell, Column, Lookup, Order, Row } from "../table";
import { changeOf, people, rate, rateOf, sign, survey, words } from "./cells";
import { inOrder, yearColumns } from "./regions";
import { FIRST, LATEST, levelOf, PROVINCE, regionCode, SPAN, YEARS } from "./words";

const per = (part: number | null, whole: number | null) => (part === null || !whole ? null : part / whole);
interface MeasureOf { read: (past: Pick<SchoolHistory, YearlyField>, survey: number) => number | null; unit: string; digits: number }
const MEASURES = {
  학생: { read: ({ students }, at) => students[at], unit: "명", digits: 0 },
  신입생: { read: ({ entrants }, at) => entrants[at], unit: "명", digits: 0 },
  학급: { read: ({ classes }, at) => classes[at], unit: "학급", digits: 0 },
  "학급당 학생": { read: ({ students, classes }, at) => per(students[at], classes[at]), unit: "명", digits: 1 },
  교원: { read: ({ teachers }, at) => teachers[at], unit: "명", digits: 0 },
  "교원 1인당 학생": { read: ({ students, teachers }, at) => per(students[at], teachers[at]), unit: "명", digits: 1 },
  특수학급: { read: ({ specialClasses }, at) => specialClasses[at], unit: "학급", digits: 0 },
} satisfies Record<string, MeasureOf>;
type Measure = keyof typeof MEASURES;
const MEASURE_NAMES = Object.keys(MEASURES) as Measure[], CHANGES = ["학생 변화", "학생 변화율"] as const;
export const SCHOOL_METRICS = [...MEASURE_NAMES, ...CHANGES];

function cellOf(measure: Measure, value: number | null, change = false): Cell | null {
  if (value === null) return null;
  const { unit, digits } = MEASURES[measure], size = formatDecimal(change ? Math.abs(value) : value, digits);
  return { text: `${change ? sign(value, size) : ""}${size}${unit}`, value, ...(!digits && !change && { counts: true }) };
}

/** The whole province is no 시군 to look in. */
const oneRegion = (region?: string) => (region === PROVINCE ? undefined : region);

export function listSchools({ metric, order, limit = 10, at_least = -Infinity, at_most = Infinity, region: place, level, year = LATEST }: {
  metric: (typeof SCHOOL_METRICS)[number]; order: Order; limit?: number; at_least?: number; at_most?: number; region?: string; level?: string; year?: number;
}): Lookup {
  const region = oneRegion(place);
  const inPercent = metric === "학생 변화율", changes = inPercent || metric === "학생 변화", measure: Measure = changes ? "학생" : metric as Measure;
  const at = YEARS.indexOf(year), code = region && regionCode(region), kind = level && levelOf(level);
  const fitting = schoolsForYear(BUNDLE.schools.schools, HISTORY, year)
    .filter((school) => !school.branch && (!code || school.regionCode === code) && (!kind || school.level === kind))
    .flatMap(({ id, name, regionCode: home }) => {
      const past = historyOf(HISTORY, id)!, then = past.students[0], now = past.students[at];
      const value = !changes ? MEASURES[measure].read(past, at) : inPercent ? rateOf(then, now) : changeOf(then, now);
      return value === null || value < at_least || value > at_most ? [] : [{ id, name, home, then, now, value }];
    })
    .sort((a, b) => inOrder(order)(a.value, b.value) || a.name.localeCompare(b.name, "ko"));

  const unit = inPercent ? "%" : MEASURES[measure].unit, large = order === "largest_first";
  const limits = [at_least > -Infinity && `${formatInt(at_least)}${unit} 이상`, at_most < Infinity && `${formatInt(at_most)}${unit} 이하`].filter(Boolean).join(" ");
  const sorted = changes ? `많이 ${large ? "늘어난" : "줄어든"} 순서` : `${large ? "많은" : "적은"} 순서`;
  const columns: Column[] = changes
    ? [...[FIRST, year].map((one) => ({ name: `${one}년`, years: [one] })), ...["변화", "변화율"].map((name) => ({ name, years: [FIRST, year], change: true as const }))]
    : [...new Set([metric, "학생"])].map((name) => ({ name, years: [year] }));
  const count = `조건에 맞는 학교는 ${formatInt(fitting.length)}곳`;
  return {
    title: `${region ?? PROVINCE} ${level ?? "학교"} 가운데 ${limits ? `${changes ? "학생 변화" : metric} ${limits}, ` : `${measure}이 `}${sorted}, ${changes ? `${FIRST}년과 ` : ""}${year}년`,
    rowTitle: "학교",
    columns: [...(region ? [] : [{ name: "지역", years: [] }]), ...columns],
    rows: fitting.slice(0, limit).map(({ id, name, home, then, now, value }): Row => ({
      name, about: [id],
      cells: [
        ...(region ? [] : [words(regionName(home))]),
        ...(changes
          ? [cellOf("학생", then), cellOf("학생", now), cellOf("학생", changeOf(then, now), true), rate(rateOf(then, now))]
          : [cellOf(measure, value), ...(measure === "학생" ? [] : [cellOf("학생", now)])]),
      ],
    })),
    notes: changes
      ? [`${count}입니다.`, "두 조사에 모두 있는 본교만 견주었습니다."]
      : [`${count}이고, 학생은 모두 ${formatInt(fitting.reduce((sum, { now }) => sum + (now ?? 0), 0))}명입니다.`, "본교만 세고 분교장은 뺐습니다."],
    source: survey(...(changes && year !== FIRST ? [FIRST, year] : [year])), scope: [code ?? PROVINCE_CODE, ...(level ? [level] : [])],
    ranked: { by: (region ? 0 : 1) + (inPercent ? 3 : changes ? 2 : 0), order },
  };
}

export function findSchool({ name, region: place }: { name: string; region?: string }): Lookup {
  const region = oneRegion(place), typed = name.trim(), code = region && regionCode(region);
  const exact = schoolsNamed(typed).filter(({ home }) => !code || home === code), here = SCHOOLS.filter(({ home }) => !code || home === code);
  const [group] = exact.length ? [] : search(here, typed);
  const found = exact.length ? exact : (group?.items ?? []) as typeof SCHOOLS;
  if (!found.length) throw new Error(`‘${typed}’ 학교를 ${region ?? PROVINCE}에서 찾지 못했습니다. 줄임말이면 정식 이름으로 한 번 더 찾아보세요.`);
  if (found.length === 1) return schoolYears(found[0].school);
  return {
    title: `이름에 ‘${typed}’${josa.pick(typed, "이/가")} 들어가는 학교`,
    rowTitle: "학교",
    columns: [{ name: "지역", years: [] }, { name: "학생", years: [LATEST] }],
    rows: found.map((item): Row => {
      const now = historyOf(HISTORY, item.school)!.students[YEARS.length - 1];
      return { name: item.name, about: [item.school], cells: [words(regionName(item.home)), now === null ? words("폐교") : people(now)] };
    }),
    notes: group?.more ? [`모두 ${formatInt(found.length + group.more)}곳 가운데 ${formatInt(found.length)}곳입니다.`] : [],
    source: survey(LATEST), scope: [],
    hint: "어느 학교인지 정해지지 않았습니다. 하나가 분명하면 그 이름을 그대로 넣어 다시 찾고, 아니면 어느 학교인지 되물으세요.",
  };
}

function schoolYears(id: string): Lookup {
  const { name, kind, region, open, lead, notes, among } = schoolSheet(schoolPath(id).split("/").pop()!)!;
  const past = historyOf(HISTORY, id)!, facts = QUESTIONS.schools[id];
  const ai = QUESTIONS.resources?.find((resource) => resource.issue === "ai-education" && resource.schoolId === id)?.detail;
  return {
    title: `${name}, ${SPAN}`,
    rowTitle: "항목",
    columns: yearColumns("변화"),
    // Every class of a 특수학교 is one.
    rows: MEASURE_NAMES.filter((measure) => measure !== "특수학급" || kind !== SCHOOL_LEVEL_NAMES.special).map((measure): Row => {
      const values = YEARS.map((_, at) => MEASURES[measure].read(past, at));
      return { name: measure, about: [id], cells: [...values.map((value) => cellOf(measure, value)), cellOf(measure, changeOf(values[0], values[values.length - 1]), true)] };
    }),
    notes: [
      `${region.name}에 ${open ? "있는" : "있던"} ${kind}입니다.`,
      ...(open ? [] : [lead[0]]),
      ...(among ? [`${among.scope} ${formatInt(among.sizes.length)}곳 가운데 학생 수 ${formatInt(among.rank)}위입니다. 가운데 값은 ${formatDecimal(among.median, among.median % 1 ? 1 : 0)}명입니다.`] : []),
      ...notes,
      ...(ai ? [`${LATEST}년 ${ai.replace(" · ", ", ")}입니다.`] : []),
      ...(facts?.librarianTeachers ? [`정규 사서교사가 ${facts.librarianTeachers}명 있습니다.`] : []),
      ...(facts?.counselorTeachers ? [`정규 전문상담교사가 ${facts.counselorTeachers}명 있습니다.`] : []),
    ],
    source: survey(...YEARS), scope: [id],
  };
}
