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
  transitionEasing?: (t: number) => number;
  _nonce: number;
};

/** How long the map flies to what has been chosen: quickly at work, slowly enough to follow in 이야기. */
const FLIGHT_MS = { plain: 550, told: 2600 };
const easeInOut = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2);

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

/** What the card takes to the right of a school: itself, and the notes about the map in the corner. */
const CARD_BESIDE = 542;

/** What the notes about the map take of a phone, from the top right corner of its free area. */
const NOTES = { width: 243, height: 113 };

/** The name of a school, under the foot of its pillar. */
const NAME_BELOW = 48;

/** A phone on its side: the card of a school stands beside it. */
const onItsSide = ({ width, height }: Room["size"]) => height <= 480 && width > height;
/** On a phone the card stands so close to the pillar of a school that it covers the name there. It says the name itself. */
export const cardSaysName = (size: Room["size"], mobile: boolean, share: number) => share > 0 && (mobile || onItsSide(size));

/**
 * Puts a school in the lower part of the free area, leaving room for its card
 * above. A phone has none beside it, so under a pillar the card goes below,
 * and on a short screen the school stands to the left of the notes.
 * On its side a phone has only that, so the school moves over to the left.
 * Without a card (`alone`) the pillar stands in the middle.
 */
function frameSchool(school: { longitude: number; latitude: number; zoom: number }, { size, insets, legend, headroom = 0 }: Room, pitch: number, mobile: boolean, share: number, alone: boolean) {
  const floor = size.height - Math.max(insets.bottom, legend ? size.height - legend.top + 12 : 0);
  const viewport = new WebMercatorViewport({ ...school, ...size, pitch, bearing: 0 });
  const low = onItsSide(size);
  const right = size.width - insets.right;
  let x = low && !alone ? Math.max(100, Math.min((insets.left * 2 + right) / 3, right - CARD_BESIDE)) : (insets.left + right) / 2;
  let y = insets.top + headroom + Math.max(80, floor - insets.top - headroom) * (mobile ? 0.9 : 0.65);
  const { foot, top } = pillarOnScreen(viewport, { lng: school.longitude, lat: school.latitude }, share);
  const length = foot[1] - top[1];
  if (alone || low) y = Math.min((insets.top + floor + length) / 2, floor - NAME_BELOW);
  else if (mobile && share > 0) {
    y = Math.min(Math.max(insets.top + length, floor - CARD_BELOW.most), floor - CARD_BELOW.least);
    if (y < insets.top + NOTES.height + 20) {
      // Its card has to go below the notes anyway, so this costs the card nothing.
      x = (insets.left + right - NOTES.width) / 2;
      y = insets.top + NOTES.height - 8;
    }
  }
  return viewport.panByPosition([school.longitude, school.latitude], [x, y]);
}

export function useCamera({
  layout, regions, selectedCode, reduceMotion, selectedSchool = null, flight = 0, look, mobile, pillarShare = null, telling = false, asking = false,
}: {
  layout: Room | null;
  regions: RegionsFeatureCollection;
  selectedCode: string | null;
  reduceMotion: boolean;
  selectedSchool?: School | null;
  /** A new number flies to what is chosen once more, even if nothing about the choice has changed. */
  flight?: number;
  look: Look;
  mobile: boolean;
  /** Share of the full height of the pillar on a school, where pillars are drawn. */
  pillarShare?: ((school: PositionedSchool) => number) | null;
  /** 이야기 is open: the map takes its time, and stays in the frame that the text leaves. */
  telling?: boolean;
  /** 지도에게 묻기 is open: the map stays in the frame that the answers leave. */
  asking?: boolean;
}) {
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
  /** The user has moved the map since the app last framed it. */
  const moved = useRef(false);
  const rememberViewState = useCallback((view: Record<string, unknown>, byHand = true) => {
    latest.current = { ...latest.current, ...view } as CameraViewState;
    if (byHand) moved.current = true;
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

  // The story and the answers take a part of the screen for as long as they are open. The shot follows, up to and including the first change after them.
  const follows = useRef(false);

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
    const shared = telling || asking;
    if (shared) follows.current = true;
    let told = telling;
    if (!shot && before) {
      const resized = before.layout.size.width !== layout.size.width || before.layout.size.height !== layout.size.height;
      const otherRoom = roomKey(before.layout) !== roomKey(layout);
      if (resized || (otherRoom && (!touched.current || follows.current)))
        shot = sameView(current, before.overview) ? "overview" : !moved.current || sameView(current, before.view) ? before.shot : null;
      // Its card is closed: there is nothing left to frame, and the map stays at the place.
      if (shot === "school" && !located) shot = null;
      if (otherRoom && follows.current) { told = true; follows.current = shared; }
    }

    let target: OverviewViewState | null = null;
    if (shot === "school" && located) {
      const zoom = Math.min(18, Math.max(current?.zoom ?? 0, SCHOOL_ZOOM));
      const spot = { longitude: located.lng, latitude: located.lat, zoom };
      target = { ...overview, zoom, ...frameSchool(spot, layout, scenePitch(look, zoom, mobile), mobile, pillarShare?.(located) ?? 0, telling || (asking && layout.size.width < 1024)) };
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
    // Another tilt alone keeps the place that the user has moved to; a map that is still flying keeps where it is going.
    const from = target ?? (sceneOnly ? (moved.current || !before ? current : before.view) : null);
    if (!from || (!chosen && !sceneOnly && sameView(from, current))) return;
    const next: CameraViewState = {
      ...from,
      pitch: scenePitch(look, from.zoom, mobile),
      bearing: 0,
      transitionInterpolator: new SceneFlyToInterpolator(look, mobile),
      transitionDuration: reduceMotion || !current || (!chosen && !sceneOnly && !told) ? 0 : telling ? FLIGHT_MS.told : FLIGHT_MS.plain,
      transitionEasing: telling ? easeInOut : undefined,
      _nonce: ++sequence.current,
    };
    latest.current = next;
    if (target) moved.current = false;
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
    look, mobile, pillarShare, telling, asking,
  ]);

  return { overview, cameraViewState, reselect, rememberViewState };
}
