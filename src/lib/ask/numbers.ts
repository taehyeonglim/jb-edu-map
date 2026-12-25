/** Reads the numbers in a Korean sentence, each with what it counts: "16만 5,958명", "42.4%", "세 곳", "두 번째", "2026년". Pure. */

export type Kind =
  | "people" | "classes" | "rooms" | "places" | "things" | "area" | "percent" | "points" | "times" | "rank"
  | "year" | "month" | "day" | "span" | "surveys" | "grade"
  /** Nothing is said about what it counts. */
  | "bare"
  /** Something that is not known here: `unit`. */
  | "other";

export interface Mention {
  from: number;
  to: number;
  /** As written, with its sign and unit. */
  text: string;
  value: number;
  kind: Kind;
  sign: -1 | 0 | 1;
  /** Only roughly that many: "300여 곳". */
  about?: true;
  /** 초1 to 고3, for a grade whose level is said. */
  grade?: string;
  unit?: string;
}

const UNITS: readonly (readonly [Kind, RegExp])[] = [
  ["points", /\s?(?:%|퍼센트)\s?(?:p|포인트)/iy],
  ["percent", /\s?(?:%|퍼센트)/y],
  ["times", /\s?배(?![치정])/y],
  ["rank", /\s?번째|위|등(?![급록])/y],
  ["people", /\s?명/y],
  ["classes", /\s?(?:개\s?)?학급/y],
  ["area", /\s?(?:㎡|m²|제곱미터)/y],
  ["surveys", /\s?(?:개년|년치|개\s?(?:연도|조사))/y],
  ["rooms", /\s?(?:개\s?)?교실|실(?![제시])/y],
  ["places", /\s?(?:곳|군데|개소|개교|개관|건(?![물강])|(?:개\s?)?(?:시·?군|지역|(?:초등|중|고등|특수)?학교|본교|기관|센터|도서관))|교(?![가-힣]{2}|육|원|실)/y],
  ["things", /\s?개(?![월년])/y],
  ["span", /\s?(?:년|해)/y],
  ["month", /월/y],
  ["day", /일(?!반)/y],
];
const YEAR = /\s?(?:학년도|년도?)/y, ROUGHLY = /\s?여(?=\s?[가-힣])/y;
/** What may follow a number that has no unit. */
const PARTICLE = /[은는이가을를의에와과도만로으부까보입였인라]/y, WORD = /[가-힣]+/y;

const DIGITS = String.raw`(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?`;
const WRITTEN = new RegExp(String.raw`((?<=^|[\s(])[+\-−])?(${DIGITS})(?:(만)(?:\s?(${DIGITS})(천)?)?|(천))?`, "g");

const ONES = ["", "한", "두", "세", "네", "다섯", "여섯", "일곱", "여덟", "아홉"];
const SPELLED = new Map([...ONES.slice(1).flatMap((one, index): [string, number][] => [[one, index + 1], [`열${one}`, index + 11]]), ["열", 10], ["스무", 20]]);
const SPELLED_OUT = new RegExp(String.raw`(?<![가-힣])(?:(첫째|둘째|셋째|넷째)|(첫)(?=\s번째)|(${[...SPELLED.keys()].sort((a, b) => b.length - a.length).join("|")})(?=\s?[가-힣]))`, "g");
const ORDINALS = ["첫째", "둘째", "셋째", "넷째"];
const NOT_ONE = /도\s?(?=없|않)/y;

const GRADE = /(?:(초|중|고)(?:등?학[교생]|등)?\s?)?([1-6])\s?학년(?!도)|(?<![가-힣])(초|중|고)([1-6])(?![\d]|[.,]\d)/g;
/** "교원 1인당", "한 곳씩": part of a name or a manner, no count. */
const EACH = /(?:(?<!\d)1|한)\s?(?:인|명|학급|학교|곳|개교)\s?(?:당|씩|마다)/g;

const at = (pattern: RegExp, text: string, index: number) => { pattern.lastIndex = index; return pattern.exec(text)?.[0].length ?? 0; };
/** Takes something out of a text and keeps the place of everything else. */
export const blank = (text: string, pattern: RegExp) => text.replace(pattern, (found) => "\u0000".repeat(found.length));
export const hide = (text: string, { from, to }: { from: number; to: number }) => text.slice(0, from) + "\u0000".repeat(to - from) + text.slice(to);
const plain = (digits: string) => Number(digits.replace(/,/g, ""));

/** What the number that ends at `end` counts, and where that ends. */
function unitAt(text: string, end: number, year: boolean): { kind: Kind; to: number; unit?: string } {
  const isYear = year && at(YEAR, text, end);
  if (isYear) return { kind: "year", to: end + isYear };
  for (const [kind, pattern] of UNITS) {
    const length = at(pattern, text, end);
    if (length) return { kind, to: end + length };
  }
  const word = at(WORD, text, end);
  if (!word || at(PARTICLE, text, end)) return { kind: year ? "year" : "bare", to: end };
  return { kind: "other", to: end + word, unit: text.slice(end, end + word) };
}

export function numbersIn(sentence: string): Mention[] {
  const found: Mention[] = [];
  const add = (from: number, to: number, rest: Omit<Mention, "from" | "to" | "text">) => found.push({ from, to, text: sentence.slice(from, to), ...rest });
  let text = blank(sentence, EACH);

  for (const match of text.matchAll(GRADE)) {
    const [all, level = match[3], number = match[4]] = match;
    add(match.index, match.index + all.length, { value: Number(number), kind: "grade", sign: 0, ...(level && { grade: level + number }) });
  }
  text = blank(text, GRADE);

  for (const match of text.matchAll(WRITTEN)) {
    const [all, sign, first, tenThousands, rest, restThousands, thousands] = match;
    const value = tenThousands ? plain(first) * 10000 + (rest ? plain(rest) * (restThousands ? 1000 : 1) : 0) : plain(first) * (thousands ? 1000 : 1);
    const end = match.index + all.length, roughly = at(ROUGHLY, text, end);
    const { kind, to, unit } = unitAt(text, end + roughly, /^(?:19|20)\d\d$/.test(all));
    add(match.index, to, { value, kind, sign: !sign ? 0 : sign === "+" ? 1 : -1, ...(roughly && { about: true as const }), ...(unit && { unit }) });
  }

  for (const match of text.matchAll(SPELLED_OUT)) {
    const [all, ordinal, , number] = match, end = match.index + all.length;
    if (ordinal) add(match.index, end, { value: ORDINALS.indexOf(ordinal) + 1, kind: "rank", sign: 0 });
    else {
      const { kind, to } = unitAt(text, end, false), none = number === "한" ? at(NOT_ONE, text, to) : 0;
      // "한 학교에" speaks of a school, "한 곳" of one.
      if (kind === "bare" || kind === "other" || (number === "한" && !none && text.slice(end, to).endsWith("학교"))) continue;
      add(match.index, to + (none ? 1 : 0), { value: none ? 0 : number ? SPELLED.get(number)! : 1, kind, sign: 0 });
    }
  }

  found.sort((a, b) => a.from - b.from);
  // "10~20명" counts people twice.
  found.forEach((one, index) => {
    const next = found[index + 1];
    if (one.kind === "bare" && next && /^\s?[~∼–-]\s?$/.test(sentence.slice(one.to, next.from))) Object.assign(one, { kind: next.kind, unit: next.unit });
  });
  return found;
}
