import { describe, expect, it } from "vitest";

import { numbersIn } from "@/lib/ask/numbers";

/** "42.4 percent" for every number that is read in the text. */
const read = (text: string) => numbersIn(text).map(({ value, kind, sign }) => `${sign < 0 ? "-" : sign > 0 ? "+" : ""}${value} ${kind}`);
const spans = (text: string) => numbersIn(text).map((number) => number.text);

describe("numbers in a sentence", () => {
  it.each([
    ["전주시 학생은 70,444명입니다.", ["70444 people"]],
    ["전북의 42.4%입니다.", ["42.4 percent"]],
    ["전북보다 38.7%p 높고 3.1%포인트 낮습니다.", ["38.7 points", "3.1 points"]],
    ["80퍼센트", ["80 percent"]],
    ["2.7배입니다.", ["2.7 times"]],
    ["36학급, 5개 학급", ["36 classes", "5 classes"]],
    ["학급은 36개입니다.", ["36 things"]],
    ["310곳, 11개교, 59건, 14개 시군, 14개 시·군, 5개 학교, 두 학교", ["310 places", "11 places", "59 places", "14 places", "14 places", "5 places", "2 places"]],
    ["1인당 85㎡이고 23.4실입니다.", ["85 area", "23.4 rooms"]],
    ["1위와 48번째, 3등입니다.", ["1 rank", "48 rank", "3 rank"]],
    ["70,444", ["70444 bare"]],
  ])("reads %s", (text, expected) => expect(read(text)).toEqual(expected));

  it("keeps the unit with the number, so that both can be pressed", () => {
    expect(spans("전주시 학생은 70,444명으로 전북의 42.4%이고 1위입니다.")).toEqual(["70,444명", "42.4%", "1위"]);
    expect(spans("14개 시군 가운데 두 번째로 많은 16만 5,958명")).toEqual(["14개 시군", "두 번째", "16만 5,958명"]);
  });

  it("knows 만 and 천", () => {
    expect(read("16만 5,958명, 7만 명, 1만4,047명, 5천 명, 16만 6천 명")).toEqual(["165958 people", "70000 people", "14047 people", "5000 people", "166000 people"]);
  });

  it("knows numbers that are spelled out, where something is counted", () => {
    expect(read("세 곳, 두 번째, 첫 번째, 둘째로, 열네 곳, 스무 명, 네 배, 열두 개 학교")).toEqual(["3 places", "2 rank", "1 rank", "2 rank", "14 places", "20 people", "4 times", "12 places"]);
    expect(read("한 명도 없는 학교, 한 곳도 없습니다")).toEqual(["0 people", "0 places"]);
    expect(read("한편 두루 살펴보면 세로로 네모난 열띤 한 해의 다섯 가지")).toEqual(["1 span"]);
  });

  it("leaves out what does not count anything", () => {
    expect(read("교원 1인당 학생, 학급당 학생, 한 학급당, 학생 1명당, 한 명당, 학교 한 곳당, 한 곳씩")).toEqual([]);
  });

  it("takes a sign only where it is one", () => {
    expect(read("−12.2%, -5명, +11명, (−189명)")).toEqual(["-12.2 percent", "-5 people", "+11 people", "-189 people"]);
    expect(read("2022-2026년, 10-20명")).toEqual(["2022 year", "2026 year", "10 people", "20 people"]);
  });

  it("knows years, days and lengths of time apart", () => {
    expect(read("2022년보다, 2026년 4월 1일, 2022~2026년, 2022→2026, 2026학년도")).toEqual(["2022 year", "2026 year", "4 month", "1 day", "2022 year", "2026 year", "2022 year", "2026 year", "2026 year"]);
    expect(read("4년 동안, 최근 10년, 5년치, 5개년, 두 해")).toEqual(["4 span", "10 span", "5 surveys", "5 surveys", "2 span"]);
    // Pupils can number 2,022 as well.
    expect(read("학생 2,022명, 2022명")).toEqual(["2022 people", "2022 people"]);
  });

  it("knows grades, which are names and no counts", () => {
    expect(read("초1은 9,056명, 초등학교 1학년, 고3, 고등학교 3학년, 1학년")).toEqual(["1 grade", "9056 people", "1 grade", "3 grade", "3 grade", "1 grade"]);
    expect(numbersIn("초1, 초등학교 1학년, 중학생 2학년, 고3, 1학년").map(({ grade }) => grade)).toEqual(["초1", "초1", "중2", "고3", undefined]);
  });

  it("does not mistake an unknown unit for none", () => {
    expect(numbersIn("5킬로미터, 3시, 2학기").map(({ kind, unit }) => [kind, unit])).toEqual([["other", "킬로미터"], ["other", "시"], ["other", "학기"]]);
    expect(read("70,444입니다. 70,444로, 70,444이고, 70,444에서")).toEqual(["70444 bare", "70444 bare", "70444 bare", "70444 bare"]);
  });

  it("marks what is only about right", () => {
    expect(numbersIn("300여 곳, 300곳").map(({ about }) => !!about)).toEqual([true, false]);
  });
});
