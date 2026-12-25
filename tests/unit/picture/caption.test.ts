import { readFileSync } from "node:fs";
import { beforeAll, describe, expect, it } from "vitest";

import type { DataBundle } from "@/lib/data/types";
import { loadBundle } from "@/lib/data/load";
import { bundleForYear } from "@/lib/history/year";
import type { SchoolHistoryFile } from "@/lib/history/types";
import { INDICATORS } from "@/lib/indicators/registry";
import { issueById, PUBLISHED_ISSUES as ISSUES } from "@/lib/issues/registry";
import { buildIssueModel } from "@/lib/issues/model";
import type { EducationIssuesFile } from "@/lib/issues/types";
import { marksOf, onPaper } from "@/lib/legend";
import { buildMapMetric } from "@/lib/mapMetrics";
import { pictureCaption, pictureName, type PictureOf } from "@/lib/picture/caption";

const read = <T>(name: string) => JSON.parse(readFileSync(`public/data/${name}`, "utf8")) as T;
let bundle: DataBundle, facts: EducationIssuesFile, history: SchoolHistoryFile;
beforeAll(async () => {
  bundle = await loadBundle(async (url) => new Response(readFileSync(`public${url}`, "utf8")));
  facts = read("education-issues.json");
  history = read("school-history.json");
});

const caption = ({ indicatorId = "students_total", from = bundle, ...rest }: Partial<PictureOf> & { from?: DataBundle } = {}) =>
  pictureCaption({ bundle: from, indicatorId, metric: buildMapMetric(from, indicatorId, rest.issue ?? null, facts), marks: "lights", world: true, ...rest });
const school = (id: string) => bundle.schools.schools.find((one) => one.id === id)!;

describe("what a saved picture says about itself", () => {
  it("names the metric, its value, the day of the survey and where everything comes from", () => {
    expect(caption()).toEqual({
      title: "학생수",
      place: "전북",
      headline: "전북 전체 165,958명",
      year: 2026,
      details: ["2026-04-01 기준"],
      legend: { key: null, ramp: false, items: [{ label: "빛 하나 = 학생 1명", color: [255, 178, 84, 255] }, { label: "0", color: expect.anything() }] },
      note: "학교 위치를 기준으로 한 분포입니다. 거주지나 통학권을 뜻하지 않습니다. 최댓값은 2022~2026년 조사 기준.",
      source: "자료: 한국교육개발원 교육통계서비스(KESS) 교육기본통계 학교별 데이터셋 · 학교 위치: 한국교육시설안전원 · 경계: 통계청 SGIS(vuski/admdongkor) · 지형 음영: Mapzen Terrain Tiles(USGS·NOAA) 가공",
    });
  });

  it("speaks of the 시군, the other 시군 and the school that are chosen", () => {
    expect(caption({ region: "52110" }).headline).toBe("전주시 70,444명");
    expect(caption({ region: "52110", compare: "52130" }).details).toEqual(["2026-04-01 기준", "비교: 군산시 26,003명"]);
    expect(caption({ region: "52110", school: school("B000005959") }).headline).toBe("전주초등학교 228명");
    // A metric of whole 시군 has nothing to say about one school.
    expect(caption({ indicatorId: "rural_school_share", marks: "region", region: "52110", school: school("B000005959") }).headline).toMatch(/^전주시 [\d.]+%$/);
  });

  it("tells which schools are left out", () => {
    expect(caption({ level: "elem" }).details).toContain("지도에 표시: 초등학교");
    expect(caption({ level: "special", name: " 전주 " }).details).toContain("지도에 표시: 특수학교, 이름에 ‘전주’");
    expect(caption({ name: "", level: "all" }).details).toEqual(["2026-04-01 기준"]);
  });

  it("speaks of the survey on screen", () => {
    expect(caption({ from: bundleForYear(bundle, history, 2022) })).toMatchObject({ headline: "전북 전체 189,764명", year: 2022, details: ["2022-04-01 기준"] });
    // Counted once, so it cannot play through the years.
    expect(caption({ indicatorId: "closed_schools", marks: "region" })).toMatchObject({ year: null, details: ["2026-07-16 기준"], source: expect.stringMatching(/^자료: 전북특별자치도교육청 폐교재산 현황\(공공데이터포털\) · 경계/) });
  });

  it("says what stands on the map", () => {
    expect(caption({ indicatorId: "students_per_class", marks: "pillars" }).legend).toMatchObject({ key: "기둥 높이는 값에 비례", ramp: false });
    expect(caption({ indicatorId: "small_schools", marks: "pillars" }).legend.key).toBe("기둥 하나 = 학교 1곳");
    expect(caption({ marks: "density", world: false }).legend).toMatchObject({ key: "상대 집중도", ramp: true, items: [{ label: "낮음" }, {}, {}, {}, { label: "높음" }] });
    expect(caption({ marks: "circles", world: false }).legend.key).toBe("원 넓이는 값에 비례");
    expect(caption({ marks: "points", world: false }).legend.key).toBe("점 하나 = 학교 1곳");
    expect(caption({ marks: "points", world: false }).source).not.toContain("지형");
  });

  it("speaks of circles only where the map draws them as large as their value", () => {
    const flat = (indicatorId: string, sized: boolean) => marksOf({ metric: buildMapMetric(bundle, indicatorId, null, facts), raised: null, density: false, columns: false, sized });
    expect(flat("students_total", true)).toBe("circles");
    // 표현 is set to dots, or to columns on the flat map: a school of ten pupils and one of 1,600 look alike.
    expect(flat("students_total", false)).toBe("points");
    expect(flat("students_per_class", true)).toBe("points");
    expect(flat("rural_school_share", true)).toBe("region");
  });

  it("has the colours of the 시군 as they are in the picture", () => {
    const share = (world: boolean) => caption({ indicatorId: "rural_school_share", marks: "region", world }).legend.items;
    const { legend } = buildMapMetric(bundle, "rural_school_share", null, facts);
    expect(share(true)).toEqual(legend);
    // Flat, the night of the map shines through them.
    expect(share(false)).toEqual(legend.map((item) => ({ ...item, color: onPaper(item.color) })));
  });

  it("explains the diamonds, also where special schools are not counted", () => {
    const special = issueById("special-education")!;
    for (const metric of special.metrics) expect(caption({ issue: buildIssueModel(bundle, facts, special, metric), marks: "circles" }).note).toMatch(/^◆는 특수학교입니다\. /);
    expect(caption({ indicatorId: "special_students", marks: "points" }).note.match(/◆/g)).toHaveLength(1);
    expect(caption().note).not.toContain("◆");
  });

  it("has words for every metric and every education question", () => {
    const pictures = [
      ...INDICATORS.map(({ id }) => caption({ indicatorId: id, region: "52730", marks: "points" })),
      ...ISSUES.flatMap((issue) => {
        const model = buildIssueModel(bundle, facts, issue, null, "elem");
        return [caption({ issue: model }), caption({ issue: model, region: "52730" })];
      }),
    ];
    expect(pictures).toHaveLength(INDICATORS.length + ISSUES.length * 2);
    for (const picture of pictures) {
      expect(picture.title).not.toBe("");
      expect(picture.headline).toMatch(/^(전북|무주군)/);
      expect(picture.details[0]).toMatch(/\d{4}/);
      expect(picture.legend.items.length).toBeGreaterThan(0);
      expect(picture.source).toMatch(/^자료: .+ · 경계: /);
      expect(JSON.stringify(picture)).not.toMatch(/undefined|NaN|null null/);
    }
    expect(pictures.slice(INDICATORS.length).every((picture) => picture.year === null)).toBe(true);
  });

  it("gives the file a name that says what is in it", () => {
    expect(pictureName(caption(), "png")).toBe("전북교육지도_학생수_전북_2026.png");
    expect(pictureName(caption({ region: "52110" }), "mp4", [2022, 2026])).toBe("전북교육지도_학생수_전주시_2022-2026.mp4");
    expect(pictureName(caption({ indicatorId: "students_change_5y", marks: "region" }), "png")).not.toMatch(/[\\/:*?"<>|]/);
  });
});
