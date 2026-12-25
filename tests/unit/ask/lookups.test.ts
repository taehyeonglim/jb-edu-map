import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { BUNDLE, GRADES, HISTORY } from "@/lib/ask/data";
import { calculate } from "@/lib/ask/lookups/calculate";
import { closedSchools, educationQuestion } from "@/lib/ask/lookups/questions";
import { compareRegions, regionYears, studentsByGrade } from "@/lib/ask/lookups/regions";
import { findSchool, listSchools } from "@/lib/ask/lookups/schools";
import { INDICATOR_NAMES, MAP_INDICATOR_NAMES, QUESTION_NAMES } from "@/lib/ask/lookups/words";
import type { Lookup } from "@/lib/ask/table";
import { PROVINCE_CODE, REGION_CODES } from "@/lib/geo/regions";
import { INDICATORS } from "@/lib/indicators/registry";
import type { SeriesFile } from "@/lib/indicators/types";
import { displayLabel } from "@/lib/stats";

/** A table as lines of text. */
const lines = ({ rows }: Lookup) => rows.map(({ name, cells }) => [name, ...cells.map((cell) => cell?.text ?? "-")].join(" "));
const row = (table: Lookup, name: string) => lines(table).find((line) => line.startsWith(`${name} `));
const names = ({ columns }: Lookup) => columns.map(({ name }) => name);

describe("시군 next to each other", () => {
  it("ranks them and says what part of the province each is", () => {
    const table = compareRegions({ indicator: "학생수" });
    expect([table.title, table.rowTitle, ...names(table)]).toEqual(["시군별 학생수, 2026년", "시군", "학생수", "순위", "전북 비중"]);
    expect(lines(table).slice(0, 4)).toEqual(["전북 165,958명 - -", "전주시 70,444명 1위 42.4%", "군산시 26,003명 2위 15.7%", "익산시 25,336명 3위 15.3%"]);
    expect(table.rows).toHaveLength(15);
    expect(table.source).toMatchObject({ date: "2026년 4월 1일 기준", url: "https://kess.kedi.re.kr/contents/dataset" });
  });

  it("puts a ratio next to that of the province, with what it means", () => {
    const table = compareRegions({ indicator: "소규모학교 비율", order: "largest_first" });
    expect(lines(table).slice(0, 3)).toEqual(["전북 41.3% - -", "임실군 80.0% 1위 +38.7%p", "고창군 72.5% 2위 +31.2%p"]);
    expect(row(table, "전주시")).toBe("전주시 5.4% 14위 −35.9%p");
    expect(table.notes).toEqual(["전북보다 높은 시군은 10곳, 낮은 시군은 4곳입니다.", expect.stringContaining("학생수 60명 이하")]);
  });

  it("sorts by what changed between two surveys, in people or in per cent", () => {
    const people = compareRegions({ indicator: "학생수", since: 2022, sort_by: "change", order: "smallest_first" });
    expect([people.title, ...names(people)]).toEqual(["시군별 학생수, 2022년과 2026년", "2022년", "2026년", "변화", "변화율"]);
    expect(lines(people).slice(0, 4)).toEqual([
      "전북 189,764명 165,958명 −23,806명 −12.5%", "전주시 80,259명 70,444명 −9,815명 −12.2%", "익산시 29,449명 25,336명 −4,113명 −14.0%", "군산시 29,461명 26,003명 −3,458명 −11.7%",
    ]);
    expect(people.notes).toEqual(["늘어난 시군은 0곳, 줄어든 시군은 14곳입니다."]);
    const rates = compareRegions({ indicator: "학생수", since: 2022, sort_by: "change_rate", order: "smallest_first" });
    expect(rates.rows.slice(1, 4).map(({ name, cells }) => `${name} ${cells[3]!.text}`)).toEqual(["장수군 −19.9%", "무주군 −19.8%", "정읍시 −14.8%"]);
    // A ratio changes in its own unit, and has no rate of change.
    const share = compareRegions({ indicator: "소규모학교 비율", since: 2022, sort_by: "change" });
    expect(names(share)).toEqual(["2022년", "2026년", "변화"]);
    expect(row(share, "전주시")).toBe("전주시 2.7% 5.4% +2.7%p");
  });

  it("looks at one kind of school or one grade alone", () => {
    const schools = compareRegions({ indicator: "학교수", only: "초등학교" });
    expect([schools.title, row(schools, "전주시")]).toEqual(["시군별 초등학교 학교수, 2026년", "전주시 75곳 1위 18.7%"]);
    const first = compareRegions({ indicator: "학생수", only: "초1", since: 2022, sort_by: "change" });
    expect([first.title, row(first, "전북"), row(first, "전주시")]).toEqual(["시군별 초1 학생수, 2022년과 2026년", "전북 14,047명 9,056명 −4,991명 −35.5%", "전주시 6,325명 3,980명 −2,345명 −37.1%"]);
    expect(() => compareRegions({ indicator: "면지역 학교 비율", only: "초등학교" })).toThrow("학교급으로 나눌 수 없습니다");
    expect(() => compareRegions({ indicator: "학교수", only: "초1" })).toThrow("학년으로 나눌 수 있는 것은 학생수뿐입니다");
  });

  it("does not make up years that were never surveyed", () => {
    const table = compareRegions({ indicator: "폐교 수(등재)", year: 2023 });
    expect([table.title, row(table, "군산시"), table.source.date]).toEqual(["시군별 폐교 수(등재), 2026년", "군산시 14곳 1위 23.7%", "2026년 7월 16일 기준"]);
    expect(table.notes[0]).toBe("해마다 조사한 자료가 없어 2026년 7월 16일 기준 값만 있습니다.");
  });

  it("has the published value in every cell, whatever is asked for", () => {
    const wrong: string[] = [];
    let seen = 0;
    for (const def of INDICATORS.filter(({ id }) => id !== "students_change_5y")) {
      const label = displayLabel(def, BUNDLE.series);
      const published = def.aggregate.kind === "external" ? null : JSON.parse(readFileSync(`public/data/series/${def.id}.json`, "utf8")) as SeriesFile;
      for (const year of published ? HISTORY.years : [2026]) {
        const table = compareRegions({ indicator: label, year });
        for (const { about, cells } of table.rows) {
          const value = published ? published.rows.find((one) => one.regionCode === about[0] && one.year === year)!.value : BUNDLE.indicators[def.id].rows.find((one) => one.regionCode === about[0])!.value;
          seen++;
          if (cells[0]?.value !== (value ?? undefined)) wrong.push(`${def.id} ${year} ${about[0]}: ${cells[0]?.value} for ${value}`);
        }
      }
    }
    expect(wrong).toEqual([]);
    expect(seen).toBe((14 * 5 + 3) * 15);
  });

  it("adds one kind of school up to what the survey says for it", () => {
    const levels = { elem: "초등학교", mid: "중학교", high: "고등학교", special: "특수학교" } as const;
    for (const [indicator, id] of [["학생수", "students_total"], ["학교수", "schools_total"], ["교원수", "teachers_total"]] as const) {
      for (const [level, only] of Object.entries(levels)) {
        const table = compareRegions({ indicator, only });
        for (const { about, cells } of table.rows)
          expect(cells[0]?.value, `${id} ${level} ${about}`).toBe(BUNDLE.indicators[id].rows.find((one) => one.regionCode === about[0] && one.level === level)!.value);
      }
    }
    for (const [index, year] of HISTORY.years.entries()) {
      const table = compareRegions({ indicator: "학생수", only: "중학교", year });
      for (const code of [PROVINCE_CODE, ...REGION_CODES])
        expect(table.rows.find(({ about }) => about[0] === code)!.cells[0]!.value).toBe(GRADES.regions[code].mid[index].reduce((sum, value) => sum + value));
    }
  });
});

describe("one 시군 or a few over the years", () => {
  it("has a line for every number asked for", () => {
    const table = regionYears({ regions: ["전주시"], indicators: ["학생수", "교원 1인당 학생수"] });
    expect([table.title, table.rowTitle, ...names(table)]).toEqual(["전주시 학생수와 교원 1인당 학생수, 2022~2026년", "지표", "2022년", "2023년", "2024년", "2025년", "2026년", "2022→2026 변화", "2022→2026 변화율"]);
    expect(lines(table)).toEqual(["학생수 80,259명 78,622명 76,763명 74,099명 70,444명 −9,815명 −12.2%", "교원 1인당 학생수 12.6명 12.3명 11.9명 11.6명 11.1명 −1.6명 -"]);
    expect(table.rows.every(({ about }) => about[0] === "52110")).toBe(true);
  });

  it("puts places next to each other", () => {
    const table = regionYears({ regions: ["무주군", "전북"], indicators: ["학생수"] });
    expect([table.title, table.rowTitle]).toEqual(["무주군과 전북 학생수, 2022~2026년", "시군"]);
    expect(lines(table)).toEqual(["무주군 1,899명 1,831명 1,780명 1,652명 1,523명 −376명 −19.8%", "전북 189,764명 184,736명 179,984명 174,003명 165,958명 −23,806명 −12.5%"]);
    expect(regionYears({ regions: ["무주군", "전북"], indicators: ["학생수", "학교수"] }).rows.map(({ name }) => name)).toEqual(["무주군 학생수", "무주군 학교수", "전북 학생수", "전북 학교수"]);
  });

  it("leaves the years empty that a number was not surveyed in", () => {
    const table = regionYears({ regions: ["군산시"], indicators: ["학생수", "폐교 수(등재)"] });
    expect(lines(table)[1]).toBe("폐교 수(등재) - - - - 14곳 - -");
    expect(table.notes).toContain("폐교 수(등재)는 2026년 7월 16일 기준 값만 있습니다.");
  });
});

describe("schools in a row", () => {
  it("lists the largest", () => {
    const table = listSchools({ metric: "학생", order: "largest_first", limit: 3 });
    expect([table.title, table.rowTitle, ...names(table)]).toEqual(["전북 학교 가운데 학생이 많은 순서, 2026년", "학교", "지역", "학생"]);
    expect(lines(table)).toEqual(["군산금빛초등학교 군산시 1,607명", "전주자연초등학교 전주시 1,538명", "전주화정초등학교 전주시 1,494명"]);
    expect(table.rows[2].about).toEqual(["B000026489"]);
    expect(table.notes).toEqual(["조건에 맞는 학교는 751곳이고, 학생은 모두 165,918명입니다.", "본교만 세고 분교장은 뺐습니다."]);
  });

  it("counts all that fit, not only the ones it lists", () => {
    const small = listSchools({ metric: "학생", order: "smallest_first", at_most: 60, limit: 5 });
    expect(small.title).toBe("전북 학교 가운데 학생 60명 이하, 적은 순서, 2026년");
    expect(small.notes[0]).toBe("조건에 맞는 학교는 310곳이고, 학생은 모두 7,828명입니다.");
    expect(lines(small)[0]).toBe("위도고등학교 부안군 0명");
    const jeonju = listSchools({ metric: "학생", order: "smallest_first", region: "전주시", level: "초등학교", limit: 2 });
    expect([jeonju.title, ...names(jeonju)]).toEqual(["전주시 초등학교 가운데 학생이 적은 순서, 2026년", "학생"]);
    expect([...lines(jeonju), jeonju.notes[0]]).toEqual(["전주미산초등학교 23명", "전주대성초등학교 33명", "조건에 맞는 학교는 75곳이고, 학생은 모두 30,788명입니다."]);
  });

  it("takes the whole province as a place like any other", () => {
    const search = { metric: "학생", order: "largest_first", limit: 3 } as const;
    expect(listSchools({ ...search, region: "전북" })).toEqual(listSchools(search));
  });

  it("finds the schools that changed most, among those in both surveys", () => {
    const fell = listSchools({ metric: "학생 변화", order: "smallest_first", limit: 2 });
    expect([fell.title, ...names(fell)]).toEqual(["전북 학교 가운데 학생이 많이 줄어든 순서, 2022년과 2026년", "지역", "2022년", "2026년", "변화", "변화율"]);
    expect(lines(fell)).toEqual(["군산미장초등학교 군산시 1,168명 663명 −505명 −43.2%", "전주온빛초등학교 전주시 1,683명 1,238명 −445명 −26.4%"]);
    expect(fell.notes).toEqual(["조건에 맞는 학교는 750곳입니다.", "두 조사에 모두 있는 본교만 견주었습니다."]);
    expect(lines(listSchools({ metric: "학생 변화", order: "largest_first", limit: 1 }))).toEqual(["전라중학교 전주시 99명 908명 +809명 +817.2%"]);
  });

  it("shows other numbers next to the pupils, and a school under the name it had", () => {
    const table = listSchools({ metric: "학급당 학생", order: "largest_first", limit: 1 });
    expect(names(table)).toEqual(["지역", "학급당 학생", "학생"]);
    expect(lines(table)[0]).toMatch(/^\S+학교 \S+[시군] \d\d\.\d명 [\d,]+명$/);
    const past = listSchools({ metric: "학생", order: "largest_first", region: "순창군", level: "중학교", year: 2022, limit: 20 });
    expect(past.rows.map(({ name }) => name)).toContain("순창여자중학교");
    expect(past.title).toContain("2022년");
  });
});

describe("one school", () => {
  it("is found by its name, a short form or an earlier name", () => {
    for (const [name, id] of [["전주초등학교", "B000005959"], ["전주초", "B000005959"], [" 전주 초등학교 ", "B000005959"], ["오수고등학교", "B000012927"], ["어청도초등학교", "closed:eocheongdo"]] as const) {
      const table = findSchool({ name });
      if (name === "오수고등학교") expect(table.title).toBe("전북펫고등학교, 2022~2026년");
      else expect(table.rows[0].about, name).toEqual([id]);
    }
  });

  it("tells its five surveys, its place among its peers and what else is known", () => {
    const table = findSchool({ name: "전주초등학교" });
    expect([table.title, table.rowTitle, ...names(table)]).toEqual(["전주초등학교, 2022~2026년", "항목", "2022년", "2023년", "2024년", "2025년", "2026년", "2022→2026 변화"]);
    expect(lines(table)[0]).toBe("학생 217명 260명 270명 257명 228명 +11명");
    expect(table.rows.map((line) => line.name)).toEqual(["학생", "신입생", "학급", "학급당 학생", "교원", "교원 1인당 학생", "특수학급"]);
    expect(table.notes).toEqual(["전주시에 있는 초등학교입니다.", "전주시 초등학교 75곳 가운데 학생 수 48위입니다. 가운데 값은 305명입니다."]);
  });

  it("does not guess between schools", () => {
    const many = findSchool({ name: "전주" });
    expect([many.title, many.rows.length, many.notes]).toEqual(["이름에 ‘전주’가 들어가는 학교", 8, ["모두 152곳 가운데 8곳입니다."]]);
    expect(many.hint).toContain("어느 학교");
    // One that fits is the one.
    expect(findSchool({ name: "중앙초", region: "군산시" }).title).toBe("군산중앙초등학교, 2022~2026년");
    expect(() => findSchool({ name: "없는학교이름" })).toThrow("찾지 못했습니다");
    // The earlier name of 고창부안초 as well. Its present name in full means the one that still has it.
    expect(findSchool({ name: "부안초" }).rows.map(({ name }) => name).sort()).toEqual(["고창부안초등학교", "부안초등학교"]);
    expect(findSchool({ name: "부안초등학교" }).title).toBe("부안초등학교, 2022~2026년");
    expect(findSchool({ name: "부안초등학교", region: "고창군" }).title).toBe("고창부안초등학교, 2022~2026년");
  });

  it("is looked for everywhere when the place is the whole province", () => {
    expect(findSchool({ name: "전주초", region: "전북" }).title).toBe("전주초등학교, 2022~2026년");
  });

  it("keeps the number of children with special needs of one school to itself", () => {
    expect(JSON.stringify(findSchool({ name: "전주초" }))).not.toMatch(/특수학급 학생|특수교육대상/);
    expect(lines(findSchool({ name: "전북맹아학교" })).join()).not.toContain("특수학급");
  });

  it("says when a school has closed", () => {
    const table = findSchool({ name: "어청도초" });
    expect(table.notes).toEqual(expect.arrayContaining(["군산시에 있던 초등학교입니다.", expect.stringMatching(/^202\d년 조사부터 폐교입니다\.$/)]));
  });
});

describe("pupils by grade", () => {
  it("has every grade, the sums and the special schools apart", () => {
    const table = studentsByGrade({});
    expect([table.title, table.rowTitle]).toEqual(["전북 학년별 학생, 2022~2026년", "학년"]);
    expect(lines(table)[0]).toBe("초1 14,047명 12,572명 11,182명 9,901명 9,056명 −4,991명 −35.5%");
    expect(table.rows.map(({ name }) => name)).toEqual(["초1", "초2", "초3", "초4", "초5", "초6", "초등학교", "중1", "중2", "중3", "중학교", "고1", "고2", "고3", "고등학교", "특수학교", "모두"]);
    expect(row(table, "특수학교")).toBe("특수학교 1,125명 1,120명 1,189명 1,240명 1,321명 +196명 +17.4%");
    expect(row(table, "모두")).toBe("모두 189,764명 184,736명 179,984명 174,003명 165,958명 −23,806명 −12.5%");
    expect(table.notes).toEqual(["특수학교 학생은 학년 자료가 없어 따로 적었습니다."]);
    expect(row(studentsByGrade({ region: "전주시" }), "고3")).toBe("고3 6,985명 6,426명 6,418명 6,975명 6,499명 −486명 −7.0%");
  });
});

describe("the education questions", () => {
  it("counts by 시군 as the map does", () => {
    const table = educationQuestion({ about: "AI 중점학교 수" });
    expect([table.title, table.source.date]).toEqual(["시군별 AI 중점학교 수", "2026년 5월 22일 기준"]);
    expect(lines(table).slice(0, 3)).toEqual(["전북 81개교", "전주시 29개교", "익산시 11개교"]);
    expect(table.notes).toEqual([expect.stringContaining("공식 명단의 AI 중점학교 81개교")]);
  });

  it("never turns a missing list into a zero", () => {
    const table = educationQuestion({ about: "지역아동센터 수" });
    expect([row(table, "익산시"), row(table, "전주시")]).toEqual(["익산시 47곳", "전주시 자료 없음"]);
    expect(() => educationQuestion({ about: "지역아동센터 수", region: "전주시" })).toThrow("0이 아니라");
  });

  it("names the places of a 시군", () => {
    const wee = educationQuestion({ about: "지역 Wee센터 수", region: "전주시" });
    expect([wee.title, ...names(wee)]).toEqual(["전주시 지역 Wee센터", "주소", "전화"]);
    expect(lines(wee)[0]).toBe("전주(덕진) Wee센터 전주시 덕진구 진북1길 11 진북초등학교 후관 1층 063-253-9214");
    expect(wee.notes[0]).toBe("모두 2곳입니다.");
    const ai = educationQuestion({ about: "AI 중점학교 수", region: "군산시" });
    expect(ai.rows).toHaveLength(9);
    expect(ai.rows[0].about[0]).toMatch(/^(B|kedi:)/);
    const librarians = educationQuestion({ about: "사서교사 배치 학교 수", region: "완주군" });
    expect([librarians.title, ...names(librarians), librarians.rows.length]).toEqual(["완주군 사서교사 배치 학교", "학생", 5]);
    // A list that has nothing but the name says nothing else.
    expect(names(educationQuestion({ about: "기초학력지원센터 수", region: "완주군" }))).toEqual([]);
    expect(educationQuestion({ about: "거점형 돌봄 시범기관 수", region: "완주군" }).notes[0]).toBe("모두 0곳입니다.");
  });

  it("answers with the whole comparison where there are no places to name", () => {
    for (const about of ["인구감소지역 지정", "일반학교 특수학급 수", "미활용 폐교 비율", "지역별 진로진학 상담 제공"]) {
      const table = educationQuestion({ about, region: "완주군" });
      expect([table.rowTitle, row(table, "완주군") !== undefined], about).toEqual(["시군", true]);
    }
    expect(educationQuestion({ about: "지역별 진로진학 상담 제공" }).title).toBe("지역별 진로진학 상담 제공");
  });

  it("says which 시군 are losing people, in the words of the law", () => {
    const table = educationQuestion({ about: "인구감소지역 지정" });
    expect(lines(table).filter((line) => line.endsWith(" 인구감소지역"))).toHaveLength(10);
    expect(table.notes[0]).toBe("인구감소지역 10곳 · 관심지역 1곳");
    expect(table.source.date).toBe("2026년 9월 22일 확인");
  });
});

describe("schools that closed", () => {
  it("tells those gone since the first survey from the property list", () => {
    const gone = closedSchools({ kind: "gone_since_first_survey" });
    expect([gone.title, gone.rows.length, ...names(gone)]).toEqual(["2022년 조사 뒤 폐교한 학교", 28, "지역", "폐교로 나온 조사", "마지막 학생"]);
    expect(gone.notes.slice(0, 2)).toEqual(["모두 28곳이고, 이 가운데 분교장이 3곳입니다.", "군산시 9곳, 부안군 6곳, 김제시 4곳, 무주군 3곳, 남원시 2곳, 임실군 2곳, 정읍시 1곳, 고창군 1곳입니다."]);
    const property = closedSchools({ kind: "property_list", region: "부안군" });
    expect([property.title, property.rows.length, property.source.date]).toEqual(["부안군 폐교재산", 14, "2026년 7월 16일 기준"]);
    expect(property.notes[0]).toBe("모두 14건이고, 미활용 8건, 자체활용 6건입니다.");
    expect(closedSchools({ kind: "gone_since_first_survey", region: "전주시" }).notes).toEqual(["모두 0곳입니다."]);
  });
});

it("has one word for everything, so that a word can only mean one thing", () => {
  const all = [...MAP_INDICATOR_NAMES, ...QUESTION_NAMES];
  expect(new Set(all).size).toBe(all.length);
  expect([INDICATOR_NAMES.length, MAP_INDICATOR_NAMES.length, QUESTION_NAMES.length]).toEqual([17, 18, 14]);
  // The change since the first survey is a column of the comparison, which says the years.
  expect(MAP_INDICATOR_NAMES.filter((name) => !INDICATOR_NAMES.includes(name))).toEqual(["학생수 2022→2026 증감률"]);
});

it("says from which day the numbers are", () => {
  expect(compareRegions({ indicator: "학생수", year: 2023 }).source.date).toBe("2023년 4월 1일 기준");
  expect(compareRegions({ indicator: "학생수", since: 2022 }).source.date).toBe("2022년과 2026년 4월 1일 기준");
  expect(studentsByGrade({}).source.date).toBe("2022~2026년 4월 1일 기준");
  expect(findSchool({ name: "전주초" }).source.date).toBe("2022~2026년 4월 1일 기준");
});

describe("arithmetic", () => {
  const tables = new Map([["t1", compareRegions({ indicator: "학생수" })], ["t2", compareRegions({ indicator: "소규모학교 비율" })], ["t3", compareRegions({ indicator: "학교수" })], ["t4", studentsByGrade({})]]);
  const cell = (table: string, name: string, column: string) => ({ table, row: name, column });
  const of = (operation: Parameters<typeof calculate>[0]["operation"], ...cells: ReturnType<typeof cell>[]) => calculate({ operation, cells }, tables);

  it("works on the cells of earlier tables and shows how", () => {
    const sum = of("sum", cell("t1", "전주시", "학생수"), cell("t1", "군산시", "학생수"), cell("t1", "익산시", "학생수"));
    expect([sum.title, ...lines(sum)]).toEqual(["계산", "전주시 70,444명 + 군산시 26,003명 + 익산시 25,336명 121,783명"]);
    expect(sum.rows[0].about).toEqual(["52110", "52130", "52140"]);
    expect(lines(of("difference", cell("t1", "전주시", "학생수"), cell("t1", "군산시", "학생수")))).toEqual(["전주시 70,444명 − 군산시 26,003명 +44,441명"]);
    expect(lines(of("times", cell("t1", "전주시", "학생수"), cell("t1", "군산시", "학생수")))).toEqual(["전주시 70,444명 ÷ 군산시 26,003명 2.7배"]);
    expect(lines(of("share", cell("t4", "초1", "2026년"), cell("t4", "고3", "2026년")))).toEqual(["초1 9,056명 ÷ 고3 15,616명 58.0%"]);
    expect(lines(of("change_rate", cell("t4", "초1", "2026년"), cell("t4", "초1", "2023년")))).toEqual(["초1 12,572명에서 9,056명으로 −28.0%"]);
    expect(lines(of("per", cell("t1", "전북", "학생수"), cell("t3", "전북", "학교수")))).toEqual(["전북 165,958명 ÷ 전북 751곳 221.0명"]);
  });

  it("refuses what would mean nothing", () => {
    expect(() => of("sum", cell("t2", "전주시", "소규모학교 비율"), cell("t2", "군산시", "소규모학교 비율"))).toThrow("비율은 더할 수 없습니다");
    expect(() => of("difference", cell("t1", "전주시", "학생수"), cell("t3", "전주시", "학교수"))).toThrow("단위가 다릅니다");
    expect(() => of("sum", cell("t9", "전주시", "학생수"), cell("t1", "군산시", "학생수"))).toThrow("t9 표가 없습니다");
    expect(() => of("sum", cell("t1", "전주", "학생수"), cell("t1", "군산시", "학생수"))).toThrow("전북, 전주시");
    expect(() => of("sum", cell("t1", "전주시", "학생수"))).toThrow("둘 이상");
    expect(lines(of("difference", cell("t2", "전주시", "소규모학교 비율"), cell("t2", "군산시", "소규모학교 비율")))).toEqual(["전주시 5.4% − 군산시 23.5% −18.1%p"]);
  });
});
