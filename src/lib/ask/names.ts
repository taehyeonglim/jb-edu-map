/** Finds the 시군, schools, kinds of schools and grades that a sentence names, in full or the way people shorten them. */
import { findItems } from "../find/items";
import { PROVINCE_CODE, REGIONS } from "../geo/regions";
import { ACTIVE_PROFILE } from "../profiles";
import { SCHOOL_LEVEL_NAMES } from "../schoolVisuals";
import { BUNDLE, HISTORY } from "./data";
import { hide, type Mention } from "./numbers";

export const squeezed = (text: string) => text.normalize("NFC").replace(/\s/g, "");
/** 전주초등학교 is also 전주초, 전주고등학교 also 전주고, 전주중학교 also 전주중. */
const shortName = (name: string) => name.replace(/(?<=[초고])등학교$|(?<=중)학교$/, "");

const homes = new Map([...BUNDLE.schools.schools, ...HISTORY.closed].map(({ id, regionCode }) => [id, regionCode]));
/** What the finder knows about schools: earlier names, short forms and closed schools as well. */
export const SCHOOLS = findItems(BUNDLE, HISTORY).flatMap((item) => {
  const school = item.command?.school;
  return school ? [{ ...item, school, home: homes.get(school)!, names: new Set([item.name, ...(item.also ?? [])].flatMap((name) => [squeezed(name), shortName(squeezed(name))])) }] : [];
});
export const homeOf = (school: string) => homes.get(school);
/** Those with exactly this name, in full or shortened: the one that has it now in full, or else all that have it in some way. */
export function schoolsNamed(name: string) {
  const wanted = squeezed(name), known = SCHOOLS.filter(({ names }) => names.has(wanted)), now = known.filter((school) => squeezed(school.name) === wanted);
  return now.length ? now : known;
}

const { shortName: PROVINCE, name: PROVINCE_NAME } = ACTIVE_PROFILE.province;
const NAMES = new Map<string, string[]>([PROVINCE, PROVINCE_NAME, "전라북도"].map((name) => [name, [PROVINCE_CODE]]));
for (const { code, name } of REGIONS) for (const one of [name, name.slice(0, -1)]) NAMES.set(one, [code]);
for (const { school, names } of SCHOOLS) for (const name of names) NAMES.set(name, [...(NAMES.get(name) ?? []), school]);
const LONGEST = Math.max(...[...NAMES.keys()].map(({ length }) => length));

/** What may stand right behind a name: nothing of the same word, or a particle. */
const ENDS = /(?:[^가-힣]|[은는이가을를의에와과도만로으부까보처나랑입였인라조마뿐밖내지권교]|$)/y;

export interface Named { from: number; to: number; text: string; keys: string[] }

export function namesIn(text: string): Named[] {
  const found: Named[] = [];
  for (let from = 0; from < text.length; from += 1) {
    if (from && /[가-힣]/.test(text[from - 1])) continue;
    for (let length = Math.min(LONGEST, text.length - from); length > 1; length -= 1) {
      const name = text.slice(from, from + length), keys = NAMES.get(name);
      ENDS.lastIndex = from + length;
      if (!keys || !ENDS.test(text)) continue;
      found.push({ from, to: from + length, text: name, keys });
      from += length - 1;
      break;
    }
  }
  return found;
}

const { elem, mid, high, special } = SCHOOL_LEVEL_NAMES;
/** 초등학생 and 고교 stand for a kind of school as well, and 초·중·고 for three of them. */
const KINDS: [RegExp, string[]][] = [
  [/(?<![가-힣])초\s?[·,]?\s?중\s?[·,]?\s?고(?:등학[교생])?/g, [elem, mid, high]], [/(?<![가-힣])초\s?[·,]?\s?중학[교생]/g, [elem, mid]],
  [/(?<![가-힣])초등학[교생]/g, [elem]], [/(?<![가-힣])중학[교생]/g, [mid]], [/(?<![가-힣])(?:고등학[교생]|고교)/g, [high]], [/(?<![가-힣])특수학교/g, [special]],
];

/** All of these, in the order of the text. A grade reads like a number, and "2학년" behind "초등학교 1학년" is 초2. */
export function everyName(text: string, numbers: Mention[]): Named[] {
  const named = namesIn(text), grades = numbers.filter(({ kind }) => kind === "grade");
  let left = [...named, ...grades].reduce(hide, text), kind = "";
  const kinds = KINDS.flatMap(([pattern, keys]) => {
    const found = [...left.matchAll(pattern)].map(({ index, 0: name }): Named => ({ from: index, to: index + name.length, text: name, keys }));
    left = found.reduce(hide, left);
    return found;
  });
  return [...named, ...kinds, ...grades].sort((a, b) => a.from - b.from).flatMap((one): Named[] => {
    if ("keys" in one) {
      if (kinds.includes(one)) kind = one.keys.length === 1 && one.keys[0] !== special ? one.keys[0][0] : "";
      return [one];
    }
    const { from, to, text: name, value, grade = kind && kind + value } = one;
    if (grade) kind = grade[0];
    return grade ? [{ from, to, text: name, keys: [grade] }] : [];
  });
}
