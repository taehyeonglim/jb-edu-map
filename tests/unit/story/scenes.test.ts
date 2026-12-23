import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";

import { commandQuery, type MapState } from "@/lib/commands/mapCommand";
import type { DataBundle } from "@/lib/data/types";
import { loadBundle } from "@/lib/data/load";
import type { GradesFile, SchoolHistoryFile } from "@/lib/history/types";
import { storyParser } from "@/lib/state/urlState";
import { storyScenes, type StoryScene } from "@/lib/story/scenes";

const read = <T>(name: string) => JSON.parse(readFileSync(`public/data/${name}`, "utf8")) as T;
let bundle: DataBundle, history: SchoolHistoryFile, grades: GradesFile, scenes: StoryScene[];
beforeAll(async () => {
  bundle = await loadBundle(async (url) => new Response(readFileSync(`public${url}`, "utf8")));
  history = read("school-history.json");
  grades = read("grades.json");
  scenes = told({ bundle, history, grades, lights: true });
});
/** Where a line may end is no part of what is said. */
const told = (what: Parameters<typeof storyScenes>[0]) => JSON.parse(JSON.stringify(storyScenes(what)).replaceAll("\u00a0", " ")) as StoryScene[];
const scene = (id: StoryScene["id"], from = scenes) => from.find((one) => one.id === id)!;
const last = ({ steps }: StoryScene) => steps[steps.length - 1];
const words = (one: StoryScene) => [...one.steps.map((step) => step.headline), ...one.body, one.key?.label ?? "", one.note ?? ""].join(" ");

describe("what the story says", () => {
  it("has a scene for every number that the address takes", () => {
    expect(scenes.map((one) => one.id)).toEqual(["all", "city", "years", "small", "grades", "yours"]);
    expect(["0", "1", String(scenes.length), String(scenes.length + 1), "x"].map((text) => storyParser.parse(text))).toEqual([null, 1, scenes.length, null, null]);
  });

  it("counts everyone", () => {
    expect(last(scene("all"))).toMatchObject({ headline: "전북의 학생은 165,958명입니다.", count: 165958 });
    expect(scene("all").body).toEqual(["빛 하나가 학생 한 명이고, 빛기둥 하나가 학교 한 곳입니다.", "빛이 서 있는 자리는 집이 아니라 학교입니다."]);
    expect(scene("all").source).toBe("2026-04-01 기준 · 한국교육개발원 교육통계서비스(KESS) 교육기본통계 학교별 데이터셋");
  });

  it("names the 시군 with the most students, and the three largest together", () => {
    expect(last(scene("city"))).toMatchObject({ headline: "학생 열 명 중 네 명이 전주시의 학교에 다닙니다.", command: { region: "52110" } });
    expect(scene("city").body).toEqual(["전주시 학생은 70,444명, 전북의 42.4%입니다.", "군산시와 익산시까지 세 곳을 합치면 73.4%입니다."]);
  });

  it("goes through every survey, and tells what went out and what came on", () => {
    const { steps, body, source } = scene("years");
    expect(steps.map(({ headline, command }) => [headline, command.year])).toEqual([
      ["2022년 학생은 189,764명이었습니다.", 2022],
      ["2023년 학생은 184,736명이었습니다.", 2023],
      ["2024년 학생은 179,984명이었습니다.", 2024],
      ["2025년 학생은 174,003명이었습니다.", 2025],
      ["2026년 학생은 165,958명입니다.", 2026],
    ]);
    expect(steps.map((step) => step.count)).toEqual([189764, 184736, 179984, 174003, 165958]);
    expect(body).toEqual(["4년 동안 빛 31,183개가 꺼지고 7,377개가 켜졌습니다.", "합치면 학생 23,806명, 12.5%가 줄었습니다."]);
    expect(source).toMatch(/^2022~2026년 4월 1일 기준 · /);
  });

  it("weighs the small schools by schools and by students", () => {
    expect(last(scene("small"))).toMatchObject({ headline: "학교 열 곳 중 네 곳은 학생이 60명 이하입니다.", command: { indicator: "small_schools" } });
    expect(scene("small").body).toEqual(["이런 소규모학교가 본교 751곳 중 310곳입니다.", "다니는 학생을 모두 더하면 7,828명, 전북 학생의 4.7%입니다."]);
    expect(scene("small").key?.label).toBe("기둥 하나가 소규모학교 1곳");
  });

  it("compares the youngest with the oldest, then and now", () => {
    expect(last(scene("grades")).headline).toBe("초등학교 1학년은 고등학교 3학년의 58%입니다.");
    expect(scene("grades").body).toEqual(["2026년 초1은 9,056명, 고3은 15,616명입니다.", "2022년에는 초1이 14,047명으로 고3의 84%였습니다."]);
    expect(scene("grades").note).toBe("특수학교 1,321명은 학년 자료가 없어 빠졌습니다.");
  });

  it("ends at the school with the most students, and hands over", () => {
    expect(last(scene("yours"))).toMatchObject({ headline: "우리 학교의 빛은 어디에 있을까요?", command: { school: "B000026538" } });
    expect(scene("yours").body).toEqual([
      "지금 보이는 학교는 학생이 가장 많은 군산금빛초등학교, 1,607명입니다.",
      // Five surveys are four years apart, so "5년 동안" would be a year too many.
      "753곳 모두 이름으로 찾아 2022년부터 2026년까지의 변화를 볼 수 있습니다.",
    ]);
  });

  it("does not speak of lights where none are drawn", () => {
    const plain = told({ bundle, history, grades, lights: false });
    for (const one of plain) expect(words(one).replaceAll("군산금빛초등학교", "")).not.toMatch(/빛|기둥/);
    expect(scene("years", plain).body[0]).toBe("4년 동안 학교마다 줄어든 수를 더하면 31,183명, 늘어난 수를 더하면 7,377명입니다.");
  });

  it("never says more than has been loaded", () => {
    const early = told({ bundle, history: null, grades: null, lights: true });
    expect(early).toHaveLength(scenes.length);
    expect(scene("years", early).steps).toHaveLength(1);
    expect(last(scene("years", early)).headline).toBe("2026년 학생은 165,958명입니다.");
    expect(scene("years", early).body).toEqual(["2022년보다 학생 23,806명, 12.5%가 줄었습니다."]);
    expect(words(scene("grades", early))).not.toMatch(/\d{2,}/);
  });

  it("follows the data: other shares, other words, other schools", () => {
    const other = structuredClone(bundle);
    const rows = other.indicators.students_total.rows;
    const now: Record<string, number> = { "52000": 1000, "52720": 700, "52710": 200, "52110": 50 };
    for (const row of rows) if (!row.level) row.value = now[row.regionCode] ?? 5;
    const changed = told({ bundle: other, history, grades, lights: true });
    expect(last(scene("city", changed))).toMatchObject({ headline: "학생 열 명 중 일곱 명이 진안군의 학교에 다닙니다.", command: { region: "52720" } });
    expect(scene("city", changed).body[1]).toBe("완주군과 전주시까지 세 곳을 합치면 95.0%입니다.");
  });
});

describe("where the story goes", () => {
  const context = { latestYear: 2026, yearly: () => true, school: { name: "군산금빛초등학교", level: "elem" as const, regionCode: "52130", inIssue: false, years: [2022, 2023, 2024, 2025, 2026] } };
  const clean: MapState = {
    q: "", schoolLevel: "all", indicator: "students_total", year: null, region: null, view: "schools", issue: null, issueMetric: null,
    compareRegion: null, issueLevel: "elem", zeroEntrants: "off", school: null, scene: null, story: null,
  };
  const used: MapState = {
    ...clean, q: "군산", schoolLevel: "mid", indicator: "teachers_total", year: 2023, region: "52130", compareRegion: "52140", zeroEntrants: "on", school: "B000005959", scene: "flat",
  };
  const asking: MapState = { ...clean, view: "issues", issue: "special-education", issueMetric: "special-students", q: "전주", region: "52110" };

  it("shows the same map in a scene wherever it is entered from", () => {
    const shown = (from: MapState, one: StoryScene) => {
      const map: Partial<MapState> = { ...from, ...commandQuery(last(one).command, from, context) };
      // Which panel is open is no part of the map.
      delete map.view;
      delete map.issueLevel;
      return map;
    };
    for (const one of scenes) {
      expect(shown(used, one), one.id).toEqual(shown(clean, one));
      expect(shown(asking, one), one.id).toEqual(shown(clean, one));
      expect(shown(clean, one).scene).toBe("city");
    }
  });

  it("gives every sentence time to be read", () => {
    for (const { id, steps, body } of scenes) {
      const letters = `${last({ steps } as StoryScene).headline}${body.join("")}`.replace(/\s/g, "").length;
      const seconds = steps.reduce((sum, step) => sum + step.ms, 0) / 1000;
      expect(letters / seconds, id).toBeLessThan(9);
      expect(seconds, id).toBeLessThan(16);
    }
  });
});
