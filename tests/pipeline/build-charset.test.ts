import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { buildCharset } from "../../scripts/pipeline/build-charset";
import type { SchoolHistoryFile } from "../../src/lib/history/types";
import type { SchoolsFile } from "../../src/lib/schools/types";

describe("buildCharset", () => {
  it("includes every character from the given names", () => {
    const charset = buildCharset(["전주시", "군산시"]);
    for (const ch of "전주시군산") {
      expect(charset).toContain(ch);
    }
  });

  it("includes the fixed digit / unit / punctuation characters", () => {
    const charset = buildCharset(["전주시"]);
    for (const ch of "0123456789.,%()/-+:·") {
      expect(charset).toContain(ch);
    }
    expect(charset).toContain("㎡");
    expect(charset).toContain(" ");
  });

  it("includes the fixed domain-term characters", () => {
    const charset = buildCharset(["전주시"]);
    for (const ch of "명교급개학년증감률자료없음전북평균순위학생수교원소규모특수다문화폐면지역초중고") {
      expect(charset).toContain(ch);
    }
  });

  it("includes English upper and lower case letters", () => {
    const charset = buildCharset(["전주시"]);
    for (const ch of "ABCXYZabcxyz") {
      expect(charset).toContain(ch);
    }
  });

  it("has no duplicate characters, even when names repeat characters", () => {
    const charset = buildCharset(["전주시", "전주시", "군산시"]);
    const seen = new Set<string>();
    for (const ch of charset) {
      expect(seen.has(ch)).toBe(false);
      seen.add(ch);
    }
  });

  it("is sorted", () => {
    const charset = buildCharset(["다바가"]);
    expect(Array.from(charset)).toEqual(Array.from(charset).sort());
  });

  it("returns a plain string, not a JSON-encoded one", () => {
    const charset = buildCharset(["전주시"]);
    expect(typeof charset).toBe("string");
    expect(charset.startsWith('"')).toBe(false);
  });
});

describe("the shipped charset", () => {
  it("can draw every name a school has had since the first survey", () => {
    const read = (file: string) => JSON.parse(readFileSync(`public/data/${file}`, "utf8"));
    const { schools, closed } = read("school-history.json") as SchoolHistoryFile;
    const names = [
      ...(read("schools.json") as SchoolsFile).schools.map((school) => school.name),
      ...closed.map((school) => school.name),
      ...[...Object.values(schools), ...closed].flatMap((school) => school.formerNames ?? []).map((former) => former.name),
    ];
    expect(names).toContain("영선고등학교");
    const charset = new Set<string>(read("charset.json"));
    expect(names.filter((name) => [...name].some((ch) => !charset.has(ch)))).toEqual([]);
  });
});
