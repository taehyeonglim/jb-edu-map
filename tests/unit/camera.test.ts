import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";
import { WebMercatorViewport } from "@deck.gl/core";

import {
  byHand,
  CONTROLLER,
  fitOverview,
  fitRegion,
  fitViewToPoints,
  OVERVIEW_BEARING,
  OVERVIEW_PITCH,
  sameView,
  VIEW_LIMITS,
} from "@/components/map/camera";
import type { RegionsFeatureCollection } from "@/lib/data/types";
import { outlineOf, unionBbox } from "@/lib/geo/geo";
import { ELEVATION_MAX } from "@/lib/scales";

// Roughly 전북's bbox (see public/data/regions.geojson after `npm run data:regions`).
const JB_BBOX: [number, number, number, number] = [125.97, 35.3, 127.91, 36.16];
const SIZE = { width: 1600, height: 900 };
const PADDING = 60;

function bboxCorners([minLng, minLat, maxLng, maxLat]: [number, number, number, number]) {
  return [
    [minLng, minLat],
    [maxLng, minLat],
    [maxLng, maxLat],
    [minLng, maxLat],
  ] as const;
}

/** Projects every point (optionally 3D — `[lng, lat, z]`, z defaults to 0) through a viewport built from `viewState` and asserts it's within the padded frame. */
function expectAllContained(
  points: readonly (readonly [number, number] | readonly [number, number, number])[],
  viewState: { longitude: number; latitude: number; zoom: number; pitch: number; bearing: number },
  size: typeof SIZE,
  padding: number,
) {
  const viewport = new WebMercatorViewport({
    width: size.width,
    height: size.height,
    longitude: viewState.longitude,
    latitude: viewState.latitude,
    zoom: viewState.zoom,
    pitch: viewState.pitch,
    bearing: viewState.bearing,
  });
  for (const point of points) {
    const [x, y] = viewport.project([point[0], point[1], point[2] ?? 0]);
    expect(x).toBeGreaterThanOrEqual(padding);
    expect(x).toBeLessThanOrEqual(size.width - padding);
    expect(y).toBeGreaterThanOrEqual(padding);
    expect(y).toBeLessThanOrEqual(size.height - padding);
  }
}

describe("fitViewToPoints", () => {
  it("keeps every corner of a synthetic bbox inside the padded frame at an arbitrary pitch (50) / bearing -15", () => {
    const corners = bboxCorners(JB_BBOX);
    const result = fitViewToPoints(corners, SIZE, {
      pitch: 50,
      bearing: -15,
      padding: PADDING,
      minZoom: VIEW_LIMITS.minZoom,
      maxZoom: VIEW_LIMITS.maxZoom,
    });

    expect(result.zoom).toBeGreaterThanOrEqual(VIEW_LIMITS.minZoom);
    expect(result.zoom).toBeLessThanOrEqual(VIEW_LIMITS.maxZoom);
    expectAllContained(corners, { ...result, pitch: 50, bearing: -15 }, SIZE, PADDING);
  });

  it("does not exceed maxZoom even for a single (degenerate) point", () => {
    const result = fitViewToPoints([[127.1, 35.8]], SIZE, {
      pitch: 50,
      bearing: -15,
      padding: PADDING,
      minZoom: VIEW_LIMITS.minZoom,
      maxZoom: VIEW_LIMITS.maxZoom,
    });
    expect(result.zoom).toBeLessThanOrEqual(VIEW_LIMITS.maxZoom);
    expect(Number.isFinite(result.longitude)).toBe(true);
    expect(Number.isFinite(result.latitude)).toBe(true);
  });
});

describe("fitOverview", () => {
  it("returns a finite zoom within [minZoom, maxZoom]", () => {
    const viewState = fitOverview(JB_BBOX, [], SIZE);
    expect(Number.isFinite(viewState.zoom)).toBe(true);
    expect(viewState.zoom).toBeGreaterThanOrEqual(VIEW_LIMITS.minZoom);
    expect(viewState.zoom).toBeLessThanOrEqual(VIEW_LIMITS.maxZoom);
  });

  it("returns finite longitude/latitude roughly centered on the bbox", () => {
    const viewState = fitOverview(JB_BBOX, [], SIZE);
    expect(Number.isFinite(viewState.longitude)).toBe(true);
    expect(Number.isFinite(viewState.latitude)).toBe(true);
    expect(viewState.longitude).toBeGreaterThan(JB_BBOX[0]);
    expect(viewState.longitude).toBeLessThan(JB_BBOX[2]);
    expect(viewState.latitude).toBeGreaterThan(JB_BBOX[1]);
    expect(viewState.latitude).toBeLessThan(JB_BBOX[3]);
  });

  it("uses the fixed overview pitch/bearing and view limits", () => {
    const viewState = fitOverview(JB_BBOX, [], SIZE);
    expect(viewState.pitch).toBe(OVERVIEW_PITCH);
    expect(viewState.bearing).toBe(OVERVIEW_BEARING);
    expect(viewState.minZoom).toBe(VIEW_LIMITS.minZoom);
    expect(viewState.maxZoom).toBe(VIEW_LIMITS.maxZoom);
    expect(viewState.minPitch).toBe(VIEW_LIMITS.minPitch);
    expect(viewState.maxPitch).toBe(VIEW_LIMITS.maxPitch);
  });

  it("keeps the bbox corners AND every label point inside the padded canvas (the acceptance bar: nothing clipped)", () => {
    // Worst-case-ish label points: at/near the bbox edges, like a region
    // whose labelPoint sits close to 전북's outer boundary (e.g. 부안군/고창군
    // on the west coast, 무주군/장수군 to the east).
    const labelPoints: [number, number][] = [
      [JB_BBOX[0] + 0.02, JB_BBOX[1] + 0.02],
      [JB_BBOX[2] - 0.02, JB_BBOX[3] - 0.02],
      [126.65, 35.68], // ~부안군
      [127.72, 35.83], // ~무주군
      [127.17, 35.82], // ~전주시 (interior)
    ];
    const viewState = fitOverview(JB_BBOX, labelPoints, SIZE);
    expectAllContained([...bboxCorners(JB_BBOX), ...labelPoints], viewState, SIZE, 60);
  });
});

describe("fitRegion", () => {
  const REGION_BBOX: [number, number, number, number] = [127.0, 35.7, 127.24, 35.9]; // ~전주시

  it("returns a finite zoom, pitch 58, and a fly-to transition", () => {
    const viewState = fitRegion(REGION_BBOX, SIZE);
    expect(Number.isFinite(viewState.zoom)).toBe(true);
    expect(viewState.pitch).toBe(58);
    expect(viewState.transitionDuration).toBe("auto");
    expect(viewState.transitionInterpolator).toBeDefined();
  });

  it("keeps the region's ground (z=0) bbox corners inside the padded canvas at pitch 58, with no maxElevation given", () => {
    const viewState = fitRegion(REGION_BBOX, SIZE);
    expectAllContained(bboxCorners(REGION_BBOX), viewState, SIZE, 80);
  });

  // Task B — height-aware fit: a tall region's TOP face can project further
  // up-screen than its ground footprint once the camera is pitched (a
  // z>0 point projects to a different pixel than the z=0 point directly
  // beneath it) — so containment must be checked at both z=0 AND
  // z=maxElevation, not just the flat footprint. `opts.maxElevation` is a
  // CONSTANT ceiling (e.g. `ELEVATION_MAX`), not the region's current
  // (indicator-dependent) height, precisely so this same fitted camera still
  // frames the top face correctly after the user switches indicators
  // without the camera re-flying.
  it("keeps all 8 points (4 ground corners z=0 + 4 top corners z=maxElevation) inside the padded canvas", () => {
    const viewState = fitRegion(REGION_BBOX, SIZE, { maxElevation: ELEVATION_MAX });
    const ground = bboxCorners(REGION_BBOX).map(([lng, lat]) => [lng, lat, 0] as const);
    const top = bboxCorners(REGION_BBOX).map(([lng, lat]) => [lng, lat, ELEVATION_MAX] as const);
    expectAllContained([...ground, ...top], viewState, SIZE, 80);
  });

  it("still keeps the 4 top corners (z=ELEVATION_MAX) contained on their own, the ones most likely to clip at the top edge when pitched", () => {
    const viewState = fitRegion(REGION_BBOX, SIZE, { maxElevation: ELEVATION_MAX });
    const top = bboxCorners(REGION_BBOX).map(([lng, lat]) => [lng, lat, ELEVATION_MAX] as const);
    expectAllContained(top, viewState, SIZE, 80);
  });

  it("does not exceed maxZoom 12, even for a tiny bbox with a tall maxElevation", () => {
    const tinyBbox: [number, number, number, number] = [127.1, 35.8, 127.1001, 35.8001];
    const viewState = fitRegion(tinyBbox, SIZE, { maxElevation: ELEVATION_MAX });
    expect(viewState.zoom).toBeLessThanOrEqual(12);
  });

  it("휴대폰에서 묻기 창이 열려 자리가 좁아도 시군이 남은 높이의 절반을 넘게 차지한다", () => {
    const size = { width: 390, height: 844 }, insets = { top: 206, right: 12, bottom: 451, left: 12 };
    const viewport = new WebMercatorViewport({ ...fitRegion(REGION_BBOX, size, { mode: "road", pitch: 40, insets }), ...size });
    const ys = bboxCorners(REGION_BBOX).map(([lng, lat]) => viewport.project([lng, lat])[1]);
    expect(Math.min(...ys)).toBeGreaterThanOrEqual(insets.top);
    expect(Math.max(...ys)).toBeLessThanOrEqual(size.height - insets.bottom);
    expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThan((size.height - insets.top - insets.bottom) / 2);
  });
});

describe("constants", () => {
  it("CONTROLLER carries the specified interaction options", () => {
    // 2026-09-21 사용자 요구: 북쪽 고정·회전 없음, 좌클릭 드래그 = 이동, 스크롤 = 줌.
    expect(CONTROLLER.dragPan).toBe(true);
    expect(CONTROLLER.dragRotate).toBe(false);
    expect(CONTROLLER.touchRotate).toBe(false);
    expect(CONTROLLER.scrollZoom).toBe(true);
    expect(OVERVIEW_BEARING).toBe(0);
    expect(CONTROLLER.doubleClickZoom).toBe(false);
    expect(CONTROLLER.keyboard).toBe(false);
    expect(CONTROLLER.inertia).toBe(300);
    expect(CONTROLLER.maxBounds).toEqual([
      [125.6, 34.7],
      [128.7, 36.7],
    ]);
    expect(CONTROLLER.rubberBand).toBe(true);
  });

  // Task B — camera constants all change together here: a more overhead
  // overview pitch/max pitch (56/72, up from 50/60) and a slightly steeper
  // region fit pitch (58, up from 55), tuned alongside the new height-aware
  // fitRegion above.
  it("OVERVIEW_PITCH is 56 and VIEW_LIMITS.maxPitch is 72", () => {
    expect(OVERVIEW_PITCH).toBe(56);
    expect(VIEW_LIMITS.maxPitch).toBe(72);
  });
});

// 운영 사이트에서 잰 HUD 상자(2026-12-23). 전북 외곽선은 실제 regions.geojson 을 쓴다.
const REGIONS = JSON.parse(readFileSync("public/data/regions.geojson", "utf8")) as RegionsFeatureCollection;
const OUTLINE = REGIONS.features.flatMap(({ geometry }) =>
  (geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates).flatMap((polygon) => polygon[0]),
) as [number, number][];
const LABELS = REGIONS.features.map((f) => f.properties.labelPoint);
const SCREENS = [
  { name: "1280×720", size: { width: 1280, height: 720 }, header: 166, legend: { left: 988, top: 539, width: 280, height: 169 }, share: 0.55 },
  { name: "1454×734", size: { width: 1454, height: 734 }, header: 166, legend: { left: 1162, top: 553, width: 280, height: 169 }, share: 0.5 },
  { name: "1440×900", size: { width: 1440, height: 900 }, header: 166, legend: { left: 1148, top: 719, width: 280, height: 169 }, share: 0.58 },
  { name: "1920×1080", size: { width: 1920, height: 1080 }, header: 135, legend: { left: 1628, top: 899, width: 280, height: 169 }, share: 0.6 },
  { name: "390×844", size: { width: 390, height: 844 }, header: 168, legend: { left: 68, top: 762, width: 310, height: 70 }, share: 0.72 },
];

function outlineBox(view: { longitude: number; latitude: number; zoom: number }, size: typeof SIZE, pitch: number) {
  const viewport = new WebMercatorViewport({ ...view, ...size, pitch, bearing: 0 });
  const pixels = OUTLINE.map((point) => viewport.project(point));
  const xs = pixels.map((p) => p[0]);
  const ys = pixels.map((p) => p[1]);
  return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
}

describe("fitOverview — HUD 가 덮지 않는 영역에 맞춤", () => {
  it.each(SCREENS)("$name: 전북 외곽선 전체가 헤더와 범례 밖에 있고 화면을 충분히 채운다", ({ size, header, legend, share }) => {
    const insets = { top: header + 12, right: 12, bottom: 12, left: 12 };
    const view = fitOverview(unionBbox(REGIONS.features), LABELS, size, "road", { insets, legend, pitch: 20 });
    const box = outlineBox(view, size, 20);

    expect(box.top).toBeGreaterThanOrEqual(insets.top);
    expect(box.left).toBeGreaterThanOrEqual(insets.left);
    expect(box.right).toBeLessThanOrEqual(size.width - insets.right);
    expect(box.bottom).toBeLessThanOrEqual(size.height - insets.bottom);
    expect(box.right <= legend.left || box.bottom <= legend.top).toBe(true);
    expect((box.right - box.left) / size.width).toBeGreaterThan(share);
  });

  it.each(SCREENS)("$name: 맞춘 줌이 함께 내보내는 최소 줌보다 낮지 않다", ({ size, header, legend }) => {
    const view = fitOverview(unionBbox(REGIONS.features), LABELS, size, "road", {
      insets: { top: header + 12, right: 12, bottom: 12, left: 12 }, legend, pitch: 20,
    });
    expect(view.zoom).toBeGreaterThanOrEqual(view.minZoom);
    expect(view.minZoom).toBeLessThanOrEqual(VIEW_LIMITS.minZoom);
  });

  it("범례 옆이 좁으면 범례 위쪽 공간을 쓴다", () => {
    const size = { width: 1100, height: 900 };
    const legend = { left: 808, top: 719, width: 280, height: 169 };
    const insets = { top: 178, right: 12, bottom: 12, left: 404 };
    const view = fitOverview(unionBbox(REGIONS.features), LABELS, size, "road", { insets, legend, pitch: 20 });
    const box = outlineBox(view, size, 20);
    expect(box.bottom).toBeLessThanOrEqual(legend.top);
    expect(box.right).toBeGreaterThan(legend.left);
    expect(box.left).toBeGreaterThanOrEqual(insets.left);
  });
});

describe("fitOverview — 외곽선을 알 때", () => {
  // 빛 화면에서 잰 상자. 기둥이 설 자리로 위쪽을 64px 더 비운다.
  const size = { width: 1440, height: 900 }, pitch = 45;
  const insets = { top: 242, right: 12, bottom: 84, left: 12 };
  const legend = { left: 1148, top: 563, width: 280, height: 325 };
  const pixels = (view: { longitude: number; latitude: number; zoom: number }) => {
    const viewport = new WebMercatorViewport({ ...view, ...size, pitch, bearing: 0 });
    return OUTLINE.map((point) => viewport.project(point));
  };

  it("비어 있는 남동쪽 모서리에 큰 범례를 두고 전북을 더 크게 잡는다", () => {
    const frame = { insets, legend, pitch };
    const boxed = fitOverview(unionBbox(REGIONS.features), LABELS, size, "road", frame);
    const view = fitOverview(unionBbox(REGIONS.features), LABELS, size, "road", { ...frame, outline: outlineOf(REGIONS.features) });
    const box = outlineBox(view, size, pitch);

    expect(view.zoom).toBeGreaterThan(boxed.zoom + 0.15);
    expect((box.right - box.left) / size.width).toBeGreaterThan(0.66);
    expect(box.right).toBeGreaterThan(legend.left);
    expect(box.bottom).toBeGreaterThan(legend.top);
    expect(pixels(view).filter(([x, y]) => x > legend.left && y > legend.top)).toEqual([]);
    expect(box.top).toBeGreaterThanOrEqual(insets.top);
    expect(box.left).toBeGreaterThanOrEqual(insets.left);
    expect(box.right).toBeLessThanOrEqual(size.width - insets.right);
    expect(box.bottom).toBeLessThanOrEqual(size.height - insets.bottom);
  });
});

describe("byHand", () => {
  it.each([
    ["끌기", { isDragging: true, isPanning: true }],
    ["확대 버튼", {}],
    ["날아가는 중에 처음 굴린 휠", { inTransition: true, isZooming: true, isPanning: true }],
    ["놓은 뒤 미끄러지기", { inTransition: true, isDragging: false, isPanning: true }],
  ])("사용자가 움직인 것: %s", (_name, state) => {
    expect(byHand(state)).toBe(true);
  });
  it("앱이 스스로 날아가는 것은 사용자가 움직인 것이 아니다", () => {
    expect(byHand({ inTransition: true })).toBe(false);
    expect(byHand({ inTransition: true, isDragging: false, isPanning: false, isZooming: false })).toBe(false);
  });
});

describe("sameView", () => {
  const view = { longitude: 127.1, latitude: 35.8, zoom: 8 };
  it("비행이 끝나며 생기는 소수점 오차는 같은 자리로 본다", () => {
    expect(sameView({ longitude: 127.1000004, latitude: 35.7999996, zoom: 8.0002 }, view)).toBe(true);
  });
  it.each([
    ["옆으로 끌었을 때", { ...view, longitude: 127.101 }],
    ["확대했을 때", { ...view, zoom: 8.05 }],
  ])("%s 는 다른 자리로 본다", (_name, moved) => {
    expect(sameView(moved, view)).toBe(false);
  });
  it("비교할 카메라가 없으면 다르다", () => {
    expect(sameView(null, view)).toBe(false);
    expect(sameView(view, null)).toBe(false);
  });
});
