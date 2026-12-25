/**
 * Holds an answer against the tables it was written from. It is only shown
 * when every number in it stands in a table, and in the company it has there:
 * its unit, its place, its year, whether it rose or fell and since when. A
 * sentence that can be read either way passes; what contradicts the tables
 * does not. Pure.
 */
import { josa } from "es-hangul";

import { PROVINCE_CODE, REGIONS } from "../geo/regions";
import { ALWAYS, byCategory, called, categoryOf, factsOf, loose, NOBODY, owners, topicOf, type Fact, type Owners } from "./facts";
import { FIRST, GRADE_NAMES, LATEST, LEVEL_NAMES } from "./lookups/words";
import { everyName, homeOf, namesIn, type Named } from "./names";
import { hide, numbersIn, type Kind, type Mention } from "./numbers";
import type { Lookup } from "./table";
import { LONGEST_ANSWER, type AnswerPart, type Spot } from "./types";
import {
  beyond, BREAK, CHANGES, counted, DENIES, endOf, EVERY_YEAR, FEW, firstBefore, firstBehind, FROM, LOOSELY, mayDiffer, mustDiffer, RELATIVE, relativeYears, ROUGH, says, SINCE,
  SOME_OF, SPELLED, THEN, wayOf, withoutDenied, YEARLY, type End, type Way,
} from "./wording";

const shared = (some: string[], others: string[]) => some.some((key) => others.includes(key));

/** Numbers that count or measure something, as opposed to days, years and grades. */
const DATA: ReadonlySet<Kind> = new Set(["people", "classes", "rooms", "places", "things", "area", "percent", "points", "times", "rank", "bare", "other"]);
/** What "개" can stand for. */
const THINGS: ReadonlySet<Kind> = new Set(["places", "classes", "rooms"]);
const matches = (written: Mention, fact: Fact) =>
  !written.about && written.value === fact.value && written.unit === fact.unit && (!written.sign || written.sign === fact.sign)
  && (written.kind === fact.kind || written.kind === "bare" || (written.kind === "things" && THINGS.has(fact.kind)));
const alike = (one: Mention, other: Mention) => one.kind === other.kind && one.unit === other.unit;
const isPlaces = ({ kind }: Mention) => kind === "places" || kind === "things";

/** Says that somebody else than the last one named is meant. */
const PICKS = /가장|번째|\d위|다음|다른|나머지|가운데|중\s|에서|에는|시군|시·군|[곳교][은이]|큰|작은|많은|적은|높은|낮은/;
const WHOLE = /전체|전부|모두|통틀|도내|평균|합치|합계|합하|시군|시·군|\s등\s|비롯|포함/;

const tidy = (answer: string) => answer.replace(/\s*[[(]t\d+[\])]/g, "").replace(/[*_`#]+/g, "").replace(/^\s*[-•]\s+/gm, "").replace(/\s+/g, " ").trim();
/** The province is what others are compared with: naming it does not take the word from them. */
const passOn = (named: string[], before: string[]) => (named.every((key) => key === PROVINCE_CODE) ? [...new Set([...named, ...before])] : named);
const quoted = (text: string) => `‘${text}’${josa.pick(text, "은/는")}`;

/** Whose number it is, where the sentence has it next to somebody else. `named` are those right in front of it. */
function stranger({ of }: Fact, near: Owners, named: Owners, said: string): string[] | null {
  if (of.school.length) {
    if (near.school.length && !shared(of.school, near.school)) return of.school;
    const homes = of.school.flatMap((school) => homeOf(school) ?? []);
    if (!near.school.length && near.region.length && !shared([PROVINCE_CODE, ...homes, ...of.region], near.region)) return of.school;
    return of.region.length && named.region.length && !shared(of.region, named.region) ? of.region : null;
  }
  if (of.grade.length && near.grade.length && !shared(of.grade, near.grade)) return of.grade;
  if (of.level.length && (near.level.length || near.grade.length) && !shared(of.level, near.level)) return of.level;
  if (!of.region.length || shared(of.region, near.region) || !(near.region.length || near.school.length)) return null;
  const whole = of.region.every((key) => key === PROVINCE_CODE), nobody = near.region.every((key) => key === PROVINCE_CODE);
  return (whole && WHOLE.test(said)) || (nobody && PICKS.test(said)) ? null : of.region;
}

/** Whether the words around a number that rose or fell only say the opposite. `than` is whom the sentence compares with. */
function reversed({ against, over, sign, years }: Fact, sentence: string, before: string, after: string, than: string[]): boolean {
  if (against === "other") {
    const way = wayOf(after), [more, less] = over!;
    return way > 0 ? shared(than, more) : way < 0 && shared(than, less);
  }
  if (!against) return false;
  const right: Way = sign > 0 ? 1 : -1, wrong: Way = sign > 0 ? -1 : 1;
  if (against === "province") return /(?:전북|평균)[^,.]{0,20}보다/.test(sentence) && says(after, wrong) && !says(after, right);
  // "지금보다 11명 적었습니다" looks back from the later year.
  if (/지금보다|현재보다/.test(sentence) || sentence.includes(`${years[years.length - 1]}년보다`)) return false;
  const verb = wayOf(after, CHANGES);
  return verb ? verb === wrong : says(before + after, wrong) && !says(before + after, right);
}

function direction({ against, over, sign, kind }: Fact): string {
  if (against === "other") return `${josa(called(over![0][0]), "이/가")} ${called(over![1][0])}보다 많거나 높은 쪽의 차이입니다.`;
  if (against === "province") return `더 ${sign > 0 ? "많거나 높은" : "적거나 낮은"} 쪽의 차이입니다.`;
  return moreOrLess(sign > 0 ? 1 : -1, kind);
}

/** The same row at another survey. */
const atSurvey = (facts: Fact[], { spot, kind, unit }: Fact, year: number) => (!spot || !("row" in spot) ? undefined
  : facts.find((fact) => fact.spot && "row" in fact.spot && fact.spot.table === spot.table && fact.spot.row === spot.row && fact.kind === kind && fact.unit === unit && !fact.sign && fact.years.join() === String(year)));
const moreOrLess = (way: Way, kind: Kind) => `${way > 0 ? "늘어난" : "줄어든"} ${kind === "percent" ? "비율" : "수"}입니다.`;

/**
 * Whether a number that is said to be the most or the least of all is neither.
 * `lead` is what stands in front of the first name before it. Its table has to
 * be sorted by what the words speak of, or there is nothing to hold them against.
 */
function notFirst(facts: Fact[], top: string, lead: string, earlier: string, ofAll: (fact: Fact) => boolean): End | null {
  const { end = "most", way } = endOf(top, lead, earlier), topic = topicOf(lead);
  const places = facts.map((fact) => (ofAll(fact) && (topic === undefined || fact.topic === undefined || fact.topic === topic) ? fact.places ?? [] : []).filter((place) => way === undefined || place.way === way));
  return places.some(({ length }) => length) && !places.flat().some((place) => place.end === end && place.first === 1) ? end : null;
}

/** Of several places that a number could be from: one that can be shown, of the year in question, in a row rather than below the table. */
const weight = ({ spot, years }: Fact, year: number) => (spot ? 4 : 0) + (years.includes(year) ? 2 : 0) + (spot && "row" in spot ? 1 : 0);
/** Those that fit, or all where none does. */
const preferring = (facts: Fact[], fits: (fact: Fact) => boolean) => (facts.some(fits) ? facts.filter(fits) : facts);

interface Link { from: number; to: number; spot: Spot }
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
  const lines = [question], keys = [PROVINCE_CODE, ...LEVEL_NAMES, ...GRADE_NAMES];
  for (const { title, notes, rows, scope } of tables.values()) {
    lines.push(title, ...notes);
    keys.push(...scope, ...rows.flatMap(({ about }) => about));
  }
  return new Set([...keys, ...keys.flatMap((key) => homeOf(key) ?? []), ...lines.flatMap((line) => namesIn(line).flatMap((name) => name.keys))]);
}
/** Kinds of schools and grades that these names speak of: 전주초등학교 is a 초등학교. */
const kindsOf = (names: Named[]) => names.flatMap(({ keys }) => keys.flatMap((key) => {
  const category = categoryOf(key);
  return category === "level" || category === "grade" ? [key] : category === "school" ? LEVEL_NAMES.filter((level) => called(key).includes(level)) : [];
}));

/** A time that a sentence names for what changed: since 2022, within four years, from 80,259. */
interface Mark { to: number; text: string; fits: (years: number[]) => boolean }

export function ground(answer: string, tables: ReadonlyMap<string, Lookup>, question: string): { parts: AnswerPart[] } | { problems: string[] } {
  const text = tidy(answer);
  if (!text) return { problems: ["답이 비어 있습니다."] };
  if (text.length > LONGEST_ANSWER) return { problems: ["답이 너무 깁니다. 세 문장 안으로 줄이세요."] };

  const problems: string[] = [], links = quotes(text, tables), read = links.reduce(hide, text);
  const facts = [...ALWAYS, ...[...tables].flatMap(([id, lookup]) => factsOf(id, lookup))], asked = [...numbersIn(question), ...relativeYears(question)].map(loose);
  const numbers = [...numbersIn(read), ...relativeYears(read)].sort((a, b) => a.from - b.from), names = everyName(read, numbers), known = knownNames(tables, question);
  const among = (some: Fact[], number: Mention) => some.some((fact) => matches(number, fact)), matching = (number: Mention) => facts.filter((fact) => matches(number, fact));
  // The words without the names, and without the numbers as well, all at their places.
  const unnamed = names.reduce(hide, read), words = withoutDenied(unnamed), bare = numbers.reduce(hide, words);
  const breaks = [...bare.matchAll(new RegExp(BREAK, "g"))].map(({ index, 0: found }) => index + found.length);

  for (const { text: name, keys } of names) if (!keys.some((key) => known.has(key))) problems.push(`${josa(name, "은/는")} 조회한 자료에 없습니다.`);
  const rough = ROUGH.exec(text), spelled = SPELLED.exec(unnamed)?.[0], relative = RELATIVE.exec(text)?.[0];
  if (rough) {
    // Where the question speaks of a half, the answer may say that it is not one, or on which side of it the number lies.
    const rest = /^[^.!?]*/.exec(text.slice(rough.index + rough[0].length))![0];
    if (!question.includes(rough[0]) || !(DENIES.test(rest) || beyond(rest).way)) problems.push(`‘${rough[0]}’처럼 어림한 말 대신 조회한 숫자를 쓰세요.`);
  }
  if (spelled) problems.push(`‘${spelled}’ 대신 조회한 숫자를 쓰세요.`);
  if (relative && !question.includes(relative)) problems.push(`‘${relative}’ 대신 연도를 쓰세요.`);

  const sentences = [...read.matchAll(/.+?(?:[.!?](?=\s|$)|$)/g)].map(({ index: start, 0: sentence }) => {
    const end = start + sentence.length, here = names.filter(({ from, to }) => from >= start && to <= end);
    return { start, end, sentence, here, listed: new Set(here.flatMap(({ keys }) => keys.filter((key) => key !== PROVINCE_CODE && ["region", "school"].includes(categoryOf(key))).slice(0, 1))).size };
  });
  const inQuestion = everyName(question, numbersIn(question)), regionsAsked = new Set(owners(inQuestion.flatMap(({ keys }) => keys)).region).size;
  // Only the schools of a 시군 or of one kind are spoken of.
  const narrowed = [...inQuestion, ...names].some(({ keys }) => keys.some((key) => key !== PROVINCE_CODE && ["region", "level"].includes(categoryOf(key))));
  // What the sentences before spoke of.
  let last = NOBODY, lastTopic: number | undefined;
  const kinds = new Set(kindsOf(inQuestion));
  for (const [at, { start, end, sentence, here }] of sentences.entries()) {
    const all = numbers.filter(({ from, to }) => from >= start && to <= end), data = all.filter(({ kind }) => DATA.has(kind));
    for (const kind of kindsOf(here)) kinds.add(kind);
    let near = PICKS.test(sentence) ? NOBODY : last;

    for (const number of all) {
      if (number.kind === "grade" || DATA.has(number.kind) || among(data.length && number.kind === "span" ? facts : [...facts, ...asked], number)) continue;
      if (number.kind !== "span") problems.push(`${quoted(number.text)} 조회한 자료에 없습니다.`);
      else if (number.value > LATEST - FIRST) problems.push(`${quoted(number.text)} 조회한 자료에 없습니다. ${FIRST}년과 ${LATEST}년은 ${LATEST - FIRST}년 차이입니다.`);
    }

    const clauseStart = (at: number) => breaks.findLast((one) => one <= at && one > start) ?? start, clauseEnd = (at: number) => breaks.find((one) => one > at && one < end) ?? end;
    /** Where the words behind a number begin: a bracket belongs to it. */
    const behindOf = ({ to }: Mention) => to + (/^\s?\([^()]*\)/.exec(read.slice(to, end))?.[0].length ?? 0);
    const wordsBehind = (number: Mention) => read.slice(behindOf(number), end);
    /** The year that a number is said to be of. */
    const yearAt = (number: Mention) => {
      const at = all.indexOf(number), [owner, before, after] = [all[at - 2], all[at - 1], all[at + 1]];
      const bracketed = (one: Mention | undefined, year: Mention | undefined) => one && year?.kind === "year" && /^\s?\(\s?$/.test(read.slice(one.to, year.from));
      if (bracketed(number, after)) return after.value;
      if (before?.kind !== "year" || (DATA.has(owner?.kind) && bracketed(owner, before))) return null;
      return /[~→-]\s?$/.test(read.slice(start, before.from)) || LOOSELY.test(read.slice(before.to, number.from)) ? null : before.value;
    };
    const marks = all.flatMap((mention): Mark[] => {
      const { kind, value, to, text: written } = mention, behind = wordsBehind(mention);
      if (kind === "year") return SINCE.test(behind) ? [{ to, text: written, fits: (years) => years.includes(value) }] : [];
      if (kind === "span") return [{ to, text: written, fits: (years) => years[years.length - 1] - years[0] === value }];
      if (!DATA.has(kind) || !FROM.test(behind)) return [];
      const year = yearAt(mention), of = year !== null ? [year] : matching(mention).flatMap(({ years }) => (years.length === 1 ? years : []));
      return of.length ? [{ to, text: written, fits: (years) => shared(of.map(String), years.map(String)) }] : [];
    });
    let told: { to: number; marks: Mark[] } | null = null;

    data.forEach((number, index) => {
      const from = data[index - 1]?.to ?? start, to = data[index + 1]?.from ?? end, refuse = (why: string) => { problems.push(`${quoted(number.text)} ${why}`); };
      const behind = here.filter((name) => name.from >= from && name.from < number.to), ahead = here.filter((name) => name.from >= number.to && name.to <= to);
      const keysOf = (some: Named[]) => owners(some.flatMap(({ keys }) => keys));
      const named = keysOf(behind), next = keysOf(ahead.filter((name) => !BREAK.test(read.slice(number.to, name.from)))), later = keysOf(ahead);
      // Whoever was named last still has the word, unless somebody else is.
      near = {
        region: passOn(named.region, near.region), school: named.school.length ? named.school : near.school,
        level: named.level.length || named.grade.length ? named.level : near.level, grade: named.level.length || named.grade.length ? named.grade : near.grade,
      };
      const beside = byCategory((category) => (near[category].length ? [...near[category], ...next[category]] : later[category]));

      const candidates = matching(number), after = wordsBehind(number), limit = beyond(after);
      // "임실군, 고창군, 순창군 세 곳": the names themselves were counted.
      const countsNames = isPlaces(number) && number.value > 1 && sentences.slice(Math.max(at - 1, 0), at + 2).some(({ listed }) => listed === number.value);
      /** What it is measured against in the same breath, where that contradicts the two numbers. */
      const odds = () => {
        const before = data[index - 1];
        if (!before || !alike(before, number) || clauseStart(before.to) !== clauseStart(number.from)) return null;
        const than = /^\)?\s?보다/.test(after) ? wayOf(words.slice(behindOf(number), clauseEnd(number.to))) : limit.described ? 0 : limit.way;
        if (than && Math.sign(before.value - number.value) === -than) return `‘${before.text}’보다 ${than > 0 ? "많거나 높습니다" : "적거나 낮습니다"}.`;
        if (!/^\)?\s?(?:에서|이던|이었던|였던)/.test(wordsBehind(before))) return null;
        const way = wayOf(words.slice(before.to, number.from), CHANGES) || (/^\)?\s?(?:으로|로|까지|[이가])/.test(after) ? wayOf(words.slice(number.to, clauseEnd(number.to)), CHANGES) : 0);
        return way && Math.sign(number.value - before.value) === -way ? `‘${before.text}’보다 ${moreOrLess(way > 0 ? -1 : 1, number.kind)}` : null;
      };
      /** "2022년보다 늘어 70,444명", "70,444명으로 2022년보다 늘었습니다": told without a number of its own, so held against what it was then. */
      const drift = (fact: Fact) => {
        for (const { kind, value: year, to: then } of all) {
          if (kind !== "year" || !THEN.test(read.slice(then, end))) continue;
          const infront = then <= number.from, phrase = words.slice(then, infront ? number.from : clauseEnd(then)), verb = CHANGES.exec(phrase), was = atSurvey(facts, fact, year);
          // Risen and fallen again, or said in another breath.
          if (!verb || !was || (says(phrase, 1) && says(phrase, -1)) || (infront && BREAK.test(phrase))) continue;
          // Said of another number, of somebody else or of something else.
          const [a, b] = infront ? [then, number.from] : [number.to, then + verb.index], about = topicOf(read.slice(a, then + verb.index)), way = wayOf(verb[0], CHANGES);
          if (data.some((one) => one.from >= a && one.from < b) || here.some((name) => name.from >= number.to && name.from < b) || (about !== undefined && about !== fact.topic)) continue;
          if (Math.sign(number.value - was.value) === -way) return `‘${was.text}’보다 ${moreOrLess(way > 0 ? -1 : 1, number.kind)}`;
        }
        return null;
      };
      if (!candidates.length) {
        if (countsNames) return;
        const why = !among(asked, number) ? "조회한 자료에 없습니다." : !limit.way && !DENIES.test(read.slice(number.to, end)) ? "질문에만 있고 조회한 자료에 없습니다." : odds();
        if (why) refuse(why);
        return;
      }

      let kept = candidates;
      /** Goes on with the facts that fit, or says what is wrong where none does. */
      const keep = (fits: (fact: Fact) => boolean, why: (fact: Fact) => string) => {
        const left = kept.filter(fits);
        if (left.length) kept = left;
        else refuse(why(kept[0]));
        return left.length > 0;
      };
      // "7개 시군" and "14곳 가운데" are never those of one place.
      const ofAll = number.text.endsWith("시군") || (isPlaces(number) && number.value === REGIONS.length && /^\s(?:가운데|중)/.test(after));
      const said = `${read.slice(behind[0]?.from ?? from, number.from)}${ofAll ? "시군" : ""}`, before = read.slice(start, number.from), clause = read.slice(clauseStart(number.from), number.from);
      if (!countsNames && !keep((fact) => !stranger(fact, beside, named, said), (fact) => {
        const [owner] = stranger(fact, beside, named, said)!, category = categoryOf(owner);
        const [wrong] = [...beside[category], ...(category === "level" ? beside.grade : []), ...beside.region, ...beside.school, ...beside.level, ...beside.grade];
        return `${called(owner)}의 숫자인데 ${called(wrong)} 옆에 있습니다.`;
      })) return;
      const unsaid = ({ of }: Fact) => (of.school.length ? undefined : [of.grade, of.level].find((some) => some.length && !shared(some, [...beside.grade, ...beside.level, ...kinds])));
      if (!keep((fact) => !unsaid(fact), (fact) => `${unsaid(fact)![0]}의 숫자인데 그 말이 없습니다.`)) return;
      // "2곳씩": every one of them.
      const left = /^\s?씩/.test(after) && beside.region.find((key) => key !== PROVINCE_CODE && !kept.some(({ of }) => of.region.includes(key)));
      if (left) {
        refuse(`${called(left)}의 숫자가 아닙니다.`);
        return;
      }

      // Where two numbers happen to be the same, the one that the sentence speaks of.
      const topic = topicOf(before) ?? topicOf(/^(?:의|인|이)?\s?\S*/.exec(read.slice(number.to))![0]) ?? lastTopic;
      kept = preferring(preferring(kept, (fact) => fact.topic === topic), ({ sign }) => !mayDiffer(before, after) || sign !== 0);

      const year = yearAt(number);
      if (!keep(({ years }) => year === null || !years.length || years.includes(year), ({ years }) => `${years.join("년과 ")}년 숫자인데 ${year}년에 붙어 있습니다.`)) return;
      if (number.kind !== "times" && number.kind !== "rank" && mustDiffer(before, after, isPlaces(number)) && !keep(({ sign, value }) => sign !== 0 || value === 0, () => "차이가 아닙니다.")) return;

      // Since when: what the sentence says in the last clause that says something, after the change it told before.
      const fresh = marks.filter((mark) => mark.to <= number.from && mark.to > (told?.to ?? -1)), latest = fresh[fresh.length - 1];
      const mine = latest ? fresh.filter((mark) => clauseStart(mark.to) === clauseStart(latest.to)) : told?.marks ?? [];
      const between = ({ years }: Fact) => `${years.join("년과 ")}년의 차이`, isPast = ({ against }: Fact) => against === "past";
      if (!keep((fact) => !isPast(fact) || mine.every(({ fits }) => fits(fact.years)), (fact) => `${between(fact)}인데 ‘${mine.find(({ fits }) => !fits(fact.years))!.text}’에 붙어 있습니다.`)) return;
      const yearly = YEARLY.test(clause) || (EVERY_YEAR.test(clause) && /^\)?\s?씩/.test(after));
      if (!keep((fact) => !isPast(fact) || !yearly || fact.years[1] - fact.years[0] === 1, (fact) => `${between(fact)}입니다. 해마다 그만큼은 아닙니다.`)) return;
      if (kept.some(isPast)) told = { to: number.to, marks: mine };

      const rest = words.slice(behindOf(number), data.find((one) => one.from >= behindOf(number))?.from ?? end), stop = BREAK.exec(rest)?.index ?? rest.length;
      const compared = [...before.matchAll(/보다|에\s?비해|대비/g)].at(-1), than = compared && here.findLast((name) => name.to <= start + compared.index)?.keys;
      if (!keep((fact) => !reversed(fact, sentence, words.slice(start, number.from), rest.slice(0, stop), than ?? []), direction)) return;

      const went = isPlaces(number) ? counted(before, after).way : 0, others = kept.find(({ who }) => went && who?.way === -went);
      if (others && !keep(({ who, spot }) => who?.way === went || (!who && !!spot), () => `${others.who!.name} 시군의 수입니다.`)) return;

      const order = endOf(words.slice(behindOf(number), clauseEnd(number.to)), words.slice(clauseStart(number.from), number.from), words.slice(0, number.from));
      if (!keep(({ end: counts, way }) => !counts || ((order.way === undefined || order.way === way) && (order.end ? counts === order.end : counts === "most" || FEW.test(question + read.slice(0, number.from)))),
        ({ end: counts }) => (counts === (order.end ?? "most") ? "그 순서로 센 순위가 아닙니다." : `${counts === "most" ? "많은" : "적은"} 쪽에서 센 순위입니다.`))) return;

      if (!keep((fact) => fact.sign !== 0 || !drift(fact), (fact) => drift(fact)!)) return;

      // "가장 많은 곳은 전주시로 70,444명", "전주시가 70,444명으로 가장 많습니다". Not where some of them are meant, one of several years, or a list.
      const front = behind.map((name) => read.slice(start, name.from)).find(firstBefore) ?? "", first = firstBefore(front), top = first ?? firstBehind(after);
      const since = read.slice(data[index - 1]?.to ?? number.from, number.from), inList = /[,·(]|[와과]\s/.test(since) && !/가장|제일|(?:고|며|지만|는데|은데|인데|으나)\s/.test(since);
      if (top && !inList && !SOME_OF.test(question + sentence) && regionsAsked < 2 && !/년(?:이|에|엔|에는|의)?\s?$/.test(before)) {
        const missed = notFirst(kept, top, first ? front : clause, words.slice(0, number.from), ({ of }) => !of.school.length || !narrowed);
        if (missed) {
          refuse(`가장 ${missed === "most" ? "많거나 높은" : "적거나 낮은"} 수가 아닙니다.`);
          return;
        }
      }

      const why = odds();
      if (why) {
        refuse(why);
        return;
      }

      const spoken = year ?? all.findLast(({ kind, to: at }) => kind === "year" && at <= number.from)?.value ?? LATEST;
      const { spot } = kept.reduce((best, fact) => (weight(fact, spoken) >= weight(best, spoken) ? fact : best));
      if (spot) links.push({ from: number.from, to: number.to, spot });
    });
    last = data.length ? near : { ...near, ...Object.fromEntries(Object.entries(owners(here.flatMap(({ keys }) => keys))).filter(([, keys]) => keys.length)) };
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
