import { describe, expect, it } from "vitest";

import type { Lookup } from "@/lib/ask/table";
import { carryOut, DEFINITIONS } from "@/lib/ask/tools";
import type { AskEvent } from "@/lib/ask/types";

const desk = () => {
  const events: AskEvent[] = [], tables = new Map<string, Lookup>();
  return { events, tables, emit: (event: AskEvent) => { events.push(event); } };
};
const command = (input: unknown) => { const at = desk(), result = carryOut(at, "show_on_map", input); return [at.events[0], result.text] as const; };

describe("the tools", () => {
  it("are described to Claude as plain data", () => {
    expect(DEFINITIONS.map(({ name }) => name)).toEqual(["compare_regions", "region_years", "list_schools", "find_school", "students_by_grade", "education_question", "closed_schools", "calculate", "show_on_map"]);
    for (const { name, description, input_schema, ...rest } of JSON.parse(JSON.stringify(DEFINITIONS))) {
      expect([typeof description, input_schema.type, rest], name).toEqual(["string", "object", { type: "custom" }]);
    }
    const compare = JSON.parse(JSON.stringify(DEFINITIONS[0])).input_schema;
    expect([compare.required, compare.properties.year.enum, compare.properties.indicator.enum.includes("학생수")]).toEqual([["indicator"], [2022, 2023, 2024, 2025, 2026], true]);
  });

  it("give Claude a table, and the visitor the same one", () => {
    const at = desk(), { text, failed } = carryOut(at, "compare_regions", { indicator: "학생수" });
    expect(failed).toBeUndefined();
    expect(text.split("\n").slice(0, 4)).toEqual(["[t1] 시군별 학생수, 2026년", "시군\t학생수\t순위\t전북 비중", "전북\t165,958명\t\t", "전주시\t70,444명\t1위\t42.4%"]);
    expect(at.events).toEqual([{ type: "table", table: expect.objectContaining({ id: "t1", title: "시군별 학생수, 2026년" }) }]);
    expect([...at.tables.keys()]).toEqual(["t1"]);
  });

  it("number the tables, and do not show the same one twice", () => {
    const at = desk();
    carryOut(at, "students_by_grade", {});
    carryOut(at, "find_school", { name: "전주초" });
    // Every table that goes back to Claude is paid for, so the same one goes only once.
    expect(carryOut(at, "students_by_grade", { region: "전북" })).toEqual({ text: "[t1] 전북 학년별 학생, 2022~2026년: 이미 찾은 표입니다." });
    expect([[...at.tables.keys()], at.events.length]).toEqual([["t1", "t2"], 2]);
  });

  it("calculate with the tables before", () => {
    const at = desk();
    carryOut(at, "compare_regions", { indicator: "학생수" });
    expect(carryOut(at, "calculate", { operation: "times", cells: [{ table: "t1", row: "전주시", column: "학생수" }, { table: "t1", row: "장수군", column: "학생수" }] }).text).toContain("51.2배");
  });

  it("say what was wrong, so that Claude can try again", () => {
    const at = desk();
    expect(carryOut(at, "find_school", { name: "없는학교" })).toEqual({ failed: true, text: expect.stringContaining("찾지 못했습니다") });
    expect(carryOut(at, "compare_regions", { indicator: "성적" })).toEqual({ failed: true, text: expect.stringContaining("indicator") });
    expect(carryOut(at, "forecast", {})).toEqual({ failed: true, text: "forecast라는 도구는 없습니다." });
    expect(at.events).toEqual([]);
  });

  it("stop before the page is full of tables", () => {
    const at = desk();
    for (const indicator of ["학생수", "학교수", "학급수", "교원수", "소규모학교 수", "소규모학교 비율", "특수학급 수", "학급당 학생수", "교원 1인당 학생수", "학교당 교실수"]) carryOut(at, "compare_regions", { indicator });
    expect(carryOut(at, "students_by_grade", {})).toEqual({ failed: true, text: "표가 이미 10개입니다. 지금까지 찾은 표로 답하세요." });
  });
});

describe("the map", () => {
  it("goes to an indicator, a place and a year", () => {
    expect(command({ show: "소규모학교 비율", region: "임실군", year: 2024 })).toEqual([
      { type: "map", command: { indicator: "small_school_share", region: "52750", year: 2024 }, says: "임실군, 소규모학교 비율, 2024년" }, "지도에 임실군, 소규모학교 비율, 2024년을 보여 주었습니다.",
    ]);
    expect(command({ region: "전북" })[0]).toEqual({ type: "map", command: { region: null }, says: "전북" });
    expect(command({ region: "전주시", compare_region: "군산시" })[0]).toEqual({ type: "map", command: { region: "52110", compareRegion: "52130" }, says: "전주시, 군산시와 비교" });
  });

  it("goes to an education question", () => {
    expect(command({ show: "AI 중점학교 수" })[0]).toEqual({ type: "map", command: { issue: "ai-education", issueMetric: "ai-focus-schools" }, says: "AI 중점학교 수" });
  });

  it("goes to a school by its name, short or in full", () => {
    expect(command({ school: "전주초" })[0]).toEqual({ type: "map", command: { school: "B000005959" }, says: "전주초등학교" });
    expect(command({ school: "부안초" })).toEqual([undefined, "‘부안초’는 부안초등학교와 고창부안초등학교 가운데 어느 곳인지 알 수 없습니다. 정식 이름을 넣으세요."]);
    expect(command({ school: "전주" })).toEqual([undefined, "‘전주’라는 학교는 없습니다. find_school로 찾은 정식 이름을 넣으세요."]);
  });

  it("has no other year for what is not counted every year", () => {
    expect(command({ show: "폐교 수(등재)", year: 2022 })).toEqual([
      { type: "map", command: { indicator: "closed_schools" }, says: "폐교 수(등재)" }, "지도에 폐교 수(등재)를 보여 주었습니다. 이 자료는 해마다 조사하지 않아 연도를 바꿀 수 없습니다.",
    ]);
  });

  it("needs somewhere to go", () => expect(command({})).toEqual([undefined, "show, region, school, year 가운데 하나는 넣으세요."]));
});
