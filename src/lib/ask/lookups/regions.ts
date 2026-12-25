/** Searches about whole 시군: side by side, over the years, by grade. */
import { josa } from "es-hangul";

import { PROVINCE_CODE, REGIONS, regionName } from "../../geo/regions";
import { gradeRows } from "../../history/grades";
import { schoolsForYear } from "../../history/year";
import type { IndicatorDef } from "../../indicators/types";
import type { School } from "../../schools/types";
import { SCHOOL_LEVEL_NAMES } from "../../schoolVisuals";
import { rank, shareOfProvince, valueMap, vsProvince } from "../../stats";
import { BUNDLE, GRADES, HISTORY } from "../data";
import type { Cell, Column, Lookup, Order, Row } from "../table";
import { amount, changeOf, difference, fileSource, on, people, percent, rate, rateOf, survey } from "./cells";
import { FIRST, GRADE_NAMES, indicatorOf, LATEST, levelOf, PROVINCE, REGION_CODES, regionCode, SPAN, YEARS } from "./words";

export const isYearly = ({ id }: IndicatorDef) => id in BUNDLE.series;
const onlyOnce = ({ id }: IndicatorDef) => `${on(BUNDLE.indicators[id].referenceDate)} 값만 있습니다.`;

const total = (schools: readonly School[], field: "students" | "classes" | "teachers") => schools.reduce((sum, school) => sum + (school[field] ?? 0), 0);
const main = (schools: readonly School[]) => schools.filter(({ branch }) => !branch);
const small = (schools: readonly School[]) => main(schools).filter((school) => school.small).length;
const over = (part: number, whole: number) => (whole ? part / whole : null);
/** The indicators that can be worked out for some of the schools, by the rules of the published totals. */
const OF_SCHOOLS: Record<string, (schools: School[]) => number | null> = {
  students_total: (schools) => total(schools, "students"),
  schools_total: (schools) => main(schools).length,
  classes_total: (schools) => total(schools, "classes"),
  teachers_total: (schools) => total(schools, "teachers"),
  students_per_class: (schools) => over(total(schools, "students"), total(schools, "classes")),
  students_per_teacher: (schools) => over(total(schools, "students"), total(schools, "teachers")),
  small_schools: small,
  small_school_share: (schools) => over(small(schools) * 100, main(schools).length),
};

type Values = Map<string, number | null>;
/** An indicator for every 시군 and the province; `only` for one kind of school or one grade. */
function valuesOf(def: IndicatorDef, year: number, only?: string): Values {
  if (!only) return isYearly(def) ? new Map(BUNDLE.series[def.id].rows.filter((row) => row.year === year).map((row) => [row.regionCode, row.value])) : valueMap(BUNDLE.indicators[def.id]);
  if (GRADE_NAMES.includes(only)) {
    if (def.id !== "students_total") throw new Error("학년으로 나눌 수 있는 것은 학생수뿐입니다.");
    return new Map(REGION_CODES.map((code) => [code, gradeRows(GRADES, code, year)!.rows.find(({ name }) => name === only)!.now]));
  }
  const level = levelOf(only), work = OF_SCHOOLS[def.id];
  if (!work) throw new Error(`${josa(def.label, "은/는")} 학교급으로 나눌 수 없습니다.`);
  const schools = schoolsForYear(BUNDLE.schools.schools, HISTORY, year).filter((school) => school.level === level);
  return new Map(REGION_CODES.map((code) => [code, work(schools.filter((school) => code === PROVINCE_CODE || school.regionCode === code))]));
}

export const inOrder = (order: Order) => (a: number, b: number) => (order === "largest_first" ? b - a : a - b);
const nameOf = (code: string) => (code === PROVINCE_CODE ? PROVINCE : regionName(code));

export function compareRegions({ indicator, year = LATEST, since, only, sort_by = "value", order = "largest_first" }: {
  indicator: string; year?: number; since?: number; only?: string; sort_by?: "value" | "change" | "change_rate"; order?: Order;
}): Lookup {
  const def = indicatorOf(indicator), counts = def.kind === "count", yearly = isYearly(def), at = yearly ? year : LATEST;
  const now = valuesOf(def, at, only), then = yearly && since !== undefined && since !== year ? valuesOf(def, since, only) : null;
  const change = (code: string) => changeOf(then?.get(code), now.get(code)), changeRate = (code: string) => rateOf(then?.get(code), now.get(code));
  const measure = !then || sort_by === "value" ? (code: string) => now.get(code) ?? null : sort_by === "change" || !counts ? change : changeRate;
  const codes = REGIONS.map(({ code }) => code).sort((a, b) => {
    const [one, other] = [measure(a), measure(b)];
    return one === null ? 1 : other === null ? -1 : inOrder(order)(one, other);
  });

  const ranks = rank(now), label = only ? `${only} ${indicator}` : indicator, years = then ? [since!, at] : [at];
  const kind = only ? [only] : [];
  const place = (code: string): Cell | null => { const value = ranks.get(code); return value ? { text: `${value}위`, value } : null; };
  const share = (code: string) => { const value = code === PROVINCE_CODE ? null : shareOfProvince(now, code); return value === null ? null : percent(value); };
  const gap = (code: string) => (code === PROVINCE_CODE ? null : difference(def, vsProvince(now, code)));
  const moved = codes.map((code) => (then ? change(code) : vsProvince(now, code)) ?? 0);
  const [more, fewer] = [moved.filter((value) => value > 0).length, moved.filter((value) => value < 0).length];
  return {
    title: `시군별 ${label}, ${years.map((one) => `${one}년`).join("과 ")}`,
    rowTitle: "시군",
    columns: then
      ? [...years.map((one) => ({ name: `${one}년`, years: [one] })), ...["변화", ...(counts ? ["변화율"] : [])].map((name) => ({ name, years, change: true as const }))]
      : [{ name: indicator, years }, { name: "순위", years }, { name: counts ? `${PROVINCE} 비중` : `${PROVINCE}과 차이`, years, ofProvince: true }],
    rows: [PROVINCE_CODE, ...codes].map((code): Row => ({
      name: nameOf(code), about: [code, ...kind],
      cells: then
        ? [amount(def, then.get(code)), amount(def, now.get(code)), difference(def, change(code)), ...(counts ? [rate(changeRate(code))] : [])]
        : [amount(def, now.get(code)), place(code), counts ? share(code) : gap(code)],
    })),
    notes: [
      ...(!yearly && (year !== LATEST || since !== undefined) ? [`해마다 조사한 자료가 없어 ${onlyOnce(def)}`] : []),
      ...(then ? [`늘어난 시군은 ${more}곳, 줄어든 시군은 ${fewer}곳입니다.`] : counts ? [] : [`${PROVINCE}보다 높은 시군은 ${more}곳, 낮은 시군은 ${fewer}곳입니다.`]),
      ...(def.caveat ? [def.caveat] : []),
    ],
    source: yearly ? survey(...years) : fileSource(def), scope: [PROVINCE_CODE, ...kind], ranked: "all",
  };
}

/** Every survey, and then what changed between the first and the last. */
export const yearColumns = (...after: string[]): Column[] => [...YEARS.map((year) => ({ name: `${year}년`, years: [year] })), ...after.map((name) => ({ name: `${FIRST}→${LATEST} ${name}`, years: [FIRST, LATEST], change: true as const }))];
/** "전주시, 군산시와 익산시" */
const listed = (names: string[]) => (names.length < 2 ? names.join() : `${josa([...names.slice(0, -1)].join(", "), "와/과")} ${names[names.length - 1]}`);

export function regionYears({ regions, indicators }: { regions: string[]; indicators: string[] }): Lookup {
  const defs = indicators.map((label) => ({ label, def: indicatorOf(label) })), [{ def: first }] = defs;
  const rows = regions.flatMap((region) => defs.map(({ label, def }): Row => {
    const code = regionCode(region), values = YEARS.map((year) => (isYearly(def) || year === LATEST ? valuesOf(def, year).get(code) : null));
    const [then, now] = [values[0], values[values.length - 1]];
    return {
      name: regions.length === 1 ? label : indicators.length === 1 ? region : `${region} ${label}`, about: [code],
      cells: [...values.map((value) => amount(def, value)), difference(def, changeOf(then, now)), def.kind === "count" ? rate(rateOf(then, now)) : null],
    };
  }));
  return {
    title: `${listed(regions)} ${listed(indicators)}, ${SPAN}`,
    rowTitle: regions.length === 1 ? "지표" : indicators.length === 1 ? "시군" : "시군과 지표",
    columns: yearColumns("변화", "변화율"), rows,
    notes: [
      ...defs.filter(({ def }) => !isYearly(def)).map(({ label, def }) => `${josa(label, "은/는")} ${onlyOnce(def)}`),
      ...new Set(defs.flatMap(({ def }) => (def.caveat ? [def.caveat] : []))),
    ],
    source: isYearly(first) ? survey(...YEARS) : fileSource(first), scope: regions.map(regionCode),
  };
}

export function studentsByGrade({ region = PROVINCE }: { region?: string }): Lookup {
  const code = regionCode(region), surveys = YEARS.map((year) => gradeRows(GRADES, code, year)!.rows);
  const sum = (grades: string[]) => surveys.map((rows) => rows.reduce((all, { name, now }) => (grades.includes(name) ? all + now : all), 0));
  const special = GRADES.specialSchools[code] ?? YEARS.map(() => 0);
  const line = (name: string, values: number[], ...of: string[]): Row => {
    const [then, now] = [values[0], values[values.length - 1]];
    return { name, about: [code, ...of], cells: [...values.map(people), difference(indicatorOf("학생수"), now - then), rate(rateOf(then, now))] };
  };
  return {
    title: `${region} 학년별 학생, ${SPAN}`,
    rowTitle: "학년",
    columns: yearColumns("변화", "변화율"),
    rows: [
      ...(["elem", "mid", "high"] as const).flatMap((level) => {
        const name = SCHOOL_LEVEL_NAMES[level], grades = GRADE_NAMES.filter((grade) => grade[0] === name[0]);
        return [...grades.map((grade) => line(grade, sum([grade]), grade)), line(name, sum(grades), name)];
      }),
      line(SCHOOL_LEVEL_NAMES.special, special, SCHOOL_LEVEL_NAMES.special),
      line("모두", sum(GRADE_NAMES).map((value, index) => value + special[index])),
    ],
    notes: ["특수학교 학생은 학년 자료가 없어 따로 적었습니다."],
    source: survey(...YEARS), scope: [code],
  };
}
