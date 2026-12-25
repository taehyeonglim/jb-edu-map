import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import type { SchoolHistoryFile } from "@/lib/history/types";
import type { SchoolsFile } from "@/lib/schools/types";
import { schoolIdFrom, schoolPath } from "@/lib/sheet/paths";
import { schoolSheet, schoolSlugs } from "@/lib/sheet/school";
import { nameWords } from "@/lib/sheet/wording";

const { schools } = JSON.parse(readFileSync("public/data/schools.json", "utf8")) as SchoolsFile;
const history = JSON.parse(readFileSync("public/data/school-history.json", "utf8")) as SchoolHistoryFile;
const sheet = (id: string) => schoolSheet(schoolPath(id).split("/").pop()!)!;
const JEONJU = "B000005959";

describe("addresses", () => {
  it("has a page for every school, those that are gone included, and none for anything else", () => {
    const ids = [...schools, ...history.closed].map(({ id }) => id);
    expect(new Set(schoolSlugs()).size).toBe(ids.length);
    for (const id of ids) {
      const slug = schoolPath(id).split("/").pop()!;
      // A colon in a path is rewritten or refused by some hosts and tools.
      expect(slug).toMatch(/^[A-Za-z0-9-]+$/);
      expect(schoolIdFrom(slug)).toBe(id);
      expect(schoolSlugs()).toContain(slug);
      expect(schoolSheet(slug)?.id).toBe(id);
    }
    for (const slug of ["", "nowhere", "B000", "closed-nowhere", encodeURIComponent("closed:geumam-gunsan"), "constructor", "__proto__"]) expect(schoolSheet(slug)).toBeNull();
  });
});

describe("what a school page says first", () => {
  it.each([
    [JEONJU, "학생 228명이 다닙니다.", "2022년보다 11명 많습니다."],
    ["B000026489", "학생 1,494명이 다닙니다.", "2022년보다 189명 적습니다."],
    // Not open in 2022.
    ["kedi:450063186", "학생 16명이 다닙니다.", "2026년 조사부터 있는 학교입니다."],
    ["B000013061", "2026년 4월 1일에는 학생이 없었습니다.", "2022년에는 4명이었습니다."],
    ["closed:geumam-gunsan", "2025년 조사부터 폐교입니다.", "2024년에는 학생 14명이 다녔습니다."],
  ])("%s: %s %s", (id, ...lead) => {
    expect(sheet(id).lead).toEqual(lead);
  });

  it("says nothing changed where nothing changed", () => {
    const [id] = Object.entries(history.schools).find(([, { students }]) => students[0] && students[0] === students[4])!;
    expect(sheet(id).lead[1]).toBe("2022년과 같습니다.");
  });

  it("names the place and the kind of school", () => {
    expect(sheet(JEONJU)).toMatchObject({ name: "전주초등학교", kind: "초등학교", region: { code: "52110", name: "전주시" }, open: true, notes: [] });
    // The number of 소규모학교 leaves out branch schools, however small they are.
    expect(sheet("B000022891")).toMatchObject({ kind: "초등학교 분교장", notes: [] });
    const small = schools.find((school) => school.small && !school.branch && !history.schools[school.id].formerNames && !history.schools[school.id].formerSites)!;
    expect(sheet(small.id).notes).toEqual(["소규모학교(학생 60명 이하)"]);
    expect(sheet("closed:geumam-gunsan")).toMatchObject({ open: false, notes: ["위치는 서수면 중심으로 어림했습니다."] });
  });

  it("keeps former names and places", () => {
    expect(sheet("B000011631").notes).toEqual(["옛 이름은 학산고등학교입니다(2023년까지)."]);
    expect(sheet("B000026490").notes).toEqual(["2023년까지는 다른 곳(덕진동)에 있었습니다."]);
    // This one went away and came back: in 2022 it stood where it stands now.
    expect(sheet("B000030828").notes).toEqual(["2023~2024년에는 다른 곳(해신동)에 있었습니다."]);
  });
});

describe("the numbers of a school", () => {
  it("shows five surveys side by side", () => {
    const { years, students, rows } = sheet(JEONJU);
    expect(years).toEqual([2022, 2023, 2024, 2025, 2026]);
    expect(students).toEqual([217, 260, 270, 257, 228]);
    expect(rows.map(({ label, values }) => [label, ...values])).toEqual([
      ["신입생", "41명", "42명", "41명", "31명", "32명"],
      ["학급", "14개", "14개", "15개", "13개", "13개"],
      ["학급당 학생", "15.5명", "18.6명", "18.0명", "19.8명", "17.5명"],
      ["교원", "24명", "22명", "23명", "22명", "23명"],
      ["교원 1인당 학생", "9.0명", "11.8명", "11.7명", "11.7명", "9.9명"],
      ["특수학급", "1개", "1개", "1개", "1개", "1개"],
    ]);
  });

  it("never mixes up no school, no pupils and no classes", () => {
    expect(sheet("closed:geumam-gunsan").rows[0].values).toEqual(["2명", "3명", "0명", null, null]);
    const wido = sheet("B000013061").rows;
    expect(wido.find(({ label }) => label === "학급")!.values[4]).toBe("0개");
    // Nothing to divide by.
    expect(wido.find(({ label }) => label === "학급당 학생")!.values[4]).toBeNull();
  });

  it("does not count children with special needs one by one", () => {
    // In one school the number can point at one child. Every row of every page is named here, so that none comes in unnoticed.
    const pages = schoolSlugs().map((slug) => schoolSheet(slug)!);
    expect([...new Set(pages.flatMap(({ rows }) => rows.map(({ label }) => label)))]).toEqual(["신입생", "학급", "학급당 학생", "교원", "교원 1인당 학생", "특수학급"]);
    expect(JSON.stringify(pages)).not.toMatch(/특수학급 학생|특수교육대상/);
  });
});

describe("a school among others", () => {
  it("is compared with the schools of its kind in its 시군", () => {
    const { among } = sheet(JEONJU);
    expect(among).toMatchObject({ scope: "전주시 초등학교", rank: 48, median: 305 });
    expect(among!.sizes).toHaveLength(75);
    expect(among!.sizes[among!.mine]).toBe(228);
  });

  it("is compared with the whole province where its kind is rare", () => {
    expect(sheet("kedi:450061771").among).toMatchObject({ scope: "전북 특수학교", rank: 7, median: 130 });
  });

  it("is not compared when it is a branch or gone", () => {
    expect(sheet("B000022891").among).toBeNull();
    expect(sheet("closed:geumam-gunsan").among).toBeNull();
  });

  it("lists the nearest schools of its kind", () => {
    expect(sheet(JEONJU).nearby).toMatchObject([
      { name: "전주진북초등학교", distance: "750m", students: 192 },
      { name: "전주전일초등학교", distance: "890m", students: 171 },
      { name: "전주풍남초등학교", distance: "1.3km", students: 106 },
      { name: "전주중앙초등학교", distance: "1.3km", students: 60 },
      { name: "전주완산초등학교", distance: "1.4km", students: 40 },
    ]);
    for (const { path } of sheet(JEONJU).nearby) expect(schoolSheet(path.split("/").pop()!)).not.toBeNull();
  });
});

describe("the way back to the map", () => {
  it("opens the school in the survey that still has it", () => {
    expect(sheet(JEONJU).mapHref).toBe("/?region=52110&school=B000005959");
    expect(sheet("kedi:450061771").mapHref).toBe("/?region=52140&school=kedi:450061771");
    expect(sheet("closed:geumam-gunsan").mapHref).toBe("/?region=52130&year=2024&school=closed:geumam-gunsan");
  });
});

it("can write every page", () => {
  for (const slug of schoolSlugs()) {
    const { lead, name, kind, rows, spot } = schoolSheet(slug)!;
    const text = JSON.stringify([lead, name, kind, rows, spot]);
    expect(text, slug).not.toMatch(/NaN|undefined|Infinity/);
    expect(lead).toHaveLength(2);
    expect(spot, slug).toEqual([expect.any(Number), expect.any(Number)]);
  }
});

it("lets a long name end a line only behind a word", () => {
  expect(nameWords("전주초등학교")).toEqual(["전주초등학교"]);
  expect(nameWords("봉동초등학교양화분교장")).toEqual(["봉동초등학교", "양화분교장"]);
  expect(nameWords("동국대학교사범대학부속금산고등학교")).toEqual(["동국대학교", "사범대학부속", "금산고등학교"]);
  expect(nameWords("전주교육대학교전주부설초등학교")).toEqual(["전주교육대학교", "전주부설", "초등학교"]);
  for (const { name } of [...schools, ...history.closed]) expect(nameWords(name).join("")).toBe(name);
});
