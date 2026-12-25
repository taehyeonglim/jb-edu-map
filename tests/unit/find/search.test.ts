import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";

import type { DataBundle } from "@/lib/data/types";
import { loadBundle } from "@/lib/data/load";
import { findItems, type FindItem } from "@/lib/find/items";
import { fits } from "@/lib/find/match";
import { search } from "@/lib/find/search";
import type { SchoolHistoryFile } from "@/lib/history/types";

describe("fits", () => {
  it.each([
    ["전주초", "전주초등학교", "a name being typed"],
    ["전줓", "전주초등학교", "the first key of the next syllable lands under the last one"],
    ["전줓ㄷ", "전주초등학교", "the same with more first consonants after it"],
    ["전ㅈㅊㄷ", "전주초등학교", "syllables and first consonants mixed"],
    ["ㅈㅈㅊㄷ", "전주초등학교", "first consonants only"],
    ["ㄳㅊ", "군산초등학교", "two consonants that the keyboard joined"],
    ["주초", "전주초등학교", "a part of the name"],
    ["전주초".normalize("NFD"), "전주초등학교", "letters in pieces, as macOS file names have them"],
    ["ai", "AI 교육환경", "Latin letters whatever their case"],
    ["학생수", "학급당 학생수", "a word after a space"],
  ])("%s finds %s: %s", (typed, text) => expect(fits(typed, text)).not.toBeNull());

  it.each([["초전", "전주초등학교"], ["ㅈㅊㅈ", "전주초등학교"], ["전저", "전주초등학교"], ["전주중", "전주초등학교"], ["", "전주초등학교"]])(
    "%s does not find %s", (typed, text) => expect(fits(typed, text)).toBeNull());

  it("prefers the start of a name to its middle, and whole syllables to single consonants", () => {
    const order = [fits("전주초등학교", "전주초등학교"), fits("전주", "전주초등학교"), fits("ㅈㅈ", "전주초등학교"), fits("초등", "전주초등학교"), fits("ㅊㄷ", "전주초등학교")];
    expect(order).toEqual([...order].sort((a, b) => a! - b!));
    expect(new Set(order).size).toBe(order.length);
  });
});

describe("search", () => {
  let bundle: DataBundle, items: FindItem[];
  beforeAll(async () => {
    bundle = await loadBundle(async (url) => new Response(readFileSync(`public${url}`, "utf8")));
    items = findItems(bundle, JSON.parse(readFileSync("public/data/school-history.json", "utf8")) as SchoolHistoryFile);
  });
  const found = (query: string, kind?: FindItem["kind"]) => search(items, query).filter((group) => !kind || group.kind === kind).flatMap((group) => group.items.map((item) => item.name));
  const kinds = (query: string) => search(items, query).map((group) => group.kind);

  it("knows every school, 시군, metric and education question", () => {
    const count = (kind: FindItem["kind"]) => items.filter((item) => item.kind === kind).length;
    expect(count("school")).toBe(753 + 28);
    expect(count("region")).toBe(14);
    expect(count("indicator")).toBe(18);
    expect(new Set(items.map((item) => item.id)).size).toBe(items.length);
  });

  it("finds a school by first consonants, by name and with the wrong keyboard", () => {
    expect(found("ㅈㅈㅊㄷ", "school")).toContain("전주초등학교");
    expect(found("전주초등")[0]).toBe("전주초등학교");
    expect(found("wjswnchemd")[0]).toBe("전주초등학교");
  });

  it("finds a school by the short name people use", () => {
    expect(found("전주여고")[0]).toBe("전주여자고등학교");
    expect(found("ㅈㅈㅇㄱ", "school")).toContain("전주여자고등학교");
    expect(found("전주여상")[0]).toBe("전주여자상업고등학교");
    expect(found("사대부고")).toEqual(expect.arrayContaining(["전북대학교사범대학부설고등학교", "전주대학교사범대학부설고등학교"]));
    expect(found("교대부초")[0]).toBe("전주교육대학교전주부설초등학교");
  });

  it("asks every word to fit, in the name or in the place", () => {
    const middle = search(items, "군산 중학교").find((group) => group.kind === "school")!;
    expect(middle.items.length).toBeGreaterThan(3);
    for (const item of middle.items) {
      expect(item.name).toContain("중학교");
      expect(item.name + item.detail).toContain("군산");
    }
    expect(search(items, "군산 중학교 전주")).toEqual([]);
  });

  it("finds a renamed school by its former name, and says so", () => {
    const [first] = search(items, "전주상업정보고")[0].items;
    expect(first.command).toEqual({ school: "B000011623" });
    expect(first.detail).toContain("옛 이름 전주상업정보고등학교");
  });

  it("finds a closed school, and says so", () => {
    const [first] = search(items, "선유도중")[0].items;
    expect(first.command).toEqual({ school: "closed:seonyudo-mid" });
    expect(first.detail).toContain("2026년 조사부터 폐교");
  });

  it("puts the kind that fits best first", () => {
    expect(kinds("전주")[0]).toBe("region");
    expect(found("학생수")[0]).toBe("학생수");
    expect(found("폐교 활용")[0]).toBe("폐교 활용 현황");
    expect(found("작은학교", "issue")).toContain("지역소멸과 작은학교");
    expect(found("도서관")).toContain("독서 환경");
    expect(kinds("전주초등학교")[0]).toBe("school");
  });

  it("carries the command that goes there", () => {
    expect(search(items, "군산시")[0].items[0].command).toEqual({ region: "52130" });
    expect(search(items, "교원 1인당")[0].items[0].command).toEqual({ indicator: "students_per_teacher" });
    expect(search(items, "사서교사")[0].items[0].command).toEqual({ issue: "reading", issueMetric: "librarian-schools" });
  });

  it("shows a few of many and says how many more there are", () => {
    const [group] = search(items, "초등학교");
    expect(group.kind).toBe("school");
    expect(group.items.length).toBeLessThanOrEqual(8);
    expect(group.items.length + group.more).toBeGreaterThan(400);
  });

  it("finds nothing for an empty box or an unknown name", () => {
    expect(search(items, "  ")).toEqual([]);
    expect(search(items, "호그와트")).toEqual([]);
  });

  it("still knows the open schools while the yearly file is on its way", () => {
    const early = findItems(bundle, null);
    expect(early.filter((item) => item.kind === "school")).toHaveLength(753);
    expect(search(early, "전주초등")[0].items[0].name).toBe("전주초등학교");
  });
});
