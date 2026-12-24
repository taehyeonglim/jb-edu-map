import { WebMercatorViewport } from "@deck.gl/core";
import { renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { cardSaysName } from "@/components/map/useCamera";
import { useVisibleLabels } from "@/components/map/useVisibleLabels";
import type { PositionedSchool } from "@/lib/schools/filter";

const school = (id: string, lng: number) => ({ id, name: id, lng, lat: 35.82, students: 200 }) as unknown as PositionedSchool;
const chosen = school("고른학교", 127.1422), other = school("옆학교", 127.1438);
const viewport = new WebMercatorViewport({ width: 393, height: 659, longitude: 127.143, latitude: 35.82, zoom: 16 });

const labels = (now: Partial<Parameters<typeof useVisibleLabels>[0]>) => renderHook(() => useVisibleLabels({
  viewport, fontReady: true, fontFamily: "sans-serif", zoom: 16, regions: [], regionText: () => "", selectedCode: null,
  schools: [chosen, other], schoolText: ({ name }) => name, schoolsVisible: true, highlightedSchoolId: chosen.id, cardSaysName: false, heightOfSchool: () => 0, ...now,
})).result.current;
const namesWith = (cardSaysName: boolean) => labels({ cardSaysName }).schools.map(({ id }) => id);

describe("지도 위의 학교 이름", () => {
  it("고른 학교의 이름은 카드가 그 자리를 덮을 때만 카드에 맡긴다", () => {
    expect(namesWith(false)).toEqual(["고른학교", "옆학교"]);
    expect(namesWith(true)).toEqual(["옆학교"]);
  });

  it.each([["카메라가", { viewport: null }], ["글꼴이", { fontReady: false }]])("%s 준비되기 전에는 이름을 모두 그리지 않고 비워 둔다", (_, unknown) => {
    const regions = [{ code: "52110", name: "전주시", position: [127.143, 35.82] as [number, number] }];
    expect(labels({ regions, ...unknown })).toEqual({ schools: [], regions: [] });
  });

  it.each([
    ["세운 휴대폰", { width: 393, height: 659 }, true, 0.2, true],
    ["기둥이 없는 지도", { width: 393, height: 659 }, true, 0, false],
    ["눕힌 휴대폰", { width: 667, height: 375 }, true, 0.2, true],
    ["눕힌 큰 휴대폰", { width: 844, height: 390 }, false, 0.2, true],
    ["데스크톱", { width: 1440, height: 900 }, false, 0.2, false],
  ])("카드가 학교 이름을 덮는 화면: %s", (_, size, mobile, share, covered) => {
    expect(cardSaysName(size, mobile, share)).toBe(covered);
  });
});
