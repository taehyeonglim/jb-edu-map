/**
 * Holds an answer against the tables it was written from. It is only shown
 * when every number in it stands in a table, and in the company it has there:
 * its unit, its place, its year, and whether it rose or fell. A sentence that
 * can be read either way passes; what contradicts the tables does not. Pure.
 */
import { josa } from "es-hangul";

import { PROVINCE_CODE, isRegionCode, regionName } from "../geo/regions";
import { INDICATORS } from "../indicators/registry";
import { longDate } from "../sheet/wording";
import { HISTORY } from "./data";
import { FIRST, GRADE_NAMES, LATEST, PROVINCE, YEARS } from "./lookups/words";
import { homeOf, namesIn, SCHOOLS } from "./names";
import { blank, numbersIn, type Kind, type Mention } from "./numbers";
import type { Lookup } from "./table";
import { LONGEST_ANSWER, type AnswerPart, type Spot } from "./types";

type Category = "region" | "school" | "grade";
/** Places, schools and grades: those a number belongs to, or those a sentence has next to it. */
type Owners = Record<Category, string[]>;
const CATEGORIES = ["region", "school", "grade"] as const;
const categoryOf = (key: string): Category => (key === PROVINCE_CODE || isRegionCode(key) ? "region" : GRADE_NAMES.includes(key) ? "grade" : "school");
const owners = (keys: string[]): Owners => ({ region: [], school: [], grade: [], ...Object.fromEntries(CATEGORIES.map((category) => [category, keys.filter((key) => categoryOf(key) === category)])) });
const shared = (some: string[], others: string[]) => some.some((key) => others.includes(key));
const called = (key: string) => (key === PROVINCE_CODE ? PROVINCE : isRegionCode(key) ? regionName(key) : SCHOOLS.find(({ school }) => school === key)?.name ?? key);

/** A number that may be repeated. */
interface Fact extends Pick<Mention, "value" | "kind" | "sign" | "unit"> {
  of: Owners;
  years: number[];
  spot?: Spot;
  /** What a plus or minus is measured against. */
  against?: "past" | "province";
  topic?: number;
}
interface Name { from: number; to: number; text: string; keys: string[] }

/** Names, and grades, which read like numbers: 초1. */
const everyName = (text: string, numbers: Mention[]): Name[] =>
  [...namesIn(text), ...numbers.flatMap(({ from, to, text: name, grade }) => (grade ? [{ from, to, text: name, keys: [grade] }] : []))].sort((a, b) => a.from - b.from);

/** What is counted. The longer ones first: 교원 1인당 학생 are not teachers. */
const TOPICS = new RegExp([
  "신입생|입학생", "교[원사]\\s?(?:1|한)\\s?[인명]당(?:\\s?학생)?", "학급당(?:\\s?평균)?(?:\\s?학생)?", "학생\\s?(?:1|한)\\s?[인명]당",
  "특수학급\\s?학생", "특수학급", "교원|교사|선생님", "소규모학교|작은\\s?학교", "학급", "학생",
].map((words) => `(${words})`).join("|"), "g");
/** The last thing that a text speaks of, by its place in the list above. */
const topicOf = (text: string) => [...text.matchAll(TOPICS)].at(-1)?.slice(1).findIndex(Boolean);

const NOWHERE = owners([]);
const loose = (number: Mention): Fact => ({ ...number, of: NOWHERE, years: [] });
/** True whatever was looked up: how many 시군 and surveys there are, and what the indicators count. */
const ALWAYS: Fact[] = [
  `14개 시군, ${YEARS.length}개 조사`, ...HISTORY.referenceDates.map(longDate), ...INDICATORS.map(({ caveat = "" }) => caveat),
].flatMap((text) => numbersIn(text).filter(({ kind }) => kind !== "span").map(loose));

function factsOf(id: string, { title, columns, rows, notes, source, scope, ranked }: Lookup): Fact[] {
  const facts = [...numbersIn(title), ...numbersIn(source.date)].map(loose);
  rows.forEach(({ name, about, years, cells }, row) => cells.forEach((cell, column) => {
    if (!cell) return;
    const { name: heading, ofProvince, change, years: surveys } = columns[column], topic = topicOf(name) ?? topicOf(heading) ?? topicOf(title);
    for (const number of numbersIn(cell.text)) {
      // An address is repeated whole or not at all.
      if (cell.value === undefined && number.kind !== "year") continue;
      facts.push({
        ...number, of: owners([...about, ...(ofProvince ? [PROVINCE_CODE] : [])]), years: years ?? surveys, topic, spot: { table: id, row, column },
        ...(number.sign && (change || ofProvince) && { against: change ? "past" as const : "province" as const }),
      });
    }
  }));
  notes.forEach((text, note) => {
    const numbers = numbersIn(text), names = everyName(text, numbers), whole = owners(scope);
    numbers.forEach((number, index) => {
      const said = owners(names.filter(({ to }) => to <= number.from).slice(-1).flatMap(({ keys }) => keys)), before = numbers[index - 1];
      const of = Object.fromEntries(CATEGORIES.map((category) => [category, said[category].length ? said[category] : whole[category]])) as Owners;
      facts.push({ ...number, of, years: before?.kind === "year" && !LOOSELY.test(text.slice(before.to, number.from)) ? [before.value] : [], topic: topicOf(text.slice(0, number.from)), spot: { table: id, note } });
    });
  });
  if (ranked) {
    const places = rows.filter(({ about }) => about[0] !== PROVINCE_CODE);
    places.forEach(({ about }, index) => {
      for (const value of [index + 1, ...(ranked === "all" ? [places.length - index] : [])]) facts.push({ value, kind: "rank", sign: 0, of: owners(about), years: [] });
    });
  }
  return facts;
}

/** Numbers that count or measure something, as opposed to days, years and grades. */
const DATA: ReadonlySet<Kind> = new Set(["people", "classes", "rooms", "places", "things", "area", "percent", "points", "times", "rank", "bare", "other"]);
/** What "개" can stand for. */
const THINGS: ReadonlySet<Kind> = new Set(["places", "classes", "rooms"]);
const matches = (written: Mention, fact: Fact) =>
  !written.about && written.value === fact.value && written.unit === fact.unit && (!written.sign || written.sign === fact.sign)
  && (written.kind === fact.kind || written.kind === "bare" || (written.kind === "things" && THINGS.has(fact.kind)));

/** Behind a year: the number is not simply that year's. */
const LOOSELY = /^(?:에서|부터|까지|[과와~→])|보다|대비|이후|이래|\s뒤|사이|동안|각각|비교|비해|견주/;
/** Ends what is said about a number. */
const BREAK = /[,;:]|(?:고|며|지만|는데|은데|인데|으나)\s/;
/** "2022년보다 12명", "12명 줄": the number is a difference, not a count. */
const DIFFERS = [/보다\s?$/, /^\s?[이가]?\s?(?:더\s|늘|줄|증가|감소|많|적|높|낮)/];
/** Says that somebody else than the last one named is meant. */
const PICKS = /가장|번째|\d위|다음|다른|나머지|가운데|중\s|에서|에는|시군|시·군|[곳교][은이]|큰|작은|많은|적은|높은|낮은/;
const WHOLE = /전체|전부|모두|통틀|도내|평균|합치|합계|합하|시군|시·군|\s등\s|비롯|포함/;

const UP = /(?<![오하])늘|증가|불어|상승|올랐|오른|많아|높아|커[졌진]|많[습았은고]|높[습았은고]|큽|컸|큰|크[고며]|넓[습은고]/, DOWN = /줄|감소|하락|떨어|내렸|적어(?!도)|낮아|작아|적[습었은고]|낮[습았은고]|작[습았은고]|좁[습은고]/;
const CHANGES = /(?<![오하])늘|증가|불어|상승|올랐|오른|줄|감소|하락|떨어|내렸/;
/** "늘어난 시군은 없고" */
const NONE = /(?:늘어난|증가한|줄어든|감소한)[^.,]*?[없않]/g;

/** Not "대부분의", and not "학생 수만 보면", which looks at the number alone. */
const ROUGH = /절반|반토막|과반|(?:\d+|[일이삼사오육칠팔구십]+)\s*분의\s*(?:\d+|[일이삼사오육칠팔구십]+)|수[십백천]|수만(?=\s*여?\s*[명곳개])/;
const RELATIVE = /올해|금년|작년|지난해|재작년|내년/;
const DENIES = /아니|아닙|없|않|못/;

const tidy = (answer: string) => answer.replace(/\s*[[(]t\d+[\])]/g, "").replace(/[*_`#]+/g, "").replace(/^\s*[-•]\s+/gm, "").replace(/\s+/g, " ").trim();
/** The province is what others are compared with: naming it does not take the word from them. */
const passOn = (named: string[], before: string[]) => (named.every((key) => key === PROVINCE_CODE) ? [...new Set([...named, ...before])] : named);
const quoted = (text: string) => `‘${text}’${josa.pick(text, "은/는")}`;

/** Whose number it is, where the sentence has it next to somebody else. */
function stranger({ of }: Fact, near: Owners, said: string): string[] | null {
  if (of.school.length) {
    if (near.school.length) return shared(of.school, near.school) ? null : of.school;
    const homes = of.school.flatMap((school) => homeOf(school) ?? []);
    return !near.region.length || shared([PROVINCE_CODE, ...homes, ...of.region], near.region) ? null : of.school;
  }
  if (of.grade.length && near.grade.length && !shared(of.grade, near.grade)) return of.grade;
  if (!of.region.length || shared(of.region, near.region) || !(near.region.length || near.school.length)) return null;
  const whole = of.region.every((key) => key === PROVINCE_CODE), nobody = near.region.every((key) => key === PROVINCE_CODE);
  return (whole && WHOLE.test(said)) || (nobody && PICKS.test(said)) ? null : of.region;
}

/** Whether the words around a number that rose or fell only say the opposite. */
function reversed({ against, sign, years }: Fact, sentence: string, before: string, after: string): boolean {
  if (!against) return false;
  const [right, wrong] = sign > 0 ? [UP, DOWN] : [DOWN, UP];
  if (against === "province") return /(?:전북|평균)[^,.]{0,20}보다/.test(sentence) && wrong.test(after) && !right.test(after);
  // "지금보다 11명 적었습니다" looks back from the later year.
  if (/지금보다|현재보다/.test(sentence) || sentence.includes(`${years[years.length - 1]}년보다`)) return false;
  const verb = CHANGES.exec(after)?.[0];
  return verb ? wrong.test(verb) : wrong.test(before + after) && !right.test(before + after);
}

const direction = ({ against, sign, kind }: Fact) => (against === "province"
  ? `더 ${sign > 0 ? "많거나 높은" : "적거나 낮은"} 쪽의 차이입니다.`
  : `${sign > 0 ? "늘어난" : "줄어든"} ${kind === "percent" ? "비율" : "수"}입니다.`);

/** Of several places that a number could be from: one that can be shown, of the year in question, in a row rather than below the table. */
const weight = ({ spot, years }: Fact, year: number) => (spot ? 4 : 0) + (years.includes(year) ? 2 : 0) + (spot && "row" in spot ? 1 : 0);
/** Those that fit, or all where none does. */
const preferring = (facts: Fact[], fits: (fact: Fact) => boolean) => (facts.some(fits) ? facts.filter(fits) : facts);

interface Link { from: number; to: number; spot: Spot }
const hide = (text: string, { from, to }: { from: number; to: number }) => text.slice(0, from) + "\u0000".repeat(to - from) + text.slice(to);

/** Addresses and telephone numbers, letter by letter. */
function quotes(text: string, tables: ReadonlyMap<string, Lookup>): Link[] {
  const links: Link[] = [];
  let left = text;
  for (const [id, { rows }] of tables) rows.forEach(({ cells }, row) => cells.forEach((cell, column) => {
    if (!cell || cell.value !== undefined || !/\d.*\d/.test(cell.text) || /^\d+년$/.test(cell.text)) return;
    for (let from = left.indexOf(cell.text); from >= 0; from = left.indexOf(cell.text)) {
      links.push({ from, to: from + cell.text.length, spot: { table: id, row, column } });
      left = hide(left, links[links.length - 1]);
    }
  }));
  return links;
}

/** Everybody the tables or the question speak of. */
function knownNames(tables: ReadonlyMap<string, Lookup>, question: string): ReadonlySet<string> {
  const lines = [question], keys = [PROVINCE_CODE, ...GRADE_NAMES];
  for (const { title, notes, rows, scope } of tables.values()) {
    lines.push(title, ...notes);
    keys.push(...scope, ...rows.flatMap(({ about }) => about));
  }
  return new Set([...keys, ...keys.flatMap((key) => homeOf(key) ?? []), ...lines.flatMap((line) => namesIn(line).flatMap((name) => name.keys))]);
}

export function ground(answer: string, tables: ReadonlyMap<string, Lookup>, question: string): { parts: AnswerPart[] } | { problems: string[] } {
  const text = tidy(answer);
  if (!text) return { problems: ["답이 비어 있습니다."] };
  if (text.length > LONGEST_ANSWER) return { problems: ["답이 너무 깁니다. 세 문장 안으로 줄이세요."] };

  const problems: string[] = [], links = quotes(text, tables), read = links.reduce(hide, text);
  const facts = [...ALWAYS, ...[...tables].flatMap(([id, lookup]) => factsOf(id, lookup))], asked = numbersIn(question).map(loose);
  const numbers = numbersIn(read), names = everyName(read, numbers), known = knownNames(tables, question);
  const among = (some: Fact[], number: Mention) => some.some((fact) => matches(number, fact));

  for (const { text: name, keys } of names) if (!keys.some((key) => known.has(key))) problems.push(`${josa(name, "은/는")} 조회한 자료에 없습니다.`);
  const rough = ROUGH.exec(text)?.[0], relative = RELATIVE.exec(text)?.[0];
  if (rough && !question.includes(rough)) problems.push(`‘${rough}’처럼 어림한 말 대신 조회한 숫자를 쓰세요.`);
  if (relative && !question.includes(relative)) problems.push(`‘${relative}’ 대신 연도를 쓰세요.`);

  // What the sentences before spoke of.
  let last = NOWHERE, lastListed: string[] = [], lastTopic: number | undefined;
  for (const { index: start, 0: sentence } of read.matchAll(/.+?(?:[.!?](?=\s|$)|$)/g)) {
    const end = start + sentence.length, inside = ({ from, to }: { from: number; to: number }) => from >= start && to <= end;
    const here = names.filter(inside), all = numbers.filter(inside), data = all.filter(({ kind }) => DATA.has(kind));
    const words = blank(here.reduce((rest, { from, to }) => hide(rest, { from: from - start, to: to - start }), sentence), NONE);
    const listed = [...new Set(here.flatMap(({ keys }) => keys.filter((key) => key !== PROVINCE_CODE && categoryOf(key) !== "grade").slice(0, 1)))];
    let near = PICKS.test(sentence) ? NOWHERE : last;

    for (const number of all) {
      if (number.kind === "grade" || DATA.has(number.kind) || among(data.length && number.kind === "span" ? facts : [...facts, ...asked], number)) continue;
      if (number.kind !== "span") problems.push(`${quoted(number.text)} 조회한 자료에 없습니다.`);
      else if (number.value > LATEST - FIRST) problems.push(`${quoted(number.text)} 조회한 자료에 없습니다. ${FIRST}년과 ${LATEST}년은 ${LATEST - FIRST}년 차이입니다.`);
    }

    data.forEach((number, index) => {
      const from = data[index - 1]?.to ?? start, to = data[index + 1]?.from ?? end, refuse = (why: string) => { problems.push(`${quoted(number.text)} ${why}`); };
      const behind = here.filter((name) => name.from >= from && name.to <= number.from), ahead = here.filter((name) => name.from >= number.to && name.to <= to);
      const keysOf = (some: Name[]) => owners(some.flatMap(({ keys }) => keys));
      const named = keysOf(behind), next = keysOf(ahead.filter((name) => !BREAK.test(read.slice(number.to, name.from)))), later = keysOf(ahead);
      // Whoever was named last still has the word, unless somebody else is.
      near = { region: passOn(named.region, near.region), school: named.school.length ? named.school : near.school, grade: named.grade.length ? named.grade : near.grade };
      const [region, school, grade] = CATEGORIES.map((category) => (near[category].length ? [...near[category], ...next[category]] : later[category]));
      const beside = { region, school, grade };

      const candidates = facts.filter((fact) => matches(number, fact));
      // "임실군, 고창군, 순창군 세 곳": the names themselves were counted.
      const countsNames = (number.kind === "places" || number.kind === "things") && number.value > 1 && [listed.length, lastListed.length].includes(number.value);
      if (!candidates.length) {
        if (countsNames) return;
        if (!among(asked, number)) refuse("조회한 자료에 없습니다.");
        else if (!DENIES.test(sentence) && !data.some((other) => facts.some((fact) => fact.spot && matches(other, fact)))) refuse("질문에만 있고 조회한 자료에 없습니다.");
        return;
      }

      const said = read.slice(behind[0]?.from ?? from, number.from);
      const own = countsNames ? candidates : candidates.filter((fact) => !stranger(fact, beside, said));
      if (!own.length) {
        const [owner] = stranger(candidates[0], beside, said)!, wrong = beside[categoryOf(owner)][0] ?? [...region, ...school, ...grade][0];
        refuse(`${called(owner)}의 숫자인데 ${called(wrong)} 옆에 있습니다.`);
        return;
      }
      // "2곳씩": every one of them.
      const left = /^\s?씩/.test(read.slice(number.to)) && region.find((key) => key !== PROVINCE_CODE && !own.some(({ of }) => of.region.includes(key)));
      if (left) {
        refuse(`${called(left)}의 숫자가 아닙니다.`);
        return;
      }

      // Where two numbers happen to be the same, the one that the sentence speaks of.
      const topic = topicOf(read.slice(start, number.from)) ?? topicOf(/^(?:의|인|이)?\s?\S*/.exec(read.slice(number.to))![0]) ?? lastTopic;
      const differs = DIFFERS[0].test(read.slice(start, number.from)) || DIFFERS[1].test(read.slice(number.to, end));
      const meant = preferring(preferring(own, (fact) => fact.topic === topic), ({ sign }) => !differs || sign !== 0);

      const earlier = all.slice(0, all.indexOf(number)), before = earlier.at(-1);
      const year = before?.kind === "year" && !/[~→-]\s?$/.test(read.slice(start, before.from)) && !LOOSELY.test(read.slice(before.to, number.from)) ? before.value : null;
      const then = meant.filter(({ years }) => year === null || !years.length || years.includes(year));
      if (!then.length) {
        refuse(`${meant[0].years.join("년과 ")}년 숫자인데 ${year}년에 붙어 있습니다.`);
        return;
      }

      const rest = words.slice(number.to - start, to - start), stop = BREAK.exec(rest)?.index ?? rest.length;
      const right = then.filter((fact) => !reversed(fact, sentence, words.slice(0, number.from - start), rest.slice(0, stop)));
      if (!right.length) {
        refuse(direction(then[0]));
        return;
      }

      const spoken = earlier.findLast(({ kind }) => kind === "year")?.value ?? LATEST;
      const { spot } = right.reduce((best, fact) => (weight(fact, spoken) >= weight(best, spoken) ? fact : best));
      if (spot) links.push({ from: number.from, to: number.to, spot });
    });
    last = data.length ? near : { ...near, ...Object.fromEntries(Object.entries(owners(here.flatMap(({ keys }) => keys))).filter(([, keys]) => keys.length)) };
    lastListed = listed;
    lastTopic = topicOf(sentence) ?? lastTopic;
  }
  if (problems.length) return { problems: [...new Set(problems)] };

  const parts: AnswerPart[] = [];
  let done = 0;
  for (const { from, to, spot } of links.sort((a, b) => a.from - b.from)) {
    if (from > done) parts.push({ text: text.slice(done, from) });
    parts.push({ text: text.slice(from, to), spot });
    done = to;
  }
  if (done < text.length) parts.push({ text: text.slice(done) });
  return { parts };
}
