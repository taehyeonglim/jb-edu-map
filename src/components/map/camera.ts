import { FlyToInterpolator, WebMercatorViewport, type InteractionState } from "@deck.gl/core";

import type { Bbox } from "@/lib/geo/geo";
import type { HudRect, MapInsets } from "./useHudLayout";

// Preserve the geometry helpers used by legacy camera tests; the app uses road only.
type MapDisplayMode = "road" | "terrain";

export const OVERVIEW_PITCH = 56;
// 사용자 요구(2026-09-21): 지도는 항상 북쪽이 위 — 회전 없음. bearing 은 0 으로 고정되고
// CONTROLLER 가 drag/touch 회전을 모두 끈다(아래).
export const OVERVIEW_BEARING = 0;

export const VIEW_LIMITS = {
  minZoom: 7.5,
  maxZoom: 14,
  minPitch: 0,
  maxPitch: 72,
} as const;

/** The closest view the app picks by itself: a selected school. */
export const SCHOOL_ZOOM = 16;

// deck.gl 9.4's MapController accepts `maxBounds`/`rubberBand` directly (see
// ControllerOptions in @deck.gl/core/dist/controllers/controller.d.ts) — no
// type augmentation needed.
export const CONTROLLER = {
  // 사용자 요구(2026-09-21): 좌클릭 드래그 = 이동, 스크롤 = 줌만. 회전·기울기
  // 변경은 어떤 입력으로도 불가(우클릭·Shift 드래그·두 손가락 회전·키보드).
  // 트랙패드 두 손가락 스와이프가 브라우저 뒤로가기로 새는 문제는
  // globals.css 의 overscroll-behavior 와 DeckMap 의 onContextMenu 가 막는다.
  dragPan: true,
  dragRotate: false,
  touchRotate: false,
  scrollZoom: true,
  doubleClickZoom: false,
  keyboard: false,
  inertia: 300,
  maxBounds: [
    [125.6, 34.7],
    [128.7, 36.7],
  ] as [[number, number], [number, number]],
  rubberBand: true,
};

type Size = { width: number; height: number };
type LngLat = readonly [number, number];
/**
 * A ground point for containment/projection purposes, with an OPTIONAL
 * elevation (meters, world/common space — same units as a layer's
 * `getElevation`/z coordinate). `z` defaults to 0 when omitted, so every
 * existing flat `LngLat` (a bbox corner, a label point) is already a valid
 * `FitPoint` with no call-site changes needed — see `fitOverview`, which
 * still hands `fitViewToPoints` plain 2-tuples.
 */
type FitPoint = readonly [number, number, number?];

function bboxCorners(bbox: Bbox): LngLat[] {
  const [minLng, minLat, maxLng, maxLat] = bbox;
  return [
    [minLng, minLat],
    [maxLng, minLat],
    [maxLng, maxLat],
    [minLng, maxLat],
  ];
}

/**
 * `bboxCorners(bbox)`, repeated at each given elevation — e.g.
 * `bboxCorners3D(bbox, [0, maxElevation])` yields the 8 points (4 ground +
 * 4 top-face corners) `fitRegion` below fits the camera to, so a tall
 * region's top face is provably on-screen after selection, not just its
 * flat footprint (see `fitRegion`'s own doc comment for why).
 */
function bboxCorners3D(bbox: Bbox, elevations: readonly number[]): FitPoint[] {
  const flat = bboxCorners(bbox);
  return elevations.flatMap((z) => flat.map(([lng, lat]): FitPoint => [lng, lat, z]));
}

export interface FitViewOptions {
  pitch: number;
  bearing: number;
  /** Minimum on-screen distance (px) from every point to the edge of the free area. */
  padding: number;
  minZoom: number;
  maxZoom: number;
  /** Canvas space covered by controls on each side. Defaults to none. */
  insets?: MapInsets;
  /** A card in the bottom-right corner of that area. No point may end up behind it. */
  corner?: Pick<HudRect, "left" | "top">;
}

type FitResult = { longitude: number; latitude: number; zoom: number };

const NO_INSETS: MapInsets = { top: 0, right: 0, bottom: 0, left: 0 };

type Pixel = [number, number];

function boxAround(pixels: readonly Pixel[]) {
  const box = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
  for (const [x, y] of pixels) {
    box.left = Math.min(box.left, x);
    box.right = Math.max(box.right, x);
    box.top = Math.min(box.top, y);
    box.bottom = Math.max(box.bottom, y);
  }
  return box;
}

/**
 * The shortest way left and up that brings every pixel out from behind the
 * corner card, going no further than `room`. Null when there is not enough.
 */
function stepAside(pixels: readonly Pixel[], corner: { left: number; top: number }, room: Pixel): Pixel | null {
  const behind = pixels.filter(([x, y]) => x > corner.left - room[0] && y > corner.top);
  let best: Pixel | null = null;
  for (const left of [0, ...behind.map(([x]) => x - corner.left)]) {
    if (left < 0 || left > room[0]) continue;
    const up = behind.reduce((most, [x, y]) => (x - left > corner.left ? Math.max(most, y - corner.top) : most), 0);
    if (up <= room[1] && (!best || Math.hypot(left, up) < Math.hypot(...best))) best = [left, up];
  }
  return best;
}

/**
 * Finds the closest camera, at a fixed pitch/bearing, that keeps every point
 * inside the part of the canvas no control covers, and centers them there.
 *
 * `WebMercatorViewport.fitBounds()` is flat-only, so each candidate zoom is
 * checked by projecting the points through the real pitched, full-size
 * viewport. Position and zoom are solved together: panning for one zoom and
 * then letting deck.gl clamp to another is what used to open the map with the
 * province behind the header.
 *
 * `points` may carry an elevation (`FitPoint`'s optional 3rd element, meters):
 * a raised point projects somewhere else than the ground below it once the
 * camera is pitched, which `fitRegion`'s top-face corners rely on.
 *
 * When even `minZoom` cannot contain the points they are still centered.
 */
export function fitViewToPoints(points: readonly FitPoint[], size: Size, opts: FitViewOptions): FitResult {
  const { pitch, bearing, padding, minZoom, maxZoom, insets = NO_INSETS, corner } = opts;
  const area = {
    left: insets.left + padding,
    top: insets.top + padding,
    right: size.width - insets.right - padding,
    bottom: size.height - insets.bottom - padding,
  };
  const middle: [number, number] = [(area.left + area.right) / 2, (area.top + area.bottom) / 2];
  const lngs = points.map((point) => point[0]);
  const lats = points.map((point) => point[1]);
  const anchor: [number, number] = [
    (Math.min(...lngs) + Math.max(...lngs)) / 2,
    (Math.min(...lats) + Math.max(...lats)) / 2,
  ];

  const place = (zoom: number): FitResult & { fits: boolean } => {
    const at = (longitude: number, latitude: number) =>
      new WebMercatorViewport({ width: size.width, height: size.height, longitude, latitude, zoom, pitch, bearing });
    /** The camera center that shows `lngLat` in the middle of the free area, or that far left of and above it. */
    const centering = (viewport: WebMercatorViewport, lngLat: number[], [left, up]: Pixel = [0, 0]) => {
      const moved = viewport.panByPosition(lngLat, [middle[0] - left, middle[1] - up]);
      return { longitude: moved.longitude ?? anchor[0], latitude: moved.latitude ?? anchor[1] };
    };
    let center = centering(at(...anchor), anchor);
    // Tilted, a step up the screen also changes the size of things a little. That takes a few passes to settle.
    for (let pass = 0; pass < (corner ? 7 : 4); pass++) {
      const viewport = at(center.longitude, center.latitude);
      const pixels = points.map((point) => viewport.project([point[0], point[1], point[2] ?? 0]).slice(0, 2) as Pixel);
      const box = boxAround(pixels);
      const spare: Pixel = [(area.right - area.left - box.right + box.left) / 2, (area.bottom - area.top - box.bottom + box.top) / 2];
      if (spare[0] < 0 || spare[1] < 0) break;
      if (box.left >= area.left && box.right <= area.right && box.top >= area.top && box.bottom <= area.bottom && pass > 0
        && !(corner && pixels.some(([x, y]) => x > corner.left && y > corner.top)))
        return { ...center, zoom, fits: true };
      const x = (box.left + box.right) / 2, y = (box.top + box.bottom) / 2;
      const aside: Pixel | null = corner
        ? stepAside(pixels.map((p): Pixel => [p[0] + middle[0] - x, p[1] + middle[1] - y]), { left: corner.left - 0.5, top: corner.top - 0.5 }, spare)
        : [0, 0];
      if (!aside) break;
      center = centering(viewport, viewport.unproject([x, y]), aside);
    }
    return { ...center, zoom, fits: false };
  };

  let best = place(maxZoom);
  if (!best.fits) {
    best = place(minZoom);
    let low = minZoom;
    let high = maxZoom;
    for (let step = 0; step < 14; step++) {
      const candidate = place((low + high) / 2);
      if (candidate.fits) {
        best = candidate;
        low = candidate.zoom;
      } else high = candidate.zoom;
    }
  }
  return { longitude: best.longitude, latitude: best.latitude, zoom: best.zoom };
}

/** What the app knows about the room left for the map. */
export interface FrameOptions {
  /** Space covered by the header and the side panel. */
  insets?: MapInsets;
  /** The legend card in the bottom-right corner; the map may use the space beside it or above it. */
  legend?: HudRect | null;
  /** The pitch the scene will really use, so nothing has to be corrected after the fit. */
  pitch?: number;
  /** The outline of what has to be in view. Without it the bounding box is, whose corners may be empty. */
  outline?: readonly LngLat[];
}

const LEGEND_GAP = 12;
const cornerOf = (legend?: HudRect | null) => (legend ? { left: legend.left - LEGEND_GAP, top: legend.top - LEGEND_GAP } : undefined);

/** Whether a move is the user's. deck.gl says of the app's own flights only that they are under way, and of a wheel turned during one also what it does. */
export const byHand = ({ inTransition, isDragging, isPanning, isZooming }: InteractionState) => !inTransition || !!(isDragging || isPanning || isZooming);

/** Whether the camera still is where the app last put it. Flights end with rounding noise. */
export function sameView(a: FitResult | null | undefined, b: FitResult | null | undefined): boolean {
  return !!a && !!b &&
    Math.abs(a.longitude - b.longitude) < 1e-5 &&
    Math.abs(a.latitude - b.latitude) < 1e-5 &&
    Math.abs(a.zoom - b.zoom) < 1e-3;
}

/** The subset of a deck.gl MapViewState this module produces. */
type OverviewViewState = {
  longitude: number;
  latitude: number;
  zoom: number;
  pitch: number;
  bearing: number;
} & Omit<typeof VIEW_LIMITS, "minZoom" | "maxZoom"> & { minZoom: number; maxZoom: number };

/** Lowest zoom the overview may fall to on a small screen; only a floor for the search. */
const OVERVIEW_FLOOR_ZOOM = 5;

/**
 * Computes the camera view state that frames `bbox` (e.g. `unionBbox` of all
 * 14 regions) and every region's label point in the overview camera style
 * (pitch 56 / bearing 0, 북쪽 고정), used for DeckMap's initial (uncontrolled)
 * `initialViewState`. Label points are included (not just the bbox corners)
 * because a region's tallest/farthest label can otherwise land outside the
 * frame even when the polygon bbox itself just barely fits.
 *
 * On a phone the whole province needs a lower zoom than `VIEW_LIMITS.minZoom`.
 * The returned `minZoom` follows the fit there, so deck.gl never clamps the
 * camera to a zoom this position was not computed for.
 */
export function fitOverview(bbox: Bbox, labelPoints: readonly LngLat[], size: Size, mode: MapDisplayMode = "terrain", frame: FrameOptions = {}): OverviewViewState {
  const points = [...(frame.outline ?? bboxCorners(bbox)), ...labelPoints];
  const pitch = mode === "road" ? frame.pitch ?? 0 : OVERVIEW_PITCH;
  const { longitude, latitude, zoom } = fitViewToPoints(points, size, {
    pitch,
    bearing: OVERVIEW_BEARING,
    padding: mode === "road" ? 16 : 60,
    minZoom: mode === "road" ? OVERVIEW_FLOOR_ZOOM : VIEW_LIMITS.minZoom,
    maxZoom: VIEW_LIMITS.maxZoom,
    insets: frame.insets,
    corner: cornerOf(frame.legend),
  });
  return {
    longitude,
    latitude,
    zoom,
    pitch,
    bearing: OVERVIEW_BEARING,
    ...VIEW_LIMITS,
    minZoom: Math.min(VIEW_LIMITS.minZoom, zoom),
    maxZoom: mode === "road" ? 18 : 14,
  };
}

type RegionViewState = OverviewViewState & {
  transitionInterpolator: FlyToInterpolator;
  transitionDuration: "auto";
};

const FIT_REGION_PITCH = 58;

/** Air above and below a 시군: less of it where the controls leave little height, or there would be nothing but air. */
const regionPadding = ({ height }: Size, { top, bottom }: MapInsets) => Math.min(80, (height - top - bottom) / 5);

export interface FitRegionOptions extends FrameOptions {
  mode?: MapDisplayMode;
  /**
   * Task B — the region top-face height CEILING (meters, same units as
   * `getElevation`) to also frame, e.g. `ELEVATION_MAX` (src/lib/scales.ts).
   * Deliberately a fixed constant, not the region's CURRENT (indicator-
   * dependent) height: `flyTo` (useCamera.ts) only re-fits the camera when
   * `selectedCode` changes, not on every indicator switch — fitting to the
   * tallest a bar can EVER get keeps the same fitted camera valid (top face
   * still on-screen) no matter which indicator the user picks afterward,
   * without needing to re-fly. Omitted/0 -> ground-only containment (the
   * pre-Task-B behavior).
   */
  maxElevation?: number;
}

/**
 * Computes the camera view state that flies to a single selected region's
 * bbox (pitch 58, closer padding, capped zoom). Wired up by useCamera.ts's
 * `flyTo`, called whenever `selectedCode` changes (or is re-selected).
 *
 * Task B — height-aware containment: checks all 8 points (the bbox's 4
 * corners at BOTH z=0 and z=`opts.maxElevation`), not just the flat 4-point
 * footprint — see `FitRegionOptions.maxElevation`'s doc comment for why a
 * ground-only fit isn't enough once the camera is pitched.
 */
export function fitRegion(bbox: Bbox, size: Size, opts?: FitRegionOptions): RegionViewState {
  const mode = opts?.mode ?? "terrain";
  const maxElevation = mode === "road" ? 0 : opts?.maxElevation ?? 0;
  const points = opts?.outline ?? bboxCorners3D(bbox, [0, maxElevation]);
  const pitch = mode === "road" ? opts?.pitch ?? 0 : FIT_REGION_PITCH;
  const { longitude, latitude, zoom } = fitViewToPoints(points, size, {
    pitch,
    bearing: OVERVIEW_BEARING,
    padding: regionPadding(size, opts?.insets ?? NO_INSETS),
    minZoom: VIEW_LIMITS.minZoom,
    maxZoom: 12,
    insets: opts?.insets,
    corner: cornerOf(opts?.legend),
  });
  return {
    longitude,
    latitude,
    zoom,
    pitch,
    bearing: OVERVIEW_BEARING,
    ...VIEW_LIMITS,
    maxZoom: mode === "road" ? 18 : 14,
    transitionInterpolator: new FlyToInterpolator({ speed: 1.5 }),
    transitionDuration: "auto",
  };
}
