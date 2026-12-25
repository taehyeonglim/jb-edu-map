import { describe, expect, it } from "vitest";

import type { PictureCaption } from "@/lib/picture/caption";
import { layOutPicture, type Measure } from "@/lib/picture/layout";

/** About as wide as Noto Sans KR. */
const measure: Measure = (text, size) => [...text].reduce((sum, letter) => sum + (letter > "ᄀ" ? 0.92 : letter === " " ? 0.23 : 0.56), 0) * size;
const LONG: PictureCaption = {
  title: "특수학급·특수학교 학생수 · 특수학교 포함",
  place: "전북교육대학교군산부설초등학교",
  headline: "전북교육대학교군산부설초등학교 1,234명",
  year: 2026,
  details: ["2026-04-01 기준", "비교: 군산시 26,003명", "지도에 표시: 초등학교, 이름에 ‘전주’"],
  legend: { key: "기둥 높이는 값에 비례", ramp: false, items: ["1~60명", "61~999명", "1,000명 이상", "0명 (60명 이하에 포함)", "자료 없음", "읍·면 소재 학교"].map((label) => ({ label, color: [43, 185, 155, 255] })) },
  note: "학교 위치를 기준으로 한 분포입니다. 거주지나 통학권을 뜻하지 않습니다. 최댓값은 2022~2026년 조사 기준.",
  source: "자료: 한국교육개발원 교육통계서비스(KESS) 교육기본통계 학교별 데이터셋 · 학교 위치: 한국교육시설안전원 · 경계: 통계청 SGIS(vuski/admdongkor) · 지형 음영: Mapzen Terrain Tiles(USGS·NOAA) 가공",
};
const SHORT: PictureCaption = { ...LONG, title: "학생수", headline: "전북 전체 165,958명", details: ["2026-04-01 기준"], legend: { ...LONG.legend, key: null, items: LONG.legend.items.slice(0, 2) } };
const RAMP: PictureCaption = { ...SHORT, legend: { key: "상대 집중도", ramp: true, items: ["낮음", "", "", "", "높음"].map((label) => ({ label, color: [23, 75, 85, 255] })) } };
const YEARS = [2022, 2023, 2024, 2025, 2026];
const SIZES = [[1440, 900], [1280, 720], [1024, 768], [1920, 1080], [2560, 1300], [844, 390], [390, 844], [360, 640], [320, 568], [768, 1024]] as const;
const boxes = (layout: ReturnType<typeof layOutPicture>) => layout.texts.map(({ text, x, y, size }) => ({ text, left: x, right: x + measure(text, size, 400), top: y - size * 0.86, bottom: y + size * 0.2 }));

describe.each(SIZES)("a picture of %i × %i", (width, height) => {
  describe.each([["short", SHORT], ["long", LONG], ["ramp", RAMP]] as const)("with a %s caption", (_, caption) => {
    it.each([["still", undefined], ["film", YEARS]] as const)("keeps all words of a %s inside, and apart from each other", (_kind, years) => {
      const layout = layOutPicture({ width, height }, caption, measure, years);
      const all = boxes(layout);
      for (const box of all) {
        expect(box.left, box.text).toBeGreaterThanOrEqual(8);
        expect(box.right, box.text).toBeLessThanOrEqual(width - 8);
        expect(box.top, box.text).toBeGreaterThanOrEqual(4);
        expect(box.bottom, box.text).toBeLessThanOrEqual(height - 4);
      }
      all.forEach((a, i) => all.slice(i + 1).forEach((b) => {
        const apart = a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top;
        expect(apart, `"${a.text}" and "${b.text}"`).toBe(true);
      }));
      // Nothing of it is lost in the wrapping.
      const words = all.map((box) => box.text).join(" ").replace(/\s/g, "");
      for (const text of [caption.title, caption.headline, ...caption.details, caption.legend.key ?? "", ...caption.legend.items.map((item) => item.label), caption.note, ...caption.source.split(" · ")])
        expect(words).toContain(text.replace(/\s/g, ""));
    });
  });

  it("leaves the middle to the map", () => {
    const [title, ...rest] = layOutPicture({ width, height }, SHORT, measure).blocks;
    expect(title.bottom).toBeLessThan(height * 0.3);
    for (const block of rest) expect(height - block.top).toBeLessThan(height * 0.34);
  });
});

describe("the parts of a picture", () => {
  it("does not tear a source apart as long as a line has room for it", () => {
    const { texts } = layOutPicture({ width: 1440, height: 900 }, SHORT, measure);
    const sources = SHORT.source.split(" · ");
    const lines = texts.map((one) => one.text).filter((text) => sources.some((source) => source.startsWith(text.slice(0, 8))));
    expect(lines.length).toBeGreaterThan(1);
    // Put together again they are the sources, and no line starts or ends with a loose dot.
    expect(lines.flatMap((line) => line.split(" · "))).toEqual(sources);
  });

  it.each([[1440, 900], [390, 844]])("tells where words stand on %i × %i, so that only those places are shaded", (width, height) => {
    const layout = layOutPicture({ width, height }, LONG, measure, YEARS);
    for (const box of boxes(layout)) {
      const block = layout.blocks.find((one) => one.top <= box.top && box.bottom <= one.bottom && one.left <= box.left && box.left <= one.right)!;
      expect(block, box.text).toBeDefined();
      expect(box.right, box.text).toBeLessThanOrEqual(block.right + 0.01);
    }
  });

  it("does not shade the map beside a short title or a tall legend", () => {
    const [title, sources, legend] = layOutPicture({ width: 1440, height: 900 }, { ...SHORT, legend: LONG.legend }, measure).blocks;
    expect(title).toMatchObject({ left: 0, top: 0 });
    expect(title.right).toBeLessThan(720);
    expect(legend.top).toBeLessThan(sources.top - 40);
    expect(legend.left).toBeGreaterThan(1000);
    expect(sources.right).toBeLessThan(legend.left);
  });

  it("puts a mark in the right colour before every label", () => {
    const { texts, marks } = layOutPicture({ width: 1280, height: 720 }, SHORT, measure);
    for (const item of SHORT.legend.items) {
      const label = texts.find((one) => one.text === item.label)!;
      const mark = marks.find((one) => Math.abs(one.y + one.height / 2 - (label.y - label.size * 0.36)) < 2 && one.x < label.x)!;
      expect(mark.color).toBe("rgb(43,185,155)");
      expect(label.x - (mark.x + mark.width)).toBeGreaterThan(4);
    }
  });

  it("shows how far a film has come", () => {
    const at = (year: number) => layOutPicture({ width: 1280, height: 720 }, { ...SHORT, year }, measure, YEARS);
    const film = at(2024);
    expect(film.texts.filter((one) => one.text.endsWith("년") && one.size > 40).map((one) => one.text)).toEqual(["2024년"]);
    expect(film.dots!.map((dot) => dot.passed)).toEqual([true, true, true, false, false]);
    // Only the words change while it plays; nothing jumps.
    expect(at(2022).dots!.map(({ x, y }) => [x, y])).toEqual(at(2026).dots!.map(({ x, y }) => [x, y]));
    expect(layOutPicture({ width: 1280, height: 720 }, SHORT, measure).dots).toBeNull();
  });
});
