"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FlyToInterpolator, WebMercatorViewport } from "@deck.gl/core";
import type { HudLayout } from "./useHudLayout";
import { unionBbox } from "@/lib/geo/geo";
import { fitOverview, fitRegion, sameView, SCHOOL_ZOOM } from "./camera";
import { scenePitch, type Scene } from "./scene";
import type { RegionsFeatureCollection } from "@/lib/data/types";
import type { School } from "@/lib/schools/types";

/** Keep the interpolator and controller's zoom-derived pitch identical.
 * Changing pitch after interpolation would interrupt deck.gl's own flight. */
class SceneFlyToInterpolator extends FlyToInterpolator {
  constructor(private scene: Scene, private mobile: boolean) { super({ speed: 1.5 }); }
  override interpolateProps(...args: Parameters<FlyToInterpolator["interpolateProps"]>) {
    const view = super.interpolateProps(...args);
    return { ...view, pitch: scenePitch(this.scene, view.zoom, this.mobile), bearing: 0 };
  }
}

type OverviewViewState = ReturnType<typeof fitOverview>;
export type CameraViewState = OverviewViewState & {
  transitionInterpolator?: FlyToInterpolator;
  transitionDuration?: number | "auto";
  _nonce: number;
};

type Room = Pick<HudLayout, "size" | "insets" | "legend" | "peek">;
/** What the app framed last. */
type Shot = "overview" | "region" | "school";

const roomKey = ({ insets, legend, peek }: Room) => JSON.stringify([insets, legend, peek]);

/** What the province or a 시군 may use: above the summary bar too, on a phone. */
const frameAround = ({ size, insets, legend, peek }: Room) => ({
  insets: peek ? { ...insets, bottom: Math.max(insets.bottom, size.height - peek.top + 12) } : insets,
  legend,
});

/** Puts a school in the lower part of the free area, leaving room for its card above. A phone has none beside it. */
function frameSchool(school: { longitude: number; latitude: number; zoom: number }, { size, insets, legend }: Room, pitch: number, mobile: boolean) {
  const bottom = Math.max(insets.bottom, legend ? size.height - legend.top + 12 : 0);
  const x = insets.left + (size.width - insets.left - insets.right) / 2;
  const y = insets.top + Math.max(80, size.height - insets.top - bottom) * (mobile ? 0.9 : 0.65);
  return new WebMercatorViewport({ ...school, ...size, pitch, bearing: 0 })
    .panByPosition([school.longitude, school.latitude], [x, y]);
}

export function useCamera(
  layout: Room | null,
  regions: RegionsFeatureCollection,
  selectedCode: string | null,
  reduceMotion: boolean,
  selectedSchool: School | null = null,
  focusNonce = 0,
  scene: Scene = "city",
  mobile = false,
) {
  const [cameraViewState, setCameraViewState] =
    useState<CameraViewState | null>(null);
  const [reselectNonce, setReselectNonce] = useState(0);
  const latest = useRef<CameraViewState | null>(null);
  const previous = useRef<{
    code: string | null;
    schoolId: string | null;
    focus: number;
    reselect: number;
    scene: Scene;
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

  /** The one definition of "the whole province", used on load and by 전체보기. */
  const overview = useMemo(
    () =>
      layout
        ? fitOverview(
            unionBbox(regions.features),
            regions.features.map((f) => f.properties.labelPoint),
            layout.size,
            "road",
            { ...frameAround(layout), pitch: scenePitch(scene, 0, mobile) },
          )
        : null,
    [layout, regions, scene, mobile],
  );

  useEffect(() => {
    if (!layout || !overview) return;
    const before = previous.current;
    const current = latest.current;
    const region = regions.features.find((f) => f.properties.code === selectedCode);
    const located = selectedSchool?.lat != null && selectedSchool.lng != null
      ? { longitude: selectedSchool.lng, latitude: selectedSchool.lat }
      : null;

    let shot: Shot | null = null;
    if (located && (!before || before.focus !== focusNonce || before.schoolId !== selectedSchool!.id)) shot = "school";
    else if (!before || before.code !== selectedCode || before.reselect !== reselectNonce) shot = region ? "region" : "overview";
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
      target = { ...overview, zoom, ...frameSchool({ ...located, zoom }, layout, scenePitch(scene, zoom, mobile), mobile) };
    } else if (shot === "region" && region) {
      target = {
        ...fitRegion(region.properties.bbox, layout.size, {
          mode: "road", ...frameAround(layout), pitch: scenePitch(scene, 0, mobile),
        }),
        minZoom: overview.minZoom,
      };
    } else if (shot) {
      target = overview;
    }
    const sceneOnly = !target && current && (before?.scene !== scene || before?.mobile !== mobile);

    previous.current = {
      scene, mobile, layout, overview,
      schoolId: selectedSchool?.id ?? null,
      code: selectedCode,
      focus: focusNonce,
      reselect: reselectNonce,
      shot: shot ?? before?.shot ?? "overview",
      view: target ?? before?.view ?? overview,
    };
    const from = target ?? (sceneOnly ? current : null);
    if (!from || (!chosen && !sceneOnly && sameView(from, current))) return;
    const next: CameraViewState = {
      ...from,
      pitch: scenePitch(scene, from.zoom, mobile),
      bearing: 0,
      transitionInterpolator: new SceneFlyToInterpolator(scene, mobile),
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
    focusNonce,
    reselectNonce,
    reduceMotion,
    scene, mobile,
  ]);

  return { overview, cameraViewState, reselect, rememberViewState };
}
