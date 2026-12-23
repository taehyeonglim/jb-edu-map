/** Finds the 시군 and schools that a sentence names, in full or the way people shorten them. */
import { findItems } from "../find/items";
import { PROVINCE_CODE, REGIONS } from "../geo/regions";
import { ACTIVE_PROFILE } from "../profiles";
import { BUNDLE, HISTORY } from "./data";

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
