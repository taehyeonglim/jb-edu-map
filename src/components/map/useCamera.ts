"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FlyToInterpolator, WebMercatorViewport } from "@deck.gl/core";
import type { HudLayout } from "./useHudLayout";
import { outlineOf, unionBbox } from "@/lib/geo/geo";
import { fitOverview, fitRegion, sameView, SCHOOL_ZOOM } from "./camera";
import { scenePitch, type Look } from "./scene";
import { pillarOnScreen } from "@/components/world/scale";
import type { RegionsFeatureCollection } from "@/lib/data/types";
import { hasCoordinates, type PositionedSchool } from "@/lib/schools/filter";
import type { School } from "@/lib/schools/types";

/** Keep the interpolator and controller's zoom-derived pitch identical.
 * Changing pitch after interpolation would interrupt deck.gl's own flight. */
class SceneFlyToInterpolator extends FlyToInterpolator {
  constructor(private look: Look, private mobile: boolean) { super({ speed: 1.5 }); }
  override interpolateProps(...args: Parameters<FlyToInterpolator["interpolateProps"]>) {
    const view = super.interpolateProps(...args);
    return { ...view, pitch: scenePitch(this.look, view.zoom, this.mobile), bearing: 0 };
  }
}

type OverviewViewState = ReturnType<typeof fitOverview>;
export type CameraViewState = OverviewViewState & {
  transitionInterpolator?: FlyToInterpolator;
  transitionDuration?: number | "auto";
  _nonce: number;
};

type Room = Pick<HudLayout, "size" | "insets" | "legend" | "peek"> & {
  /** Space kept free above the land for the pillars that stand on it. */
  headroom?: number;
};
/** What the app framed last. */
type Shot = "overview" | "region" | "school";

const roomKey = ({ insets, legend, peek, headroom }: Room) => JSON.stringify([insets, legend, peek, headroom]);

/** What the province or a 시군 may use: above the summary bar too, on a phone. */
const frameAround = ({ size, insets, legend, peek, headroom = 0 }: Room) => ({
  insets: {
    ...insets,
    top: insets.top + headroom,
    bottom: peek ? Math.max(insets.bottom, size.height - peek.top + 12) : insets.bottom,
  },
  legend,
});

/** What the card of a school takes below it, gap included: all of it, and the least that still tells something. */
const CARD_BELOW = { most: 342, least: 190 };

/**
 * Puts a school in the lower part of the free area, leaving room for its card
 * above. A phone has none beside it, so under a pillar the card goes below.
 */
function frameSchool(school: { longitude: number; latitude: number; zoom: number }, { size, insets, legend, headroom = 0 }: Room, pitch: number, mobile: boolean, share: number) {
  const floor = size.height - Math.max(insets.bottom, legend ? size.height - legend.top + 12 : 0);
  const viewport = new WebMercatorViewport({ ...school, ...size, pitch, bearing: 0 });
  const x = insets.left + (size.width - insets.left - insets.right) / 2;
  let y = insets.top + headroom + Math.max(80, floor - insets.top - headroom) * (mobile ? 0.9 : 0.65);
  if (mobile && share > 0) {
    const { foot, top } = pillarOnScreen(viewport, { lng: school.longitude, lat: school.latitude }, share);
    y = Math.min(Math.max(insets.top + foot[1] - top[1], floor - CARD_BELOW.most), floor - CARD_BELOW.least);
  }
  return viewport.panByPosition([school.longitude, school.latitude], [x, y]);
}

export function useCamera(
  layout: Room | null,
  regions: RegionsFeatureCollection,
  selectedCode: string | null,
  reduceMotion: boolean,
  selectedSchool: School | null = null,
  /** A new number flies to what is chosen once more, even if nothing about the choice has changed. */
  flight = 0,
  look: Look = "city",
  mobile = false,
  /** Share of the full height of the pillar on a school, where pillars are drawn. */
  pillarShare: ((school: PositionedSchool) => number) | null = null,
) {
  const [cameraViewState, setCameraViewState] =
    useState<CameraViewState | null>(null);
  const [reselectNonce, setReselectNonce] = useState(0);
  const latest = useRef<CameraViewState | null>(null);
  const previous = useRef<{
    code: string | null;
    schoolId: string | null;
    flight: number;
    reselect: number;
    look: Look;
    mobile: boolean;
    layout: Room;
    overview: OverviewViewState;
    shot: Shot;
    view: OverviewViewState;
  } | null>(null);
  const sequence = useRef(0);
  const reselect = useCallback(() => setReselectNonce((n) => n + 1), []);
  const rememberViewState = useCallback((view: Record<string, unknown>) => {
    latest.current = { ...latest.current, ...view } as CameraViewState;
  }, []);

  // Late layout shifts while the page is still opening may move the map; once
  // the user has done anything, opening a panel or the legend must not.
  const touched = useRef(false);
  useEffect(() => {
    const touch = () => { touched.current = true; };
    const events = ["pointerdown", "wheel", "keydown"] as const;
    const options = { capture: true, passive: true };
    events.forEach((name) => window.addEventListener(name, touch, options));
    return () => events.forEach((name) => window.removeEventListener(name, touch, options));
  }, []);

  const outline = useMemo(() => outlineOf(regions.features), [regions]);
  /** The one definition of "the whole province", used on load and by 전체보기. */
  const overview = useMemo(
    () =>
      layout
        ? fitOverview(
            unionBbox(regions.features),
            regions.features.map((f) => f.properties.labelPoint),
            layout.size,
            "road",
            { ...frameAround(layout), pitch: scenePitch(look, 0, mobile), outline },
          )
        : null,
    [layout, regions, outline, look, mobile],
  );

  useEffect(() => {
    if (!layout || !overview) return;
    const before = previous.current;
    const current = latest.current;
    const region = regions.features.find((f) => f.properties.code === selectedCode);
    const located = selectedSchool && hasCoordinates(selectedSchool) ? selectedSchool : null;

    let shot: Shot | null = null;
    const asked = !before || before.flight !== flight;
    if (located && (asked || before.schoolId !== selectedSchool!.id)) shot = "school";
    else if (asked || before.code !== selectedCode || before.reselect !== reselectNonce) shot = region ? "region" : "overview";
    const chosen = shot !== null;

    // Nothing new was chosen but the room changed: reframe the same shot,
    // unless the user has moved the map away from where the app put it.
    if (!shot && before) {
      const resized = before.layout.size.width !== layout.size.width || before.layout.size.height !== layout.size.height;
      if (resized || (!touched.current && roomKey(before.layout) !== roomKey(layout)))
        shot = sameView(current, before.overview) ? "overview" : sameView(current, before.view) ? before.shot : null;
    }

    let target: OverviewViewState | null = null;
    if (shot === "school" && located) {
      const zoom = Math.min(18, Math.max(current?.zoom ?? 0, SCHOOL_ZOOM));
      const spot = { longitude: located.lng, latitude: located.lat, zoom };
      target = { ...overview, zoom, ...frameSchool(spot, layout, scenePitch(look, zoom, mobile), mobile, pillarShare?.(located) ?? 0) };
    } else if (shot === "region" && region) {
      target = {
        ...fitRegion(region.properties.bbox, layout.size, {
          mode: "road", ...frameAround(layout), pitch: scenePitch(look, 0, mobile), outline: outlineOf([region]),
        }),
        minZoom: overview.minZoom,
      };
    } else if (shot) {
      target = overview;
    }
    const sceneOnly = !target && current && (before?.look !== look || before?.mobile !== mobile);

    previous.current = {
      look, mobile, layout, overview,
      schoolId: selectedSchool?.id ?? null,
      code: selectedCode,
      flight,
      reselect: reselectNonce,
      shot: shot ?? before?.shot ?? "overview",
      view: target ?? before?.view ?? overview,
    };
    const from = target ?? (sceneOnly ? current : null);
    if (!from || (!chosen && !sceneOnly && sameView(from, current))) return;
    const next: CameraViewState = {
      ...from,
      pitch: scenePitch(look, from.zoom, mobile),
      bearing: 0,
      transitionInterpolator: new SceneFlyToInterpolator(look, mobile),
      transitionDuration: reduceMotion || !current || (!chosen && !sceneOnly) ? 0 : 550,
      _nonce: ++sequence.current,
    };
    latest.current = next;
    setCameraViewState(next);
  }, [
    layout,
    overview,
    regions,
    selectedCode,
    selectedSchool,
    flight,
    reselectNonce,
    reduceMotion,
    look, mobile, pillarShare,
  ]);

  return { overview, cameraViewState, reselect, rememberViewState };
}
