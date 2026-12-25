import { readFileSync } from "node:fs";
import { WebMercatorViewport } from "@deck.gl/core";
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { useCamera } from "@/components/map/useCamera";
import { pillarOnScreen } from "@/components/world/scale";
import type { HudLayout } from "@/components/map/useHudLayout";
import type { Look } from "@/components/map/scene";
import type { RegionsFeatureCollection } from "@/lib/data/types";
import type { School } from "@/lib/schools/types";

const REGIONS = JSON.parse(readFileSync("public/data/regions.geojson", "utf8")) as RegionsFeatureCollection;

function layoutOf(width: number, height: number, insets: Partial<HudLayout["insets"]> = {}): HudLayout {
  return {
    size: { width, height },
    insets: { top: 178, right: 12, bottom: 12, left: 12, ...insets },
    legend: { left: width - 292, top: height - 181, width: 280, height: 169 },
    peek: null,
    obstacles: [],
  };
}
/** A phone: the years above the legend strip, and the summary bar above the years. */
const phoneOf = (width: number, height: number): HudLayout => ({
  size: { width, height },
  insets: { top: 180, right: 12, bottom: 134, left: 12 },
  legend: { left: width - 320, top: height - 69, width: 308, height: 57 },
  peek: { left: 64, top: height - 174, width: width - 76, height: 44 },
  obstacles: [],
});
const SCHOOL = (JSON.parse(readFileSync("public/data/schools.json", "utf8")).schools as School[]).find((school) => school.name === "전주초등학교")!;

/** The flat map with nothing chosen. */
const PLAIN = { regions: REGIONS, selectedCode: null, reduceMotion: false, look: "city", mobile: false } as const;

function setup(layout: HudLayout | null, selectedCode: string | null = null) {
  return renderHook(
    (props: { layout: HudLayout | null; selectedCode: string | null }) =>
      useCamera({ ...PLAIN, layout: props.layout, selectedCode: props.selectedCode }),
    { initialProps: { layout, selectedCode } },
  );
}
const place = (view: { longitude: number; latitude: number; zoom: number } | null) =>
  view && { longitude: view.longitude, latitude: view.latitude, zoom: view.zoom };

describe("useCamera", () => {
  it("첫 화면 카메라가 전체보기 카메라와 같다", () => {
    const { result } = setup(layoutOf(1280, 720));
    expect(place(result.current.cameraViewState)).toEqual(place(result.current.overview));
  });

  it("HUD 를 재기 전에는 카메라를 만들지 않는다", () => {
    const { result } = setup(null);
    expect(result.current.cameraViewState).toBeNull();
  });

  it("아직 아무것도 건드리지 않았으면 뒤늦게 바뀐 HUD 에도 다시 맞춘다", () => {
    const { result, rerender } = setup(layoutOf(1440, 900));
    rerender({ layout: layoutOf(1440, 900, { left: 404 }), selectedCode: null });
    expect(place(result.current.cameraViewState)).toEqual(place(result.current.overview));
    expect(result.current.cameraViewState?.transitionDuration).toBe(0);
  });

  it("무언가 조작한 뒤에는 HUD 가 바뀌어도 지도를 옮기지 않는다", () => {
    const { result, rerender } = setup(layoutOf(1440, 900));
    const before = result.current.cameraViewState;
    act(() => { window.dispatchEvent(new Event("pointerdown")); });
    rerender({ layout: layoutOf(1440, 900, { left: 404 }), selectedCode: null });
    expect(result.current.cameraViewState).toBe(before);
  });

  it("조작한 뒤라도 지도가 제자리면 창 크기가 바뀔 때 다시 맞춘다", () => {
    const { result, rerender } = setup(layoutOf(1440, 900));
    act(() => { window.dispatchEvent(new Event("pointerdown")); });
    rerender({ layout: layoutOf(1100, 720), selectedCode: null });
    expect(place(result.current.cameraViewState)).toEqual(place(result.current.overview));
  });

  it("사용자가 지도를 옮겼으면 창 크기가 바뀌어도 그 자리를 지킨다", () => {
    const { result, rerender } = setup(layoutOf(1440, 900));
    const before = result.current.cameraViewState;
    act(() => result.current.rememberViewState({ longitude: 127.3, latitude: 35.6, zoom: 10 }));
    rerender({ layout: layoutOf(1100, 720), selectedCode: null });
    expect(result.current.cameraViewState).toBe(before);
  });

  it("사용자가 확대한 배율은 휴대폰 배치가 PC 배치로 바뀌는 동안에도 남는다", () => {
    const { result, rerender } = renderHook(
      ({ layout, mobile }: { layout: ReturnType<typeof layoutOf>; mobile: boolean }) => useCamera({ ...PLAIN, layout, mobile, selectedCode: "52110" }),
      { initialProps: { layout: phoneOf(390, 844), mobile: true } },
    );
    const zoom = result.current.cameraViewState!.zoom + 1;
    act(() => result.current.rememberViewState({ ...result.current.cameraViewState!, zoom }));
    // The media query answers first, the new size of the map comes after it.
    rerender({ layout: phoneOf(390, 844), mobile: false });
    rerender({ layout: layoutOf(1440, 900), mobile: false });
    expect(result.current.cameraViewState!.zoom).toBe(zoom);
  });

  it("시군을 고른 뒤 전체보기를 눌렀으면 창 크기가 바뀔 때 시군이 아니라 전체를 맞춘다", () => {
    const { result, rerender } = setup(layoutOf(1440, 900));
    rerender({ layout: layoutOf(1440, 900), selectedCode: "52110" });
    expect(result.current.cameraViewState!.zoom).toBeGreaterThan(result.current.overview!.zoom + 0.5);
    act(() => result.current.rememberViewState({ ...result.current.overview! }));
    rerender({ layout: layoutOf(1100, 720), selectedCode: "52110" });
    expect(place(result.current.cameraViewState)).toEqual(place(result.current.overview));
  });

  it("주소가 그대로여도 명령을 다시 받으면 고른 곳으로 돌아간다", () => {
    const layout = layoutOf(1440, 900);
    const { result, rerender } = renderHook(
      ({ code, school, flight }: { code: string | null; school: School | null; flight: number }) =>
        useCamera({ ...PLAIN, layout, selectedCode: code, selectedSchool: school, flight }),
      { initialProps: { code: null, school: null, flight: 0 } as { code: string | null; school: School | null; flight: number } },
    );
    const away = { longitude: 127.3, latitude: 35.6, zoom: 10 };
    /** The user drags the map away; then the command comes, and the camera has to set off once more. */
    const goBack = (props: Parameters<typeof rerender>[0]) => {
      const before = result.current.cameraViewState;
      act(() => result.current.rememberViewState(away));
      rerender(props);
      expect(result.current.cameraViewState).not.toBe(before);
    };

    goBack({ code: null, school: null, flight: 1 });
    expect(place(result.current.cameraViewState)).toEqual(place(result.current.overview));

    rerender({ code: "52110", school: null, flight: 2 });
    const jeonju = place(result.current.cameraViewState);
    goBack({ code: "52110", school: null, flight: 3 });
    expect(place(result.current.cameraViewState)).toEqual(jeonju);

    rerender({ code: "52110", school: SCHOOL, flight: 4 });
    const school = result.current.cameraViewState!;
    expect(school.zoom).toBeGreaterThan(jeonju!.zoom);
    // Closing its card moves nothing.
    rerender({ code: "52110", school: null, flight: 4 });
    expect(result.current.cameraViewState).toBe(school);
  });

  it.each([["고른 시군 없이", null], ["시군을 고르고", "52110"]])("학교 카드를 닫은 뒤에는 창 크기가 바뀌어도 그 자리를 지킨다: %s", (_, code) => {
    const { result, rerender } = renderHook(
      ({ layout, school, asking }: { layout: HudLayout; school: School | null; asking: boolean }) => useCamera({ ...PLAIN, layout, selectedCode: code, selectedSchool: school, asking }),
      { initialProps: { layout: layoutOf(1440, 900), school: null, asking: false } as { layout: HudLayout; school: School | null; asking: boolean } },
    );
    rerender({ layout: layoutOf(1440, 900), school: SCHOOL, asking: false });
    const atSchool = place(result.current.cameraViewState);
    act(() => { window.dispatchEvent(new Event("pointerdown")); });
    rerender({ layout: layoutOf(1440, 900), school: null, asking: false });
    rerender({ layout: layoutOf(1100, 720), school: null, asking: false });
    expect(place(result.current.cameraViewState)).toEqual(atSchool);
    // The same when a panel takes a part of the map and gives it back.
    rerender({ layout: layoutOf(1100, 720, { left: 404 }), school: null, asking: true });
    rerender({ layout: layoutOf(1100, 720), school: null, asking: false });
    expect(place(result.current.cameraViewState)).toEqual(atSchool);
  });

  describe("입체와 평면을 바꾸면", () => {
    const layout = layoutOf(1440, 900), elsewhere = { longitude: 127.1, latitude: 35.7, zoom: 11 };
    const atSchool = () => {
      const rendered = renderHook((props: { selectedSchool: School | null; look: Look }) => useCamera({ ...PLAIN, layout, ...props }), {
        initialProps: { selectedSchool: null, look: "city" } as { selectedSchool: School | null; look: Look },
      });
      rendered.rerender({ selectedSchool: SCHOOL, look: "city" });
      return rendered;
    };

    it("학교로 날아가던 중이어도 그 학교까지 간다", () => {
      const { result, rerender } = atSchool(), goal = place(result.current.cameraViewState);
      act(() => result.current.rememberViewState(elsewhere, false)); // halfway there
      rerender({ selectedSchool: SCHOOL, look: "flat" });
      expect(place(result.current.cameraViewState)).toEqual(goal);
      expect(result.current.cameraViewState!.pitch).toBe(0);
    });

    it("사용자가 옮겨 둔 자리는 그대로 둔다", () => {
      const { result, rerender } = atSchool();
      act(() => result.current.rememberViewState(elsewhere));
      rerender({ selectedSchool: SCHOOL, look: "flat" });
      expect(place(result.current.cameraViewState)).toEqual(elsewhere);
    });
  });

  describe("이야기", () => {
    /** With the story open only its text is in the way, on the left. */
    const stage = { ...layoutOf(1440, 900, { top: 12, left: 480 }), legend: null };
    const open = () => {
      const rendered = renderHook((props: { layout: HudLayout; telling: boolean; flight: number }) => useCamera({ ...PLAIN, ...props }), {
        initialProps: { layout: layoutOf(1440, 900), telling: false, flight: 0 },
      });
      act(() => { window.dispatchEvent(new Event("pointerdown")); }); // the button that opens it
      rendered.rerender({ layout: layoutOf(1440, 900), telling: true, flight: 1 });
      return rendered;
    };
    /** What deck.gl reports while the map flies by itself, and while a hand drags it. */
    const midway = { longitude: 127.1, latitude: 35.7, zoom: 8.4 };

    it("날아가는 중에 자리가 바뀌어도 새 자리에 맞춘다", () => {
      const { result, rerender } = open();
      act(() => result.current.rememberViewState(midway, false));
      rerender({ layout: stage, telling: true, flight: 1 });
      expect(place(result.current.cameraViewState)).toEqual(place(result.current.overview));
      expect(result.current.cameraViewState!.transitionDuration).toBeGreaterThan(1500);
    });

    it("사용자가 지도를 옮겼으면 자리가 바뀌어도 따라가지 않고, 다음 장면에서는 다시 난다", () => {
      const { result, rerender } = open();
      rerender({ layout: stage, telling: true, flight: 1 });
      const before = result.current.cameraViewState;
      expect(place(before)).toEqual(place(result.current.overview));
      act(() => result.current.rememberViewState(midway));
      rerender({ layout: { ...stage, insets: { ...stage.insets, left: 520 } }, telling: true, flight: 1 });
      expect(result.current.cameraViewState).toBe(before);
      rerender({ layout: stage, telling: true, flight: 2 });
      expect(place(result.current.cameraViewState)).toEqual(place(result.current.overview));
    });

    it.each([
      ["휴대폰", { ...phoneOf(390, 844), insets: { top: 66, right: 12, bottom: 354, left: 12 }, legend: null, peek: null, headroom: 90 }, true],
      ["데스크톱", { ...stage, insets: { ...stage.insets, top: 58 }, headroom: 60 }, false],
    ])("%s에서 학교는 카드 자리를 남기지 않고 기둥을 다 보여준다", (_, layout, mobile) => {
      const { result } = renderHook(() => useCamera({ ...PLAIN, layout, selectedSchool: SCHOOL, look: "world", mobile, pillarShare: () => 0.9, telling: true }));
      const { foot, top } = pillarOnScreen(new WebMercatorViewport({ ...layout.size, ...result.current.cameraViewState! }), { lng: SCHOOL.lng!, lat: SCHOOL.lat! }, 0.9);
      const floor = layout.size.height - layout.insets.bottom;
      expect(top[1]).toBeGreaterThan(0);
      expect(foot[1]).toBeLessThan(floor - 40); // its name stands below it
      expect(Math.abs(top[1] - layout.insets.top - (floor - foot[1]))).toBeLessThan(60);
    });

    it("닫으면 돌아온 HUD에 한 번 맞추고, 그 뒤로는 평소처럼 패널을 열어도 그대로 둔다", () => {
      const { result, rerender } = open();
      rerender({ layout: stage, telling: true, flight: 1 });
      const told = place(result.current.cameraViewState);
      expect(told).toEqual(place(result.current.overview));
      rerender({ layout: stage, telling: false, flight: 1 });
      expect(place(result.current.cameraViewState)).toEqual(told);
      rerender({ layout: layoutOf(1440, 900), telling: false, flight: 1 });
      expect(place(result.current.cameraViewState)).toEqual(place(result.current.overview));
      const back = result.current.cameraViewState;
      rerender({ layout: layoutOf(1440, 900, { left: 404 }), telling: false, flight: 1 });
      expect(result.current.cameraViewState).toBe(back);
    });
  });

  it("시군으로 확대한 화면에서도 휴대폰의 최소 줌은 전체보기까지 축소할 수 있다", () => {
    const phone: HudLayout = {
      size: { width: 390, height: 844 },
      insets: { top: 180, right: 12, bottom: 12, left: 12 },
      legend: { left: 68, top: 762, width: 310, height: 70 },
      peek: null,
      obstacles: [],
    };
    const { result } = setup(phone, "52110");
    expect(result.current.cameraViewState!.minZoom).toBeLessThanOrEqual(result.current.overview!.zoom);
  });

  it("작은 휴대폰(375×553)에서도 요약 막대가 전북을 가리지 않는다", () => {
    const phone = phoneOf(375, 553);
    const { result } = renderHook(() => useCamera({ ...PLAIN, layout: phone, look: "flat", mobile: true }));
    const viewport = new WebMercatorViewport({ ...phone.size, ...result.current.cameraViewState! });
    const lowest = Math.max(...REGIONS.features.flatMap(({ geometry }) =>
      (geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates)
        .flatMap((polygon) => polygon[0].map((point) => viewport.project(point)[1]))));
    expect(lowest).toBeLessThan(phone.peek!.top);
  });

  it.each([
    ["휴대폰", phoneOf(390, 844), true, 440],
    ["데스크톱", layoutOf(1440, 900, { bottom: 84 }), false, 320],
  ])("학교를 고르면 %s에서도 학교 카드가 들어갈 자리를 위에 남긴다", (_, layout, mobile, room) => {
    const { result } = renderHook(() => useCamera({ ...PLAIN, layout, selectedSchool: SCHOOL, mobile }));
    const [, y] = new WebMercatorViewport({ ...layout.size, ...result.current.cameraViewState! }).project([SCHOOL.lng!, SCHOOL.lat!]);
    expect(y - layout.insets.top).toBeGreaterThan(room);
    // Still clear of whatever stays along the bottom.
    expect(y).toBeLessThan(layout.size.height - layout.insets.bottom - 24);
  });

  it.each([[844, 390, false], [667, 375, true]])("눕힌 휴대폰(%s×%s)에서는 기둥을 다 보여주고 그 오른쪽에 카드 자리를 남긴다", (width, height, mobile) => {
    const layout: HudLayout & { headroom: number } = {
      size: { width, height }, headroom: 64,
      insets: { top: 64, right: 12, bottom: 78, left: 12 },
      legend: { left: width - 232, top: height - 66, width: 220, height: 54 }, peek: null, obstacles: [],
    };
    const { result } = renderHook(() => useCamera({ ...PLAIN, layout, selectedSchool: SCHOOL, look: "world", mobile, pillarShare: () => 0.6 }));
    const { foot, top } = pillarOnScreen(new WebMercatorViewport({ ...layout.size, ...result.current.cameraViewState! }), { lng: SCHOOL.lng!, lat: SCHOOL.lat! }, 0.6);
    expect(top[1]).toBeGreaterThan(layout.insets.top);
    expect(foot[1]).toBeLessThan(height - layout.insets.bottom - 40); // its name stands below it
    expect(foot[0]).toBeGreaterThan(80); // the zoom buttons are there
    // The card, and beside it where the map and the buildings come from.
    expect(width - foot[0]).toBeGreaterThanOrEqual(22 + 304 + 12 + 204 + 12);
  });

  it("답 옆에 카드를 띄울 자리가 없는 폭에서는 학교를 남은 자리 가운데에 둔다", () => {
    const layout: HudLayout = { size: { width: 844, height: 390 }, insets: { top: 64, right: 12, bottom: 12, left: 412 }, legend: null, peek: null, obstacles: [] };
    const { result } = renderHook(() => useCamera({ ...PLAIN, layout, selectedSchool: SCHOOL, look: "world", mobile: false, asking: true, pillarShare: () => 0.2 }));
    const [x] = new WebMercatorViewport({ ...layout.size, ...result.current.cameraViewState! }).project([SCHOOL.lng!, SCHOOL.lat!]);
    expect(x).toBeCloseTo((412 + 844 - 12) / 2, 0);
  });

  describe("휴대폰에서 기둥이 선 학교를 고르면", () => {
    const phone = { ...phoneOf(390, 844), headroom: 90 };
    const pillarOf = (share: number) => {
      const { result } = renderHook(() => useCamera({ ...PLAIN, layout: phone, selectedSchool: SCHOOL, look: "world", mobile: true, pillarShare: () => share }));
      const { foot, top } = pillarOnScreen(new WebMercatorViewport({ ...phone.size, ...result.current.cameraViewState! }), { lng: SCHOOL.lng!, lat: SCHOOL.lat! }, share);
      return { top: top[1] - phone.insets.top, length: foot[1] - top[1], below: phone.size.height - phone.insets.bottom - foot[1] };
    };

    it.each([0.4, 0.02])("기둥(높이 %s)은 위에 다 보이고 아래에 카드 자리가 남는다", (share) => {
      const { top, below } = pillarOf(share);
      expect(top).toBeGreaterThan(0);
      expect(below).toBeGreaterThan(300);
    });

    // The bars of the browser take their part: Safari and Chrome as they open a page.
    it.each([[393, 659], [412, 732], [375, 553], [360, 640]])("낮은 화면(%s×%s)에서도 지도 출처를 적은 상자 뒤에 숨지 않는다", (width, height) => {
      const low = { ...phoneOf(width, height), headroom: 90 };
      for (const share of [0.02, 0.4]) {
        const { result } = renderHook(() => useCamera({ ...PLAIN, layout: low, selectedSchool: SCHOOL, look: "world", mobile: true, pillarShare: () => share }));
        const [x, y] = new WebMercatorViewport({ ...low.size, ...result.current.cameraViewState! }).project([SCHOOL.lng!, SCHOOL.lat!]);
        const notes = { left: width - 12 - 243, bottom: 293 }, ring = 13;
        expect(x + ring < notes.left || y - ring > notes.bottom, `${x}, ${y}`).toBe(true);
        expect(x - ring).toBeGreaterThan(0);
        // Under the buttons, and with room for its card below.
        expect(y - ring).toBeGreaterThan(220);
        expect(height - low.insets.bottom - y).toBeGreaterThan(120);
      }
    });

    it("화면보다 긴 기둥이면 카드 자리를 먼저 지킨다", () => {
      const { top, length, below } = pillarOf(1);
      expect(below).toBeGreaterThan(185);
      expect(-top / length).toBeLessThan(0.3);
    });
  });
});
