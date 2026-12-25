/** What the words around a number say about it: which way it points, from which end it is counted, since when. Pure. */
import { LATEST } from "./lookups/words";
import { blank, type Mention } from "./numbers";

/** Ends what is said about a number. */
export const BREAK = /[,;:]|(?:고|며|지만|는데|은데|인데|으나)\s/;
/** Behind a year: the number is not simply that year's. */
export const LOOSELY = /^(?:에서|부터|까지|[과와~→])|보다|대비|이후|이래|\s뒤|사이|동안|각각|비교|비해|견주/;
export const DENIES = /아니|아닙|없|않|못/;

/** A rise or more, a fall or less. */
export type Way = 1 | -1;
export type End = "most" | "least";
const UP = /(?<![오하])늘|증가|불어|상승|올랐|오른|많아|높아|커[졌진]|많[습았은고]|높[습았은고]|큽|컸|큰|크[고며]|넓[습은고]/;
const DOWN = /줄|감소|하락|떨어|내렸|적어(?!도)|낮아|작아|적[습었은고]|낮[습았은고]|작[습았은고]|좁[습은고]/;
export const CHANGES = /(?<![오하])늘|증가|불어|상승|올랐|오른|줄|감소|하락|떨어|내렸/;
/** "늘어난 시군은 없고", "늘지 않고" */
const NONE = /(?:늘어난|증가한|줄어든|감소한)[^.,]*?[없않]|(?:늘|줄|증가하|감소하)지[는도]?\s?[않못]/g;
export const withoutDenied = (text: string) => blank(text, NONE);

export const says = (words: string, way: Way) => (way > 0 ? UP : DOWN).test(words);
/** What the first such word says. */
export function wayOf(words: string, pattern?: RegExp): Way | 0 {
  const verb = pattern?.exec(words)?.[0];
  if (pattern) return verb === undefined ? 0 : says(verb, 1) ? 1 : -1;
  const [up, down] = [UP, DOWN].map((one) => one.exec(words)?.index ?? Infinity);
  return up === down ? 0 : up < down ? 1 : -1;
}

/** Not "대부분의", and not "학생 수만 보면", which looks at the number alone. */
export const ROUGH = /절반|반토막|과반|(?:\d+|[일이삼사오육칠팔구십]+)\s*분의\s*(?:\d+|[일이삼사오육칠팔구십]+)|수[십백천]|수만(?=\s*여?\s*[명곳개])/;
/** Numbers in words that are larger than those one counts with: "천 명", "백여 곳", "서른 곳". */
export const SPELLED = /(?<![\d가-힣.,])(?:[일이삼사오육칠팔구]?[십백천만][일이삼사오육칠팔구십백천만]*|(?:서른|마흔|쉰|예순|일흔|여든|아흔)(?:한|두|세|네|다섯|여섯|일곱|여덟|아홉)?)\s?여?\s?(?:명|곳|군데|개(?!월)|학급|퍼센트|%|번째|학교|시군)/;

const AGO: Record<string, number> = { 재작년: 2, 작년: 1, 지난해: 1, 전년: 1, 올해: 0, 금년: 0, 내년: -1 };
export const RELATIVE = /올해|금년|작년|지난해|재작년|내년/;
/** "작년" and the like, as the years that they are. */
export const relativeYears = (text: string) => [...text.matchAll(/재작년|작년|지난해|전년|올해|금년|내년/g)].map(({ index, 0: word }): Mention =>
  ({ from: index, to: index + word.length, text: word, value: LATEST - AGO[word], kind: "year", sign: 0 }));

/** Behind a year, a bracket aside: something is told since then or until then. */
export const SINCE = /^도?\)?\s?(?:조사\s?(?:때|당시)?|기준)?\s?(?:보다|대비|이후|이래|부터|까지|에서|뒤|에\s?비해|[과와]\s|사이)/;
/** Behind a year: something is told to have changed since. */
export const THEN = /^도?\)?\s?(?:조사\s?(?:때|당시)?|기준)?\s?(?:보다|대비|이후|이래|부터|에\s?비해)/;
/** Behind a number: it is what another one started from. */
export const FROM = /^\)?\s?(?:에서|보다|이던|이었던|였던)/;
export const YEARLY = /(?:해마다|매년|매해|연평균|연간|한\s?해\s?평균)(?:\s?평균)?\s?(?:약\s?)?$/;
export const EVERY_YEAR = /해마다|매년|매해/;

/** "2022년보다 12명", "12명 줄": the number is a difference, not a count. */
const THAN = /(?:보다|대비|비해)[는도]?\s?(?:약\s?)?$/, APART = /^\)?\s?[이가]?\s?(?:더\s|늘|줄|증가|감소|많|적|높|낮|크|작)/;
export const mayDiffer = (before: string, after: string) => THAN.test(before) || APART.test(after);
/** There is no other way to read it. "14곳이 줄었습니다" counts places that lost something. */
export const mustDiffer = (before: string, after: string, counted: boolean) =>
  (THAN.test(before) && APART.test(after)) || (counted ? /^\)?\s?(?:더\s)?(?:늘|줄|증가|감소)/ : /^\)?\s?[이가]?\s?(?:씩\s)?(?:더\s)?(?:늘|줄|증가|감소|불어|떨어|하락|상승)/).test(after);

/** "10만 명이 넘습니다": more than that, or less. A place that is only described with it says nothing about the number before. */
export function beyond(after: string): { way: Way | 0; described: boolean } {
  const less = /^\)?\s?(?:[이을를은는]\s?)?(?:넘지\s?[않못]|안\s?[되됩돼넘]|못\s?[되됩미넘]|이하|미만|밑돌|에\s?(?:못\s?미|미치지|채\s?못)|보다[는도]?\s?(?:적|낮|작))/.exec(after);
  const found = less ?? /^\)?\s?(?:[이을를은는]\s?)?(?:넘|이상|초과|웃돌|보다[는도]?\s?(?:많|높|크|큰))/.exec(after);
  return { way: !found ? 0 : less ? -1 : 1, described: !!found && /^[가-힣]*(?:는|인|한|은|던|의)\s/.test(after.slice(found[0].length)) };
}

const MANNER = /^(?:많이|크게|빠르게|가파르게|급격히|덜|적게|조금)$/, SLIGHTLY = /^(?:덜|적게|조금)$/;
const MOST = /^(?:많[은습았고아]|높|크[고며]|큰|큽|컸|넓)/, LEAST = /^(?:적[은습었고어]|낮|작|좁)/;
/**
 * From which end "가장" or "두 번째로" counts, by the words behind it: "많이 줄었습니다", "적은", "큰 감소를".
 * And whether it counts what changed: 0 where it does not, nothing where that is not said.
 */
export function endOf(after: string, before: string, earlier: string): { end?: End; way?: Way | 0 } {
  const words = after.replace(/^\)?\s?(?:으로|로|인)?\s?/, "").split(/[\s\u0000]+/).slice(0, 3), noun = wayOf(before, CHANGES);
  const plain = words.findIndex((word) => MOST.test(word) || LEAST.test(word)), verb = words.findIndex((word) => CHANGES.test(word));
  const plainEnd = LEAST.test(words[plain] ?? "") ? "least" as const : "most" as const;
  if (verb >= 0 && (plain < 0 || (verb === plain + 1 && /^(?:감소|증가|하락|상승)/.test(words[verb])))) {
    return { way: wayOf(words[verb], CHANGES), end: plain >= 0 ? plainEnd : words.slice(0, verb).some((word) => MANNER.test(word) && SLIGHTLY.test(word)) ? "least" : "most" };
  }
  if (plain < 0) return noun ? { way: noun, end: "most" } : {};
  return { end: plainEnd, way: noun || (CHANGES.test(earlier) ? undefined : 0) };
}
/** "가장 많은 곳은" in front of a name, "로 14개 시군 가운데 가장 많습니다" behind a number: the words that say which end it is the first from. */
export const firstBefore = (before: string) => /(?:가장|제일)\s((?:[가-힣]+\s)+)(?:시군|시·군|곳|지역|학교)[은는]\s?$/.exec(before)?.[1];
export const firstBehind = (after: string) =>
  /^\)?\s?(?:으로|로)\s(?:(?:전북|도내|전체|(?:14개\s?)?시군)(?:에서|\s?가운데|\s?중(?:에서)?)?\s)*(?:가장|제일)\s((?:[가-힣]+\s)?(?:많|적|높|낮|크|컸|작|줄|늘)(?:[습고았었으]|지만|[어아][^\s든난]).*)$/.exec(after)?.[1];
/** Somewhere it is said that the small ones come first. */
export const FEW = /적은|적습|낮은|낮습|작은|줄|감소|덜|하위/;
/** Only some of the places are meant. */
export const SOME_OF = /[시군]\s?(?:지역|단위|부)|도시|농촌|제외|빼고|빼면|다음|외에|하나|(?<!시군)(?:\s가운데|\s중(?:에|\s))/;

/** Which way those went that are counted: "늘어난 시군은 14곳", "14개 시군이 모두 줄었습니다". */
export function counted(before: string, after: string): { way: Way | 0; who?: { name: string; way: Way } } {
  const [, name, up, down] = /((늘어난|증가한|높은|많은)|(줄어든|감소한|낮은|적은))\s(?:시군|시·군|곳|지역)[은이]?\s?(?:모두\s?|전부\s?)?$/.exec(before) ?? [];
  if (name) return { way: up ? 1 : -1, who: { name, way: down ? -1 : 1 } };
  const rest = after.replace(/(?:\d{4}년|\u0000+)(?:\s?조사(?:\s?때)?)?(?:보다|에\s?비해|\s?대비|부터|\s?이후)\s?/, "");
  const [told, rose] = /^(?:[이가은는]|에서는?|의)?\s?(?:모두|전부|다)?\s?(?:학생(?:\s?수)?[이가은는]?\s?)?(?:(늘|증가|높|많[았습아])|줄|감소|낮|적[었습어])/.exec(rest) ?? [];
  return { way: !told ? 0 : rose ? 1 : -1 };
}
