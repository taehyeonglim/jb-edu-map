/** Searches in what the education questions know: support centres, teachers for books and for counselling, closed schools. */
import { PROVINCE_CODE, REGIONS, regionName } from "../../geo/regions";
import { buildIssueModel, formatIssueValue, issueValue, isResourceMetric, RESOURCE_METRIC_ISSUES } from "../../issues/model";
import { longDate } from "../../sheet/wording";
import { BUNDLE, HISTORY, QUESTIONS } from "../data";
import type { Cell, Lookup, Row } from "../table";
import { on, people, survey, words } from "./cells";
import { FIRST, LATEST, PROVINCE, questionOf, regionCode } from "./words";

/** The questions whose schools the map can name. */
const SCHOOLS_NAMED = ["special-schools", "librarian-schools", "counselor-schools", "ai-focus-schools"];

export function educationQuestion({ about, region = PROVINCE }: { about: string; region?: string }): Lookup {
  const { metric, issue } = questionOf(about), code = regionCode(region);
  const { regions, schools, note, provinceText, sources: [from] } = buildIssueModel(BUNDLE, QUESTIONS, issue, metric);
  const source = { name: from.name, url: from.url, date: from.referenceDate ? on(from.referenceDate) : `${longDate(from.checkedAt!)} 확인` };
  const centres = isResourceMetric(metric) && metric !== "career-regions";

  if (code !== PROVINCE_CODE && (centres || SCHOOLS_NAMED.includes(metric))) {
    if (regions.find((one) => one.code === code)!.value === null) throw new Error(`${region}의 ${about} 자료가 없습니다. 0이 아니라 원자료에 없는 것입니다.`);
    const named = SCHOOLS_NAMED.includes(metric)
      ? schools.filter((school) => school.regionCode === code).map(({ id, name, students }) => ({ name, about: [id], address: null, phone: null, students }))
      : QUESTIONS.resources!.filter((one) => one.issue === RESOURCE_METRIC_ISSUES[metric] && (one.metric ?? metric) === metric && one.regionCode === code)
        .map(({ name, address, phone }) => ({ name, about: [code], address, phone, students: null }));
    const columns = ([
      { name: "주소", years: [], cell: ({ address }) => address && words(address) },
      { name: "전화", years: [], cell: ({ phone }) => phone && words(phone) },
      { name: "학생", years: [LATEST], cell: ({ students }) => students !== null && people(students) },
    ] satisfies { name: string; years: number[]; cell: (one: (typeof named)[number]) => Cell | null | false | "" }[]).filter(({ cell }) => named.some(cell));
    return {
      title: `${region} ${about.replace(/ 수$/, "")}`, rowTitle: "이름", source, scope: [code],
      columns: columns.map(({ name, years }) => ({ name, years })),
      rows: named.map((one): Row => ({ name: one.name, about: one.about, cells: columns.map(({ cell }) => cell(one) || null) })),
      notes: [`모두 ${named.length}곳입니다.`, note],
    };
  }

  const line = (at: string, name: string, value: ReturnType<typeof issueValue>, text = formatIssueValue(metric, value)): Row =>
    ({ name, about: [at], cells: [{ text, ...(typeof value === "number" && /\d/.test(text) && { value, ...(!text.endsWith("%") && { counts: true }) }) }] });
  const whole = metric === "designation" || metric === "career-regions" ? null : issueValue(BUNDLE, QUESTIONS, metric, PROVINCE_CODE);
  return {
    title: about.startsWith("지역별") ? about : `시군별 ${about}`, rowTitle: "시군", source, scope: [PROVINCE_CODE], ...(whole !== null && { ranked: "all" }),
    columns: [{ name: about, years: [] }],
    rows: [...(whole === null ? [] : [line(PROVINCE_CODE, PROVINCE, whole)]), ...regions.map(({ code: at, value }) => line(at, regionName(at), value))],
    // Where the map says more about the province than the number in its row.
    notes: [...(provinceText.startsWith(`${PROVINCE} 전체`) ? [] : [provinceText]), note],
  };
}

const tally = (names: string[]) => [...names.reduce((counts, name) => counts.set(name, (counts.get(name) ?? 0) + 1), new Map<string, number>())];
const mostFirst = (names: string[], unit: string) => tally(names).sort((a, b) => b[1] - a[1]).map(([name, count]) => `${name} ${count}${unit}`).join(", ");
const REGION_ORDER = REGIONS.map(({ code }) => code);

export function closedSchools({ kind, region = PROVINCE }: { kind: "gone_since_first_survey" | "property_list"; region?: string }): Lookup {
  const code = regionCode(region), everywhere = code === PROVINCE_CODE, here = (one: { regionCode: string }) => everywhere || one.regionCode === code;
  const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name, "ko");
  if (kind === "gone_since_first_survey") {
    const gone = HISTORY.closed.filter(here).sort((a, b) => a.closedIn - b.closedIn || byName(a, b)), branches = gone.filter(({ branch }) => branch).length;
    const places = [...gone].sort((a, b) => REGION_ORDER.indexOf(a.regionCode) - REGION_ORDER.indexOf(b.regionCode)).map((school) => regionName(school.regionCode));
    return {
      title: `${everywhere ? "" : `${region}에서 `}${FIRST}년 조사 뒤 폐교한 학교`, rowTitle: "학교", source: survey(LATEST), scope: [code],
      columns: [{ name: "지역", years: [] }, { name: "폐교로 나온 조사", years: [] }, { name: "마지막 학생", years: [] }],
      rows: gone.map(({ id, name, regionCode: home, closedIn, students }): Row =>
        ({ name, about: [id], cells: [words(regionName(home)), words(`${closedIn}년`), people(students.findLast((value) => value !== null) ?? 0)] })),
      notes: [
        `모두 ${gone.length}곳${branches ? `이고, 이 가운데 분교장이 ${branches}곳` : ""}입니다.`,
        ...(everywhere ? [`${mostFirst(places, "곳")}입니다.`] : []),
        ...(gone.length ? [`${tally(gone.map(({ closedIn }) => `${closedIn}년 조사`)).map(([year, count]) => `${year}에서 ${count}곳`).join(", ")}이 폐교로 나왔습니다.`] : []),
      ],
    };
  }
  const { rows, source: { name: from, url }, referenceDate } = BUNDLE.closedSchools;
  const property = rows.filter(here).sort((a, b) => b.year - a.year || byName(a, b));
  return {
    title: `${region} 폐교재산`, rowTitle: "이름", source: { name: from, url, date: on(referenceDate) }, scope: [code],
    columns: [{ name: "지역", years: [] }, { name: "폐교 연도", years: [] }, { name: "활용", years: [] }],
    rows: property.map(({ name, regionCode: home, year, usage }): Row => ({ name, about: [home], cells: [words(regionName(home)), words(`${year}년`), words(usage)] })),
    notes: [
      `모두 ${property.length}건이고, ${mostFirst(property.map(({ usage }) => usage), "건")}입니다.`,
      "교육청이 지금 가진 폐교재산 목록입니다. 팔린 곳은 빠져 있어 폐교의 전체 이력이 아닙니다.",
    ],
  };
}
