/** Every number of the tables, with whose it is, from which surveys, what it counts and which way it points. Pure. */
import { PROVINCE_CODE, REGIONS, isRegionCode, regionName } from "../geo/regions";
import { INDICATORS } from "../indicators/registry";
import { longDate } from "../sheet/wording";
import { HISTORY } from "./data";
import { GRADE_NAMES, LEVEL_NAMES, PROVINCE, YEARS } from "./lookups/words";
import { everyName, SCHOOLS } from "./names";
import { numbersIn, type Mention } from "./numbers";
import type { Lookup, Row } from "./table";
import type { Spot } from "./types";
import { counted, LOOSELY, type End, type Way } from "./wording";

type Category = "region" | "school" | "level" | "grade";
/** Places, schools, kinds of schools and grades: those a number belongs to, or those a sentence has next to it. */
export type Owners = Record<Category, string[]>;
export const CATEGORIES = ["region", "school", "level", "grade"] as const;
export const categoryOf = (key: string): Category =>
  (key === PROVINCE_CODE || isRegionCode(key) ? "region" : GRADE_NAMES.includes(key) ? "grade" : LEVEL_NAMES.includes(key) ? "level" : "school");
export const byCategory = (some: (category: Category) => string[]) => Object.fromEntries(CATEGORIES.map((category) => [category, some(category)])) as Owners;
export const owners = (keys: string[]) => byCategory((category) => keys.filter((key) => categoryOf(key) === category));
export const NOBODY = owners([]);
export const called = (key: string) => (key === PROVINCE_CODE ? PROVINCE : isRegionCode(key) ? regionName(key) : SCHOOLS.find(({ school }) => school === key)?.name ?? key);

/** Where a row stands among the others, from one end; ties share their places. Of what changed, among those that rose or those that fell. */
interface Place { end: End; way: Way | 0; first: number; last: number }

/** A number that may be repeated. */
export interface Fact extends Pick<Mention, "text" | "value" | "kind" | "sign" | "unit"> {
  of: Owners;
  years: number[];
  spot?: Spot;
  topic?: number;
  /** What a plus or minus is measured against. */
  against?: "past" | "province" | "other";
  over?: Row["over"];
  /** Of a rank: the end it is counted from, and whether it counts a rise, a fall or neither. */
  end?: End;
  way?: Way | 0;
  /** Of a number of 시군: those that rose, or that lie below. */
  who?: { name: string; way: Way };
  places?: Place[];
}

/** What is counted. The longer ones first: 교원 1인당 학생 are not teachers. */
const TOPICS = new RegExp([
  "신입생|입학생", "교[원사]\\s?(?:1|한)\\s?[인명]당(?:\\s?학생)?", "학급당(?:\\s?평균)?(?:\\s?학생)?", "학생\\s?(?:1|한)\\s?[인명]당",
  "특수학급\\s?학생", "특수학급", "교원|교사|선생님", "소규모학교|작은\\s?학교", "학급", "학생",
].map((words) => `(${words})`).join("|"), "g");
/** The last thing that a text speaks of, by its place in the list above. */
export const topicOf = (text: string) => [...text.matchAll(TOPICS)].at(-1)?.slice(1).findIndex(Boolean);

export const loose = (number: Mention): Fact => ({ ...number, of: NOBODY, years: [] });
/** True whatever was looked up: how many 시군 and surveys there are, and what the indicators count. */
export const ALWAYS: Fact[] = [
  ...numbersIn(`${REGIONS.length}개 시군`).map((number) => ({ ...loose(number), of: owners([PROVINCE_CODE]) })),
  ...[`${YEARS.length}개 조사`, ...HISTORY.referenceDates.map(longDate), ...INDICATORS.map(({ caveat = "" }) => caveat)]
    .flatMap((text) => numbersIn(text).filter(({ kind }) => kind !== "span").map(loose)),
];

/** The places of every row in one column. Of a table that only has the first rows, those that can be counted from there. */
function placesIn({ columns, rows, ranked }: Lookup, column: number): Map<number, Place[]> {
  const places = new Map<number, Place[]>();
  if (!ranked || (ranked !== "all" && ranked.by !== column)) return places;
  const line = rows.flatMap(({ about, cells }, row) => {
    const cell = cells[column];
    return about[0] === PROVINCE_CODE || cell?.value === undefined || /위$/.test(cell.text) ? [] : [{ row, value: cell.value }];
  });
  for (const { row, value } of line) {
    const way = columns[column].change ? Math.sign(value) as Way | 0 : 0;
    if (columns[column].change && !way) continue;
    const size = Math.abs(value), others = line.filter((one) => !way || Math.sign(one.value) === way).map((one) => (way ? Math.abs(one.value) : one.value));
    const mine = way ? size : value, ties = others.filter((other) => other === mine).length;
    const ends: End[] = ranked === "all" ? ["most", "least"] : [(ranked.order === "largest_first") === (way >= 0) ? "most" : "least"];
    places.set(row, ends.map((end) => {
      const ahead = others.filter((other) => (end === "most" ? other > mine : other < mine)).length;
      return { end, way, first: ahead + 1, last: ahead + ties };
    }));
  }
  return places;
}

export function factsOf(id: string, lookup: Lookup): Fact[] {
  const { title, columns, rows, notes, source, scope } = lookup, facts = [...numbersIn(title), ...numbersIn(source.date)].map(loose), ranks: Fact[] = [];
  const places = columns.map((_, column) => placesIn(lookup, column));
  rows.forEach(({ name, about, over, years: own, cells }, row) => cells.forEach((cell, column) => {
    if (!cell) return;
    const { name: heading, ofProvince, change, years: surveys } = columns[column], topic = topicOf(name) ?? topicOf(heading) ?? topicOf(title);
    const years = own ?? surveys, of = owners([...about, ...(ofProvince ? [PROVINCE_CODE] : [])]), here = places[column].get(row);
    for (const number of numbersIn(cell.text)) {
      // An address is repeated whole or not at all.
      if (cell.value === undefined && number.kind !== "year") continue;
      const against = !number.sign ? undefined : change ? "past" : ofProvince ? "province" : over && "other";
      facts.push({ ...number, of, years, topic, spot: { table: id, row, column }, ...(against && { against, over }), ...(here && { places: here }), ...(number.kind === "rank" && { end: "most", way: 0 }) });
    }
    for (const { end, way, first, last } of here ?? []) {
      for (let value = first; value <= last; value += 1) ranks.push({ text: `${value}위`, value, kind: "rank", sign: 0, of: owners(about), years, topic, end, way });
    }
  }));
  notes.forEach((text, note) => {
    const numbers = numbersIn(text), names = everyName(text, numbers), whole = owners(scope);
    numbers.forEach((number, index) => {
      const behind = names.filter(({ to }) => to <= number.from), before = numbers[index - 1], told = text.slice(0, number.from);
      const said = (category: Category) => behind.map(({ keys }) => keys.filter((key) => categoryOf(key) === category)).findLast(({ length }) => length);
      facts.push({
        ...number, of: byCategory((category) => said(category) ?? whole[category]), topic: topicOf(told), spot: { table: id, note },
        years: before?.kind === "year" && !LOOSELY.test(text.slice(before.to, number.from)) ? [before.value] : [],
        ...(number.kind === "rank" && { end: "most", way: 0 }), who: counted(told, "").who,
      });
    });
  });
  return [...facts, ...ranks];
}
