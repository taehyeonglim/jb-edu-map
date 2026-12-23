import { readFileSync } from "node:fs";
import { WebMercatorViewport } from "@deck.gl/core";
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { useCamera } from "@/components/map/useCamera";
import { pillarOnScreen } from "@/components/world/scale";
import type { HudLayout } from "@/components/map/useHudLayout";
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

function setup(layout: HudLayout | null, selectedCode: string | null = null) {
  return renderHook(
    (props: { layout: HudLayout | null; selectedCode: string | null }) =>
      useCamera(props.layout, REGIONS, props.selectedCode, false),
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
        useCamera(layout, REGIONS, code, false, school, flight),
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
    const { result } = renderHook(() => useCamera(phone, REGIONS, null, false, null, 0, "flat", true));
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
    const { result } = renderHook(() => useCamera(layout, REGIONS, null, false, SCHOOL, 0, "city", mobile));
    const [, y] = new WebMercatorViewport({ ...layout.size, ...result.current.cameraViewState! }).project([SCHOOL.lng!, SCHOOL.lat!]);
    expect(y - layout.insets.top).toBeGreaterThan(room);
    // Still clear of whatever stays along the bottom.
    expect(y).toBeLessThan(layout.size.height - layout.insets.bottom - 24);
  });

  describe("휴대폰에서 기둥이 선 학교를 고르면", () => {
    const phone = { ...phoneOf(390, 844), headroom: 90 };
    const pillarOf = (share: number) => {
      const { result } = renderHook(() => useCamera(phone, REGIONS, null, false, SCHOOL, 0, "world", true, () => share));
      const { foot, top } = pillarOnScreen(new WebMercatorViewport({ ...phone.size, ...result.current.cameraViewState! }), { lng: SCHOOL.lng!, lat: SCHOOL.lat! }, share);
      return { top: top[1] - phone.insets.top, length: foot[1] - top[1], below: phone.size.height - phone.insets.bottom - foot[1] };
    };

    it.each([0.4, 0.02])("기둥(높이 %s)은 위에 다 보이고 아래에 카드 자리가 남는다", (share) => {
      const { top, below } = pillarOf(share);
      expect(top).toBeGreaterThan(0);
      expect(below).toBeGreaterThan(300);
    });

    it("화면보다 긴 기둥이면 카드 자리를 먼저 지킨다", () => {
      const { top, length, below } = pillarOf(1);
      expect(below).toBeGreaterThan(185);
      expect(-top / length).toBeLessThan(0.3);
    });
  });
});
