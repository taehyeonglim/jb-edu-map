"use client";

import { useMemo, useState } from "react";
import { parseAsStringLiteral, useQueryState } from "nuqs";

import { useReconnects } from "@/lib/offline/state";
import { afterFilterUpdate } from "@/lib/state/filterHistory";
import { readBasemapPref, writeBasemapPref, type BasemapMode } from "./basemapPref";
import { readEmdPref, writeEmdPref } from "./emdPref";
import { makeBasemapLayer } from "./layers/basemapLayer";
import type { MapOverlayItem } from "./MapOverlay";
import { SCENE_NAMES, type Scene } from "./scene";

export type SchoolChart = "auto" | "columns" | "dots";

// Inlined at build time. An empty string is the same as no key.
const VWORLD_KEY = process.env.NEXT_PUBLIC_VWORLD_KEY;

/** What the visitor chose in 지도 설정, and the controls to choose it with. */
export function useMapSettings({ scene, setScene, sceneChoice, regionMetric }: {
  scene: Scene;
  setScene: (scene: Scene) => void;
  /** Whether the raised scene can be offered at all. */
  sceneChoice: boolean;
  /** The indicator has no value per school, so school positions are only an extra. */
  regionMetric: boolean;
}) {
  const [schoolChart, setSchoolChart] = useQueryState(
    "schoolChart",
    parseAsStringLiteral(["auto", "columns", "dots"] as const)
      .withDefault("auto")
      .withOptions({ history: "push", shallow: true }),
  );
  const [showSchoolNames, setShowSchoolNames] = useState(true);
  const [showContextSchools, setShowContextSchools] = useState(false);
  const [emdEnabled, setEmdEnabled] = useState(readEmdPref);
  const [chosenBasemap, setBasemap] = useState(readBasemapPref);
  const basemap: BasemapMode = VWORLD_KEY ? chosenBasemap : "off";
  const reconnects = useReconnects();
  const [roadless, setRoadless] = useState(false);
  const basemapLayer = useMemo(() => {
    if (!VWORLD_KEY || basemap === "off") return null;
    const had = new Set<boolean>();
    return makeBasemapLayer(VWORLD_KEY, basemap, reconnects, (loaded) => setRoadless(!had.add(loaded).has(true)));
  }, [basemap, reconnects]);

  const items = useMemo<MapOverlayItem[]>(() => {
    const list: MapOverlayItem[] = [];
    if (VWORLD_KEY) list.push({
      kind: "segmented",
      id: "basemap",
      label: "배경 지도",
      value: basemap,
      options: [
        { value: "night", label: "야간" },
        { value: "satellite", label: "위성" },
        { value: "base", label: "일반" },
        { value: "off", label: "끄기" },
      ],
      onChange: (value) => {
        setBasemap(value as BasemapMode);
        writeBasemapPref(value as BasemapMode);
      },
    });
    if (sceneChoice) list.push({
      kind: "segmented",
      id: "scene",
      label: "지도 표현",
      value: scene,
      options: [
        { value: "city", label: SCENE_NAMES.city },
        { value: "flat", label: SCENE_NAMES.flat },
      ],
      onChange: (value) => setScene(value as Scene),
    });
    list.push({
      kind: "segmented",
      id: "school-chart",
      label: "학교 표현",
      value: schoolChart,
      options: [
        { value: "auto", label: "자동" },
        { value: "columns", label: "원통" },
        { value: "dots", label: "점" },
      ],
      onChange: (value) => {
        afterFilterUpdate(() => { void setSchoolChart(value as SchoolChart); });
      },
    });
    if (regionMetric) list.push({
      id: "school-locations",
      label: "학교 위치 보기",
      pressed: showContextSchools,
      onToggle: () => setShowContextSchools((value) => !value),
    });
    list.push({
      id: "school-names",
      label: "학교명",
      pressed: showSchoolNames,
      onToggle: () => setShowSchoolNames((value) => !value),
    });
    list.push({
      id: "emd",
      label: "읍면동 경계",
      pressed: emdEnabled,
      onToggle: () => setEmdEnabled((old) => {
        writeEmdPref(!old);
        return !old;
      }),
    });
    return list;
  }, [basemap, scene, setScene, sceneChoice, schoolChart, setSchoolChart, regionMetric, showContextSchools, showSchoolNames, emdEnabled]);

  return {
    schoolChart, showSchoolNames, showContextSchools, emdEnabled, basemap, basemapLayer, items,
    /** Whether there is a road map. Without a connection, or while VWorld is down, not a single tile arrives. */
    roads: basemap !== "off" && !roadless,
  };
}
