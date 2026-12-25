import { josa } from "es-hangul";
import { describe, expect, it } from "vitest";

import { BUNDLE, HISTORY } from "@/lib/ask/data";
import { ground } from "@/lib/ask/grounding";
import { calculate } from "@/lib/ask/lookups/calculate";
import { closedSchools, educationQuestion } from "@/lib/ask/lookups/questions";
import { compareRegions, regionYears, studentsByGrade } from "@/lib/ask/lookups/regions";
import { findSchool, listSchools } from "@/lib/ask/lookups/schools";
import { INDICATOR_NAMES } from "@/lib/ask/lookups/words";
import { namesIn } from "@/lib/ask/names";
import { numbersIn } from "@/lib/ask/numbers";
import type { Lookup } from "@/lib/ask/table";
import { REGIONS } from "@/lib/geo/regions";
import { regionSheet } from "@/lib/sheet/region";
import { schoolSheet, schoolSlugs } from "@/lib/sheet/school";

const as = (...lookups: Lookup[]) => new Map(lookups.map((lookup, index) => [`t${index + 1}`, lookup]));
const problems = (answer: string, tables: Map<string, Lookup>, question = "") => {
  const result = ground(answer, tables, question);
  return "problems" in result ? result.problems : [];
};

const PUPILS = compareRegions({ indicator: "학생수" }), CHANGE = compareRegions({ indicator: "학생수", since: 2022, sort_by: "change" });
const SMALL = compareRegions({ indicator: "소규모학교 비율" }), PER_TEACHER = compareRegions({ indicator: "교원 1인당 학생수" });
const JEONJU = findSchool({ name: "전주초" }), LARGE = listSchools({ metric: "학생", order: "largest_first", limit: 4 });
const TINY = listSchools({ metric: "학생", order: "smallest_first", at_most: 100 }), GRADES = studentsByGrade({}), CITY_GRADES = studentsByGrade({ region: "전주시" });
const GONE = closedSchools({ kind: "gone_since_first_survey" }), WEE = educationQuestion({ about: "지역 Wee센터 수" });
const YEARS = regionYears({ regions: ["전주시"], indicators: ["학생수", "학급수"] });
const SHARE = calculate({ operation: "share", cells: [{ table: "t1", row: "초1", column: "2026년" }, { table: "t1", row: "고3", column: "2026년" }] }, as(GRADES));

const DESIGNATED = educationQuestion({ about: "인구감소지역 지정" }), LOST = listSchools({ metric: "학생 변화", order: "smallest_first", limit: 5 });
const cells = (...rows: string[]) => rows.map((row) => ({ table: "t1", row, column: "학생수" }));
const APART = calculate({ operation: "difference", cells: cells("전주시", "군산시") }, as(PUPILS)), SUM = calculate({ operation: "sum", cells: cells("전주시", "군산시", "익산시") }, as(PUPILS));
const TOGETHER = calculate({ operation: "share", cells: [{ table: "t2", row: SUM.rows[0].name, column: "결과" }, ...cells("전북")] }, as(PUPILS, SUM));
const later = (operation: "difference" | "change_rate") => calculate({ operation, cells: ["2026년", "2025년"].map((column) => ({ table: "t1", row: "학생수", column })) }, as(YEARS));
const LAST_YEAR = later("difference"), LAST_YEAR_RATE = later("change_rate"), NEIGHBOURS = calculate({ operation: "difference", cells: cells("군산시", "익산시") }, as(PUPILS));
const GUNSAN = studentsByGrade({ region: "군산시" }), PRIMARY = compareRegions({ indicator: "학생수", only: "초등학교" });
const HIGH = listSchools({ metric: "학생", order: "largest_first", limit: 3, region: "전주시", level: "고등학교" });

/** What is right, next to what it was looked up in. */
const RIGHT: [string, Map<string, Lookup>, string?][] = [
  ["학생이 가장 많은 곳은 전주시로 70,444명입니다. 전북 학생 165,958명의 42.4%가 다닙니다.", as(PUPILS)],
  ["2026년 전주시 학생은 70,444명이고 군산시는 26,003명입니다.", as(PUPILS)],
  ["전주시와 군산시 학생은 각각 70,444명, 26,003명입니다.", as(PUPILS)],
  ["전주시(70,444명) 다음으로 많은 곳은 26,003명인 군산시입니다.", as(PUPILS)],
  ["전주에는 전체 165,958명 가운데 7만 444명이 다녀 14개 시군에서 1위입니다.", as(PUPILS)],
  ["두 번째로 많은 군산시는 전북의 15.7%입니다.", as(PUPILS)],
  ["2022년 189,764명에서 2026년 165,958명으로 23,806명(12.5%) 줄었습니다.", as(CHANGE)],
  ["2022년보다 23,806명 적습니다. 14개 시군이 모두 줄었고, 전주시가 9,815명으로 가장 많이 줄었습니다.", as(CHANGE)],
  ["줄어든 학생은 전주시가 9,815명, 익산시가 4,113명으로 가장 많습니다. 늘어난 시군은 한 곳도 없습니다.", as(CHANGE)],
  ["감소율은 장수군이 19.9%로 가장 높고 완주군이 4.9%로 가장 낮습니다.", as(CHANGE)],
  ["전주시 학생은 4년 동안 80,259명에서 70,444명으로 줄었습니다(−12.2%).", as(CHANGE)],
  ["임실군이 80.0%로 가장 높고 고창군 72.5%, 순창군 72.0%가 뒤를 잇습니다. 전북은 41.3%입니다.", as(SMALL)],
  ["임실군은 80%로 전북보다 38.7%p 높습니다. 전북보다 높은 시군은 10곳입니다.", as(SMALL)],
  ["소규모학교는 학생이 60명 이하인 학교입니다. 비율이 가장 낮은 곳은 5.4%인 전주시입니다.", as(SMALL)],
  ["비율이 높은 임실군, 고창군, 순창군 세 곳은 모두 군 지역입니다.", as(SMALL)],
  ["전주시는 교원 1인당 학생이 11.1명으로 전북 평균 8.8명보다 2.3명 많습니다.", as(PER_TEACHER)],
  ["전주초등학교에는 2026년 4월 1일 기준 학생 228명이 다닙니다. 2022년보다 11명 많고, 전주시 초등학교 75곳 가운데 48번째입니다.", as(JEONJU)],
  ["전주초는 2024년 270명까지 늘었다가 2026년 228명이 되었습니다.", as(JEONJU)],
  ["학생이 가장 많은 학교는 군산금빛초(1,607명), 전주자연초(1,538명), 전주화정초(1,494명)입니다.", as(LARGE)],
  ["군산시의 군산금빛초등학교가 1,607명으로 가장 크고, 전주시의 전주자연초등학교가 1,538명으로 두 번째입니다.", as(LARGE)],
  ["학생이 100명 이하인 학교는 374곳입니다.", as(TINY)],
  ["초1은 2022년 14,047명에서 2026년 9,056명으로 35.5% 줄었습니다. 고3은 15,616명입니다.", as(GRADES)],
  ["2026년 초등학교 1학년은 9,056명으로 고등학교 3학년 15,616명의 58.0%입니다.", as(GRADES, SHARE)],
  ["전주시 초1은 6,325명에서 3,980명으로 줄었습니다. 전북 전체로는 9,056명입니다.", as(CITY_GRADES, GRADES)],
  ["2022년 조사 뒤 28곳이 폐교했습니다. 군산시가 9곳으로 가장 많고 부안군이 6곳입니다.", as(GONE)],
  ["2025년 조사에서 10곳, 2026년 조사에서 8곳이 폐교로 나왔습니다.", as(GONE)],
  ["전북에는 지역 Wee센터가 16곳 있고, 전주시와 익산시에는 2곳씩 있습니다.", as(WEE)],
  ["완주군에는 전북특별자치도교육청완주도서관 한 곳이 있습니다. 주소는 전북특별자치도 완주군 봉동동서로 109, 전화는 063-262-2239입니다.", as(educationQuestion({ about: "교육청 도서관 수", region: "완주군" }))],
  ["전주시 학생은 70,444명으로, 10만 명은 아닙니다.", as(PUPILS), "전주 학생이 10만 명 맞아?"],
  ["인구감소지역은 정읍시, 남원시, 김제시, 진안군, 무주군, 장수군, 임실군, 순창군, 고창군, 부안군 등 10곳입니다. 익산시는 관심지역입니다.", as(DESIGNATED)],
  ["전북의 인구감소지역은 정읍시, 남원시 등 10곳이고 관심지역은 1곳(익산시)입니다.", as(DESIGNATED)],
  ["상위 3개 시인 전주·군산·익산에 학생이 몰려 있습니다. 세 도시를 합치면 전북의 73.4%입니다.", as(PUPILS, TOGETHER)],
  ["전주시 학생이 군산시보다 44,441명 많습니다.", as(PUPILS, APART)],
  ["군산시는 전주시보다 학생이 44,441명 적습니다.", as(PUPILS, APART)],
  ["학생이 늘어난 시군은 없습니다. 완주군이 4.9% 감소로 가장 덜 줄었고, 장수군이 19.9%로 가장 많이 줄었습니다.", as(CHANGE)],
  ["아니요. 전주시 학생은 2022년 80,259명에서 2026년 70,444명으로 오히려 줄었습니다.", as(YEARS), "전주 학생은 늘고 있지?"],
  ["전주시의 소규모학교 비율은 5.4%로 전북에서 가장 낮고, 전북 평균 41.3%와 35.9%p 차이가 납니다.", as(SMALL)],
  ["학생이 가장 많이 줄어든 학교는 군산미장초등학교로, 1,168명에서 663명으로 505명 줄었습니다.", as(LOST)],
  ["위도고등학교는 2026년 4월 1일 기준으로 학생이 한 명도 없습니다. 2022년에는 4명이었습니다.", as(findSchool({ name: "위도고" }))],
  ["전라중학교는 2022년 99명에서 2026년 908명으로 809명 늘었습니다. 2023년까지는 다른 곳에 있었습니다.", as(findSchool({ name: "전라중" }))],
  ["초등학교 1학년은 4년 만에 14,047명에서 9,056명으로 줄어 감소율이 35.5%에 이릅니다.", as(GRADES)],
  ["학교 수가 가장 많은 전주시(149곳)도 학생은 2022년보다 9,815명 줄었습니다.", as(compareRegions({ indicator: "학교수" }), CHANGE)],
  ["전주초등학교의 3학년 인원은 이 지도에 없습니다.", as(), "전주초 3학년은 몇 명이야?"],
  ["이 지도에는 학원 자료가 없습니다.", as()],
  ["앞으로의 학생 수는 예측하지 않습니다. 2022년부터 2026년까지 해마다 4월 1일에 조사한 값만 있습니다.", as()],
  ["2030년 자료는 없습니다.", as(), "2030년에는 몇 명이야?"],
  ["학생 수만 보면 전주시가 70,444명으로 가장 많습니다.", as(PUPILS)],
  ["학생수만 놓고 보면 전주시가 70,444명으로 가장 많습니다.", as(PUPILS)],
  ["대부분의 학생은 시에 삽니다. 전주시가 70,444명으로 가장 많습니다.", as(PUPILS)],

  ["2026년 초등학교 1학년은 9,056명, 2학년은 9,864명입니다.", as(GRADES)],
  ["초1은 9,056명, 6학년은 14,046명으로 학년이 낮을수록 학생이 적습니다.", as(GRADES)],
  ["전주시 학생은 80,259명(2022년)에서 70,444명(2026년)으로 9,815명 줄었습니다.", as(CHANGE)],
  ["소규모학교 비율이 70%를 넘는 곳은 임실군, 고창군, 순창군입니다.", as(SMALL), "비율이 70%를 넘는 곳은?"],
  ["학생이 2,000명이 안 되는 시군은 순창군, 무주군, 진안군, 장수군, 임실군 등 5곳입니다.", as(PUPILS), "학생이 2,000명이 안 되는 시군은?"],
  ["전주시 학생은 70,444명으로 10만 명이 넘지 않습니다.", as(PUPILS), "전주 학생이 10만 명 넘어?"],
  ["전주시는 전북 학생의 42.4%로 절반에 못 미칩니다.", as(PUPILS), "전북 학생 절반이 전주에 다녀?"],

  ["전주시 학생은 2025년보다 3,655명(4.9%) 줄었고, 2022년보다는 9,815명 줄었습니다.", as(YEARS, LAST_YEAR, LAST_YEAR_RATE)],
  ["전주시 학생은 작년보다 3,655명 줄었습니다.", as(YEARS, LAST_YEAR), "전주 학생이 작년보다 얼마나 줄었어?"],
  ["2022년과 2026년 사이에 전주시 학생은 9,815명 줄었습니다.", as(YEARS)],
  ["2022년부터 2026년까지 전주시 학생은 12.2% 줄었습니다.", as(YEARS)],
  ["2022년에는 전주시 학생이 2026년보다 9,815명 많았습니다.", as(YEARS)],
  ["2026년 조사에서 전주시 학생은 4년 전보다 9,815명 적습니다.", as(YEARS)],
  ["전주시 학생은 늘지 않고 2022년보다 9,815명 줄었습니다.", as(YEARS)],
  ["전주시 학생은 2022년보다 줄어 70,444명입니다.", as(YEARS)],

  ["군산시 고등학생은 6,724명으로 2022년보다 31명 늘었습니다. 초등학생은 11,572명으로 3,453명 줄었습니다.", as(GUNSAN)],
  ["군산시의 초등학교와 중학교 학생은 각각 11,572명, 7,501명입니다.", as(GUNSAN)],
  ["전주시가 30,788명으로 가장 많습니다.", as(PRIMARY), "초등학생이 가장 많은 시군은?"],
  ["전북의 초등학생은 70,524명입니다. 전주시가 30,788명으로 가장 많습니다.", as(PRIMARY)],

  ["장수군은 전북에서 학생이 두 번째로 적습니다.", as(PUPILS)],
  ["익산시는 4,113명 줄어 두 번째로 많이 줄었습니다.", as(CHANGE)],
  ["군산시 학생이 익산시보다 667명 많습니다.", as(PUPILS, NEIGHBOURS)],
  ["익산시 학생은 군산시(26,003명)보다 667명 적습니다.", as(PUPILS, NEIGHBOURS)],
  ["전주시는 5.4%로 전북 평균 41.3%보다 낮습니다.", as(SMALL)],

  ["전주시 학생은 70,444명으로 2022년보다 줄었습니다.", as(CHANGE)],
  ["2022년보다 학생이 줄었지만 전주시가 70,444명으로 가장 많습니다.", as(CHANGE)],
  ["전주시 학교는 149곳이고, 학생은 2022년보다 줄어 70,444명입니다.", as(compareRegions({ indicator: "학교수" }), CHANGE)],
  ["두 곳 모두 줄었습니다. 전주시는 9,815명(12.2%), 군산시는 3,458명(11.7%) 감소했습니다.", as(CHANGE)],
  ["자료에 있는 전북의 지역아동센터는 154곳입니다. 다만 7개 시군의 자료만 있어 전주시 등 나머지 시군은 알 수 없습니다.", as(educationQuestion({ about: "지역아동센터 수" }))],

  ["전주시는 14곳 가운데 학생이 가장 많고, 임실군은 14개 시군 중 가장 적습니다.", as(PUPILS)],
  ["학생이 가장 적은 시군은 임실군으로 1,324명입니다.", as(PUPILS)],
  ["전주시가 9,815명(12.2%)으로 가장 많이 줄었습니다.", as(CHANGE)],
  ["군 지역에서는 완주군이 8,418명으로 가장 많습니다.", as(PUPILS)],
  ["전주시를 빼면 군산시가 26,003명으로 가장 많습니다.", as(PUPILS)],
  ["익산시가 25,336명으로 가장 적습니다.", as(PUPILS), "전주, 군산, 익산에서 학생이 가장 적은 곳은?"],
  ["전주시 학생은 70,444명으로 가장 적은 임실군의 53.2배입니다.", as(PUPILS, calculate({ operation: "times", cells: cells("전주시", "임실군") }, as(PUPILS)))],
  ["전주시에서 학생이 가장 많은 학교는 전주자연초등학교로 1,538명입니다.", as(LARGE)],
  ["완주군 학생은 2022년이 8,855명으로 가장 많았습니다.", as(CHANGE)],
];

describe("an answer that is right", () => {
  it.each(RIGHT)("passes: %s", (answer, tables, question) => expect(problems(answer, tables, question)).toEqual([]));

  it("can be pressed at every number, and shows the cell it is from", () => {
    const result = ground("학생이 가장 많은 곳은 **전주시**로 70,444명입니다.\n전북 학생 165,958명의 42.4%가 다닙니다.", as(SMALL, PUPILS), "");
    expect("parts" in result && result.parts).toEqual([
      { text: "학생이 가장 많은 곳은 전주시로 " }, { text: "70,444명", spot: { table: "t2", row: 1, column: 0 } }, { text: "입니다. 전북 학생 " },
      { text: "165,958명", spot: { table: "t2", row: 0, column: 0 } }, { text: "의 " }, { text: "42.4%", spot: { table: "t2", row: 1, column: 2 } }, { text: "가 다닙니다." },
    ]);
  });

  it("points at the cell of the year and place it speaks of", () => {
    const spots = (answer: string, ...lookups: Lookup[]) => {
      const result = ground(answer, as(...lookups), "");
      return "parts" in result ? result.parts.flatMap(({ text, spot }) => (spot ? [[text, ...Object.values(spot)]] : [])) : result.problems;
    };
    expect(spots("전주시 학생은 2022년 80,259명에서 2026년 70,444명으로 9,815명 줄었습니다.", YEARS)).toEqual([["80,259명", "t1", 0, 0], ["70,444명", "t1", 0, 4], ["9,815명", "t1", 0, 5]]);
    // 군산시 and 정읍시 both have one 특수학교: the row that is named is the one that lights up.
    const special = educationQuestion({ about: "특수학교 수" });
    for (const name of ["군산시", "정읍시"]) expect(spots(`${name}에는 1곳 있습니다.`, special)).toEqual([["1곳", "t1", special.rows.findIndex((row) => row.name === name), 0]]);
    expect(spots("늘어난 시군은 0곳입니다.", CHANGE)).toEqual([["0곳", "t1", 0]]);
  });
});

describe("an answer that is wrong", () => {
  it.each([
    ["전주시 학생은 70,445명입니다.", as(PUPILS), "‘70,445명’은 조회한 자료에 없습니다."],
    ["전주시 학생은 약 7만 명입니다.", as(PUPILS), "‘7만 명’은 조회한 자료에 없습니다."],
    ["전주시에는 전북 학생의 42%가 다닙니다.", as(PUPILS), "‘42%’는 조회한 자료에 없습니다."],
    ["소규모학교 비율은 임실군이 전북보다 38.7% 높습니다.", as(SMALL), "‘38.7%’는 조회한 자료에 없습니다."],
    ["학생이 100명 이하인 학교는 374명입니다.", as(TINY), "‘374명’은 조회한 자료에 없습니다."],
    ["전주시 학생은 26,003명입니다.", as(PUPILS), "‘26,003명’은 군산시의 숫자인데 전주시 옆에 있습니다."],
    ["전주시는 26,003명, 군산시는 70,444명입니다.", as(PUPILS), "‘26,003명’은 군산시의 숫자인데 전주시 옆에 있습니다."],
    ["전북 학생은 70,444명입니다.", as(PUPILS), "‘70,444명’은 전주시의 숫자인데 전북 옆에 있습니다."],
    ["전주시 학생은 165,958명입니다.", as(PUPILS), "‘165,958명’은 전북의 숫자인데 전주시 옆에 있습니다."],
    ["전주시 초1은 9,056명입니다.", as(CITY_GRADES, GRADES), "‘9,056명’은 전북의 숫자인데 전주시 옆에 있습니다."],
    ["초1은 15,616명입니다.", as(GRADES), "‘15,616명’은 고3의 숫자인데 초1 옆에 있습니다."],
    ["전주자연초등학교 학생은 1,607명입니다.", as(LARGE), "‘1,607명’은 군산금빛초등학교의 숫자인데 전주자연초등학교 옆에 있습니다."],
    ["전주초등학교 학생은 70,444명입니다.", as(JEONJU, PUPILS), "‘70,444명’은 전주시의 숫자인데 전주초등학교 옆에 있습니다."],
    ["군산시가 1위입니다.", as(PUPILS), "‘1위’는 전주시의 숫자인데 군산시 옆에 있습니다."],
    ["2026년 전주시 학생은 80,259명입니다.", as(CHANGE), "‘80,259명’은 2022년 숫자인데 2026년에 붙어 있습니다."],
    ["전주초등학교 학생은 2023년 270명입니다.", as(JEONJU), "‘270명’은 2024년 숫자인데 2023년에 붙어 있습니다."],
    ["전주시 학생은 9,815명 늘었습니다.", as(CHANGE), "‘9,815명’은 줄어든 수입니다."],
    ["가장 많이 늘어난 곳은 전주시로 9,815명입니다.", as(CHANGE), "‘9,815명’은 줄어든 수입니다."],
    ["전주초등학교는 2022년보다 11명 적습니다.", as(JEONJU), "‘11명’은 늘어난 수입니다."],
    ["전주시 학생은 12.2% 증가했습니다.", as(CHANGE), "‘12.2%’는 줄어든 비율입니다."],
    ["전주시는 전북 평균보다 2.3명 적습니다.", as(PER_TEACHER), "‘2.3명’은 더 많거나 높은 쪽의 차이입니다."],
    ["학생이 5년 동안 23,806명 줄었습니다.", as(CHANGE), "‘5년’은 조회한 자료에 없습니다. 2022년과 2026년은 4년 차이입니다."],
    ["2030년 학생은 165,958명입니다.", as(PUPILS), "‘2030년’은 조회한 자료에 없습니다."],
    ["전주시에는 전북 학생의 절반 가까이가 다닙니다.", as(PUPILS), "‘절반’처럼 어림한 말 대신 조회한 숫자를 쓰세요."],
    ["초1은 고3의 5분의 3이 조금 못 됩니다.", as(GRADES), "‘5분의 3’처럼 어림한 말 대신 조회한 숫자를 쓰세요."],
    ["초1은 고3의 삼분의 이가 되지 않습니다.", as(GRADES), "‘삼분의 이’처럼 어림한 말 대신 조회한 숫자를 쓰세요."],
    ["전주시에는 학생 수만 명이 다닙니다.", as(PUPILS), "‘수만’처럼 어림한 말 대신 조회한 숫자를 쓰세요."],
    ["전북에는 학생이 수십만 명 있습니다.", as(PUPILS), "‘수십’처럼 어림한 말 대신 조회한 숫자를 쓰세요."],
    ["소규모학교 비율은 임실군, 고창군, 순창군이 70%를 넘습니다.", as(SMALL), "‘70%’는 조회한 자료에 없습니다."],
    ["임실군 학교 열 곳 중 여덟 곳이 소규모학교입니다.", as(SMALL), "‘열 곳’은 전북의 숫자인데 임실군 옆에 있습니다."],
    ["남원시와 익산시에는 지역 Wee센터가 2곳씩 있습니다.", as(WEE), "‘2곳’은 남원시의 숫자가 아닙니다."],
    ["소규모학교는 300여 곳입니다.", as(SMALL), "‘300여 곳’은 조회한 자료에 없습니다."],
    ["학생이 가장 적은 학교는 위도고등학교입니다.", as(LARGE), "위도고등학교는 조회한 자료에 없습니다."],
    ["전주시가 가장 많습니다.", as(), "전주시는 조회한 자료에 없습니다."],
    ["네, 전주시 학생은 10만 명입니다.", as(PUPILS), "‘10만 명’은 질문에만 있고 조회한 자료에 없습니다.", "전주 학생이 10만 명 맞아?"],
    ["네, 전주시 학생은 10만 명으로 전북의 42.4%입니다.", as(PUPILS), "‘10만 명’은 질문에만 있고 조회한 자료에 없습니다.", "전주 학생이 10만 명 맞아?"],
    ["네, 전주시 학생은 70,444명으로 10만 명이 넘습니다.", as(PUPILS), "‘10만 명’은 ‘70,444명’보다 많거나 높습니다.", "전주 학생이 10만 명 넘어?"],
    ["네, 전북 학생의 절반이 전주시에 다닙니다.", as(PUPILS), "‘절반’처럼 어림한 말 대신 조회한 숫자를 쓰세요.", "전북 학생 절반이 전주에 다녀?"],

    ["전주시 학생은 2025년보다 9,815명 줄었습니다.", as(YEARS), "‘9,815명’은 2022년과 2026년의 차이인데 ‘2025년’에 붙어 있습니다."],
    ["전주시 학생은 2025년보다 9,815명(12.2%) 줄어 2026년에는 70,444명입니다.", as(YEARS), "‘9,815명’은 2022년과 2026년의 차이인데 ‘2025년’에 붙어 있습니다."],
    ["전주시 학생은 작년보다 9,815명 줄었습니다.", as(YEARS), "‘9,815명’은 2022년과 2026년의 차이인데 ‘작년’에 붙어 있습니다.", "전주 학생이 작년보다 얼마나 줄었어?"],
    ["전주시 학생은 전년 대비 9,815명 줄었습니다.", as(YEARS), "‘9,815명’은 2022년과 2026년의 차이인데 ‘전년’에 붙어 있습니다."],
    ["작년 전주시 학생은 70,444명입니다.", as(YEARS), "‘70,444명’은 2026년 숫자인데 2025년에 붙어 있습니다.", "작년에 전주 학생은 몇 명이었어?"],
    ["2024년 이후 전북 학생은 23,806명 줄었습니다.", as(CHANGE), "‘23,806명’은 2022년과 2026년의 차이인데 ‘2024년’에 붙어 있습니다."],
    ["2024년부터 2026년까지 전북 학생은 23,806명 줄었습니다.", as(CHANGE), "‘23,806명’은 2022년과 2026년의 차이인데 ‘2024년’에 붙어 있습니다."],
    ["2022년부터 2025년까지 전주시 학생은 9,815명 줄었습니다.", as(YEARS), "‘9,815명’은 2022년과 2026년의 차이인데 ‘2025년’에 붙어 있습니다."],
    ["전주시 학생은 2025년 74,099명에서 2026년 70,444명으로 9,815명 줄었습니다.", as(YEARS), "‘9,815명’은 2022년과 2026년의 차이인데 ‘74,099명’에 붙어 있습니다."],
    ["전주시 학생은 1년 사이에 9,815명 줄었습니다.", as(YEARS), "‘9,815명’은 2022년과 2026년의 차이인데 ‘1년’에 붙어 있습니다."],
    ["전주시 학생은 한 해 동안 9,815명 줄었습니다.", as(YEARS), "‘9,815명’은 2022년과 2026년의 차이인데 ‘한 해’에 붙어 있습니다."],
    ["전주시 학생은 해마다 9,815명씩 줄고 있습니다.", as(YEARS), "‘9,815명’은 2022년과 2026년의 차이입니다. 해마다 그만큼은 아닙니다."],
    ["전주시 학생은 연평균 9,815명 줄었습니다.", as(YEARS), "‘9,815명’은 2022년과 2026년의 차이입니다. 해마다 그만큼은 아닙니다."],
    ["전주시 학생은 2022년보다 70,444명 줄었습니다.", as(YEARS), "‘70,444명’은 차이가 아닙니다."],

    ["전주시 학생은 2025년보다 3,655명 늘었습니다.", as(YEARS, LAST_YEAR), "‘3,655명’은 줄어든 수입니다."],
    ["전주시 학생은 2025년보다 4.9% 늘었습니다.", as(YEARS, LAST_YEAR_RATE), "‘4.9%’는 줄어든 비율입니다."],
    ["전주시 학생은 2022년 80,259명에서 2026년 70,444명으로 늘었습니다.", as(CHANGE), "‘70,444명’은 ‘80,259명’보다 줄어든 수입니다."],
    ["전주시 학생은 80,259명에서 늘어 70,444명이 되었습니다.", as(CHANGE), "‘70,444명’은 ‘80,259명’보다 줄어든 수입니다."],
    ["전주시 학생은 2022년보다 늘어 70,444명이 되었습니다.", as(CHANGE), "‘70,444명’은 ‘80,259명’보다 줄어든 수입니다."],
    ["전주시 학생은 70,444명으로 2022년보다 늘었습니다.", as(CHANGE), "‘70,444명’은 ‘80,259명’보다 줄어든 수입니다."],
    ["전주시 학생은 70,444명이고, 2022년보다 늘었습니다.", as(YEARS), "‘70,444명’은 ‘80,259명’보다 줄어든 수입니다."],
    ["학생이 늘어난 시군은 14곳입니다.", as(CHANGE), "‘14곳’은 줄어든 시군의 수입니다."],
    ["14개 시군에서 모두 학생이 늘었습니다.", as(CHANGE), "‘14개 시군’은 줄어든 시군의 수입니다."],
    ["전북보다 높은 시군은 4곳입니다.", as(SMALL), "‘4곳’은 낮은 시군의 수입니다."],
    ["익산시 학생이 군산시보다 667명 많습니다.", as(PUPILS, NEIGHBOURS), "‘667명’은 군산시가 익산시보다 많거나 높은 쪽의 차이입니다."],
    ["군산시 학생이 익산시보다 667명 적습니다.", as(PUPILS, NEIGHBOURS), "‘667명’은 군산시가 익산시보다 많거나 높은 쪽의 차이입니다."],
    ["익산시가 25,336명으로 군산시(26,003명)보다 많습니다.", as(PUPILS), "‘26,003명’은 ‘25,336명’보다 많거나 높습니다."],
    ["전주시의 소규모학교 비율은 5.4%로 전북 평균 41.3%보다 높습니다.", as(SMALL), "‘41.3%’는 ‘5.4%’보다 많거나 높습니다."],

    ["임실군은 학생 수 1위입니다.", as(PUPILS), "‘1위’는 적은 쪽에서 센 순위입니다."],
    ["전주시는 전북에서 학생이 14번째로 많습니다.", as(PUPILS), "‘14번째’는 적은 쪽에서 센 순위입니다."],
    ["전주초등학교는 전주시 초등학교 75곳 가운데 학생이 48번째로 적습니다.", as(JEONJU), "‘48번째’는 많은 쪽에서 센 순위입니다."],

    ["학생이 가장 적은 시군은 장수군으로 1,376명입니다.", as(PUPILS), "‘1,376명’은 가장 적거나 낮은 수가 아닙니다."],
    ["고창군이 72.5%로 14개 시군 가운데 가장 높습니다.", as(SMALL), "‘72.5%’는 가장 많거나 높은 수가 아닙니다."],
    ["학생이 가장 많이 줄어든 곳은 익산시로 4,113명입니다.", as(CHANGE), "‘4,113명’은 가장 많거나 높은 수가 아닙니다."],
    ["학생이 가장 많은 학교는 전주자연초등학교로 1,538명입니다.", as(LARGE), "‘1,538명’은 가장 많거나 높은 수가 아닙니다."],

    ["군산시의 고등학생은 11,572명입니다.", as(GUNSAN), "‘11,572명’은 초등학교의 숫자인데 고등학교 옆에 있습니다."],
    ["군산시 학생은 모두 11,572명입니다.", as(GUNSAN), "‘11,572명’은 초등학교의 숫자인데 그 말이 없습니다."],
    ["전북 학생은 9,056명입니다.", as(GRADES), "‘9,056명’은 초1의 숫자인데 그 말이 없습니다."],
    ["전주시 중학생은 30,788명입니다.", as(PRIMARY), "‘30,788명’은 초등학교의 숫자인데 중학교 옆에 있습니다."],
    ["전주시 중학교는 29곳입니다.", as(HIGH), "‘29곳’은 고등학교의 숫자인데 중학교 옆에 있습니다."],

    ["임실군 학생은 약 천 명입니다.", as(PUPILS), "‘천 명’ 대신 조회한 숫자를 쓰세요."],
    ["전주시 학생은 십만 명이 넘습니다.", as(PUPILS), "‘십만 명’ 대신 조회한 숫자를 쓰세요."],
    ["전북에는 학교가 백여 곳 있습니다.", as(PUPILS), "‘백여 곳’ 대신 조회한 숫자를 쓰세요."],
    ["전주시 학생은 칠만 명입니다.", as(PUPILS), "‘칠만 명’ 대신 조회한 숫자를 쓰세요."],
    ["소규모학교가 서른 곳 있습니다.", as(SMALL), "‘서른 곳’ 대신 조회한 숫자를 쓰세요."],

    ["올해 전북 학생은 165,958명입니다.", as(PUPILS), "‘올해’ 대신 연도를 쓰세요."],
    ["", as(PUPILS), "답이 비어 있습니다."],
    [`전주시 학생은 70,444명입니다. ${"가장 많은 곳입니다. ".repeat(50)}`, as(PUPILS), "답이 너무 깁니다. 세 문장 안으로 줄이세요."],
  ] as [string, Map<string, Lookup>, string, string?][])("is held back: %s", (answer, tables, problem, question) => expect(problems(answer, tables, question)[0]).toBe(problem));

  it("is told everything at once", () => {
    expect(problems("전주시는 26,003명, 군산시는 70,444명이고 임실군은 약 천 명입니다. 전주화정초등학교가 있습니다.", as(PUPILS))).toEqual([
      "전주화정초등학교는 조회한 자료에 없습니다.", "‘천 명’ 대신 조회한 숫자를 쓰세요.", "‘26,003명’은 군산시의 숫자인데 전주시 옆에 있습니다.", "‘70,444명’은 전주시의 숫자인데 군산시 옆에 있습니다.",
    ]);
  });

  it("knows what is counted, where two numbers are the same", () => {
    // Between 2022 and 2026 a 술산초 with two pupils less has two teachers more, or the other way round.
    const table = findSchool({ name: "술산초" }), change = (name: string) => table.rows.find((row) => row.name === name)!.cells.at(-1)!.text;
    const [pupils, others] = [change("학생"), table.rows.filter(({ name }) => name !== "학생").map(({ name }) => [name, change(name)])];
    expect([pupils, others.some(([, text]) => text === pupils.replace("−", "+"))]).toEqual(["−2명", true]);
    expect(problems("술산초등학교 학생은 15명으로, 2022년보다 2명 많습니다.", as(table))).toEqual(["‘2명’은 줄어든 수입니다."]);
  });

  it("never passes with a number that is in no table", () => {
    const missed: string[] = [];
    let tried = 0;
    for (const [answer, tables, question] of RIGHT) {
      for (const number of numbersIn(answer)) {
        if (["year", "month", "day", "span", "surveys", "grade"].includes(number.kind)) continue;
        const digits = number.text.replace(/\d(?=\D*$)/, (digit) => String((Number(digit) + 3) % 10));
        const there = [...tables.values()].some(({ title, notes, rows }) => numbersIn([title, ...notes, ...rows.flatMap(({ cells }) => cells.map((cell) => cell?.text ?? ""))].join(" | ")).some(({ text }) => text.replace(/^[+−]/, "") === digits));
        if (digits === number.text || there) continue;
        tried += 1;
        const wrong = answer.slice(0, number.from) + digits + answer.slice(number.to);
        if (!problems(wrong, tables, question).length) missed.push(wrong);
      }
    }
    expect(missed).toEqual([]);
    expect(tried).toBeGreaterThan(60);
  });

  it("never passes with the name of another 시군", () => {
    const missed: string[] = [];
    let tried = 0;
    for (const [answer, tables] of RIGHT.slice(0, 2).concat(RIGHT.slice(9, 12), RIGHT.slice(23, 25), RIGHT.slice(26, 27))) {
      for (const name of namesIn(answer).filter(({ text }) => /[시군]$/.test(text))) {
        for (const other of ["남원시", "진안군"]) {
          tried += 1;
          const wrong = answer.slice(0, name.from) + other + answer.slice(name.to);
          if (!problems(wrong, tables).length) missed.push(wrong);
        }
      }
    }
    expect([missed, tried > 20]).toEqual([[], true]);
  });
});

describe("the sentences of the app itself", () => {
  const swap = (text: string) => (/많습니다/.test(text) ? text.replace("많습니다", "적습니다") : text.replace("적습니다", "많습니다"));

  it("pass for every school, and fail the other way round", () => {
    const refused: string[] = [], missed: string[] = [];
    for (const slug of schoolSlugs()) {
      const { name, lead, region } = schoolSheet(slug)!, tables = as(findSchool({ name, region: region.name })), text = `${name}, ${lead.join(" ")}`;
      const [problem] = problems(text, tables);
      if (problem) refused.push(`${text} ${problem}`);
      if (swap(text) !== text && !problems(swap(text), tables).length) missed.push(swap(text));
    }
    expect([refused, missed]).toEqual([[], []]);
  });

  it("pass for every 시군, and fail the other way round", () => {
    for (const { code, name } of REGIONS) {
      const text = `${name}에는 ${regionSheet(code)!.lead.join(" ")}`;
      expect(problems(text, as(PUPILS, CHANGE)), text).toEqual([]);
      expect(problems(swap(text), as(PUPILS, CHANGE)), swap(text)).toHaveLength(1);
    }
  });
});

describe("plain sentences about every 시군", () => {
  const tried = { right: 0, wrong: 0 }, refused: string[] = [], missed: string[] = [];
  const say = (text: string, table: Lookup, right: boolean) => {
    const found = problems(text, as(table));
    tried[right ? "right" : "wrong"] += 1;
    if (right && found.length) refused.push(`${text} ${found.join(" ")}`);
    if (!right && !found.length) missed.push(text);
  };

  it("pass where they have the first of all, and fail with any other", () => {
    for (const indicator of INDICATOR_NAMES) {
      const table = compareRegions({ indicator }), rows = table.rows.slice(1).flatMap(({ name, cells: [cell] }) => (cell?.value === undefined ? [] : [{ name, value: cell.value, text: cell.text }]));
      const [most, least] = [Math.max, Math.min].map((of) => of(...rows.map(({ value }) => value)));
      for (const { name, value, text } of rows) {
        for (const [adjective, verb, end] of [["많은", "많습니다", most], ["적은", "적습니다", least]] as const) {
          say(`${josa(indicator, "이/가")} 가장 ${adjective} 곳은 ${josa(name, "으로/로")} ${text}입니다.`, table, value === end);
          say(`${josa(name, "이/가")} ${josa(text, "으로/로")} 14개 시군 가운데 가장 ${verb}.`, table, value === end);
        }
      }
    }
    expect([refused, missed, tried.right > 60, tried.wrong > 800]).toEqual([[], [], true, true]);
  });

  it("pass with the way it went, and fail the other way round", () => {
    for (const indicator of INDICATOR_NAMES) {
      const table = compareRegions({ indicator, since: 2022 });
      if (!table.columns[2].change) continue;
      for (const { name, cells: [then, now, moved] } of table.rows) {
        if (!then || !now || !moved?.value || then.text === now.text) continue;
        for (const [way, ended, joined] of [[1, "늘었습니다", "늘어"], [-1, "줄었습니다", "줄어"]] as const) {
          const right = Math.sign(moved.value) === way, about = `${name}의 ${josa(indicator, "은/는")}`;
          say(`${about} 2022년보다 ${moved.text.slice(1)} ${ended}.`, table, right);
          say(`${about} 2022년 ${then.text}에서 2026년 ${josa(now.text, "으로/로")} ${ended}.`, table, right);
          say(`${about} ${josa(now.text, "으로/로")} 2022년보다 ${ended}.`, table, right);
          say(`${about} 2022년보다 ${joined} ${now.text}입니다.`, table, right);
        }
      }
    }
    expect([refused, missed, tried.right > 600]).toEqual([[], [], true]);
  });
});

describe("the tables", () => {
  it("only hold numbers that can be read back", () => {
    const tables = [
      ...INDICATOR_NAMES.flatMap((indicator) => [compareRegions({ indicator }), compareRegions({ indicator, since: 2022 })]),
      JEONJU, LARGE, TINY, GRADES, GONE, WEE, YEARS, SHARE, closedSchools({ kind: "property_list" }),
      listSchools({ metric: "교원 1인당 학생", order: "largest_first" }), listSchools({ metric: "학생 변화율", order: "smallest_first" }), listSchools({ metric: "특수학급", order: "largest_first" }),
    ];
    for (const { title, rows } of tables) {
      for (const cell of rows.flatMap(({ cells }) => cells)) {
        if (cell?.value === undefined) continue;
        const [number, ...more] = numbersIn(cell.text);
        expect([more.length, number.text, number.kind !== "other"], `${title}: ${cell.text}`).toEqual([0, cell.text, true]);
        // The text is the value, rounded.
        expect(Math.abs((number.sign || 1) * number.value - cell.value), `${title}: ${cell.text}`).toBeLessThanOrEqual(0.5);
      }
    }
  });
});

describe("names in a sentence", () => {
  const names = (text: string) => namesIn(text).map(({ text: name, keys }) => [name, ...keys]);

  it("finds 시군, the province and schools, short or in full", () => {
    expect(names("전주와 전주시, 전북, 전북특별자치도에서 전주초등학교와 전주초, 전주초포초는")).toEqual([
      ["전주", "52110"], ["전주시", "52110"], ["전북", "52000"], ["전북특별자치도", "52000"], ["전주초등학교", "B000005959"], ["전주초", "B000005959"],
      ["전주초포초", BUNDLE.schools.schools.find(({ name }) => name === "전주초포초등학교")!.id],
    ]);
  });

  it("knows earlier names and closed schools", () => {
    expect(names("군산상업고등학교")).toEqual([["군산상업고등학교", BUNDLE.schools.schools.find(({ name }) => name === "군산상일고등학교")!.id]]);
    expect(names("어청도초등학교는")).toEqual([["어청도초등학교", HISTORY.closed.find(({ name }) => name === "어청도초등학교")!.id]]);
  });

  it("does not find a name inside another word", () => {
    expect(names("전주교육장, 북전주, 전주초대, 완주하는 고창고속버스 장수풍뎅이")).toEqual([["전주", "52110"]]);
  });
});
