/** The words Claude chooses from. They are those of the map, so that a table reads like the rest of the app. */
import { PROVINCE_CODE, REGIONS } from "../../geo/regions";
import { gradeRows } from "../../history/grades";
import { INDICATORS } from "../../indicators/registry";
import { METRIC_LABELS, PUBLISHED_ISSUES } from "../../issues/registry";
import { ACTIVE_PROFILE } from "../../profiles";
import { SCHOOL_LEVEL_NAMES, SCHOOL_LEVEL_ORDER } from "../../schoolVisuals";
import { displayLabel } from "../../stats";
import { BUNDLE, GRADES, HISTORY } from "../data";

export const PROVINCE = ACTIVE_PROFILE.province.shortName;
export const YEARS = HISTORY.years, FIRST = YEARS[0], LATEST = BUNDLE.manifest.latestYear;
export const SPAN = `${FIRST}~${LATEST}년`;

const REGION = new Map([[PROVINCE, PROVINCE_CODE], ...REGIONS.map(({ code, name }): [string, string] => [name, code])]);
const ON_MAP = new Map(INDICATORS.map((def) => [displayLabel(def, BUNDLE.series), def]));
/** Without the change of the pupils, which is a column of every comparison of two surveys. */
const INDICATOR = new Map([...ON_MAP].filter(([, { id }]) => id !== "students_change_5y"));
const LEVEL = new Map(SCHOOL_LEVEL_ORDER.map((level) => [SCHOOL_LEVEL_NAMES[level], level]));
/** What the education questions know and no indicator does. */
const QUESTION = new Map([
  "designation", "special-classes", "special-students", "special-schools", "unused-share", "basic-centers", "libraries",
  "librarian-schools", "care-pilots", "care-centers", "wee-centers", "counselor-schools", "career-regions", "ai-focus-schools",
].map((metric) => [METRIC_LABELS[metric], { metric, issue: PUBLISHED_ISSUES.find(({ metrics }) => metrics.includes(metric))! }]));

export const REGION_NAMES = [...REGION.keys()], REGION_CODES = [...REGION.values()];
export const INDICATOR_NAMES = [...INDICATOR.keys()], MAP_INDICATOR_NAMES = [...ON_MAP.keys()], QUESTION_NAMES = [...QUESTION.keys()];
export const LEVEL_NAMES = [...LEVEL.keys()];
/** 초1 to 고3 */
export const GRADE_NAMES = gradeRows(GRADES, null, LATEST)!.rows.map(({ name }) => name).reverse();

const pick = <Value>(words: ReadonlyMap<string, Value>) => (word: string): Value => {
  const value = words.get(word);
  if (value === undefined) throw new Error(`‘${word}’은(는) 없습니다. 쓸 수 있는 말: ${[...words.keys()].join(", ")}`);
  return value;
};
export const regionCode = pick(REGION), indicatorOf = pick(INDICATOR), mapIndicator = pick(ON_MAP), levelOf = pick(LEVEL), questionOf = pick(QUESTION);
