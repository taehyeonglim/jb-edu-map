"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import DeckGL, { type DeckGLRef } from "@deck.gl/react";
import { MapView, type MapViewState, type ViewStateChangeParameters } from "@deck.gl/core";
import { DarkGlassTheme, ResetViewWidget, ZoomWidget } from "@deck.gl/widgets";
import "@deck.gl/widgets/stylesheet.css";

import OfflineNotice from "@/components/offline/OfflineNotice";
import type { MapViewport } from "@/components/world/cameraSync";
import { marksFor, placeKey } from "@/components/world/marks";
import { STREET_FROM } from "@/components/world/scale";
import { useTurnover } from "@/components/world/useTurnover";
import { useWorld } from "@/components/world/useWorld";
import WorldCanvas, { type WorldHandle } from "@/components/world/WorldCanvas";
import { useBundle } from "@/lib/data/DataProvider";
import type { RegionCode } from "@/lib/geo/regions";
import { useYear } from "@/lib/history/YearProvider";
import { indicatorById } from "@/lib/indicators/registry";
import type { EducationIssuesFile, IssueMapModel } from "@/lib/issues/types";
import { marksOf } from "@/lib/legend";
import { buildMapMetric, metricSchoolLabel, metricSchoolLabelCharset, type MapMetricSpec } from "@/lib/mapMetrics";
import { useOnline } from "@/lib/offline/state";
import { ACTIVE_PROFILE } from "@/lib/profiles";
import { chartHeight, schoolChartMetric } from "@/lib/schools/chart";
import { hasCoordinates, type PositionedSchool } from "@/lib/schools/filter";
import type { School } from "@/lib/schools/types";
import { HUD_THEME, THEME } from "@/lib/theme";
import { useReducedMotion } from "@/lib/useReducedMotion";
import BuildingStatus from "./BuildingStatus";
import { byHand, CONTROLLER, SCHOOL_ZOOM, VIEW_LIMITS } from "./camera";
import ContextLostNotice from "./ContextLostNotice";
import { makeMapLayers } from "./layers/mapLayers";
import MapLegend from "./MapLegend";
import MapOverlay from "./MapOverlay";
import { scenePitch, type Look } from "./scene";
import SchoolHud from "./SchoolHud";
import { useBuildings } from "./useBuildings";
import { cardSaysName, useCamera } from "./useCamera";
import { useEmdBoundaries } from "./useEmdBoundaries";
import { useFontGate } from "./useFontGate";
import { useGpu } from "./useGpu";
import { useHudLayout } from "./useHudLayout";
import { useMapSettings } from "./useMapSettings";
import { useMapTooltip } from "./useMapTooltip";
import { useMobile } from "./useMobile";
import { useRegionKeyboardNav } from "./useRegionKeyboardNav";
import { useRegionTexts } from "./useRegionTexts";
import { useRenderSignals } from "./useRenderSignals";
import { useScene } from "./useScene";
import { useSchoolPicking } from "./useSchoolPicking";
import { useShoot, type Shoot } from "./useShoot";
import { SCHOOL_LABEL_MIN_ZOOM, useVisibleLabels } from "./useVisibleLabels";

/** No "기준일" and no date here: both belong to the statistics, not to the tiles below them. */
const BASEMAP_ATTRIBUTION = "배경지도 © 국토교통부 브이월드(VWorld)";
/** The full wording of the providers is in the README; the map has room for the names. */
const TERRAIN_ATTRIBUTION = "지형 음영: Mapzen Terrain Tiles(USGS·NOAA) 가공";
/** Pillars rise above the ground that the camera frames. */
const PILLAR_ROOM = { desktop: 64, phone: 90 };
/** Farther out than this, a hint about buildings would only be in the way of the scene. */
const BUILDINGS_HINT_FROM = 11;

// Module constants: a new object on every render would make deck.gl and React compare for nothing.
const VIEW = new MapView();
const WIDGET_THEME_STYLE: CSSProperties = {
  ...DarkGlassTheme,
  "--widget-margin": "16px",
  "--button-size": "46px",
  "--button-corner-radius": `${HUD_THEME.radius}px`,
  "--button-background": HUD_THEME.panelFill,
  "--button-stroke": HUD_THEME.border,
  "--button-icon-idle": THEME.inkMuted,
  "--button-icon-hover": THEME.accent,
  "--button-shadow": "0 0 18px rgba(67,207,224,.08)",
} as CSSProperties;

/** Without a level of its own, the map lets the light of the scene in between its canvas and its buttons. */
const BETWEEN = { zIndex: "auto" };

const getCursor = ({ isDragging, isHovering }: { isDragging: boolean; isHovering: boolean }) =>
  isDragging ? "grabbing" : isHovering ? "pointer" : "grab";

export interface DeckMapProps {
  mapMetric?: MapMetricSpec;
  compareCode?: RegionCode | null;
  emphasizeZero?: boolean;
  issueModel?: IssueMapModel | null;
  schoolFacts?: EducationIssuesFile | null;
  schools?: School[];
  /** The same without the filter by 시군. The city scene dims the others instead of dropping them. */
  provinceSchools?: School[];
  /** Counts the commands that name a place, so that the camera also flies when the choice stays the same. */
  flight?: number;
  /** 이야기 is open and leads the map. */
  telling?: boolean;
  /** 지도에게 묻기 is open and shares the screen with the map. */
  asking?: boolean;
  /** Counts how often the lights have to come down once more. */
  arrival?: number;
  /** Tells whether this map draws one light per student. */
  onLights?: (lights: boolean) => void;
  /** Tells whether there is a live map, which can be asked for a picture. */
  onLive?: (live: boolean) => void;
  shoot?: Shoot | null;
  statisticsVisible?: boolean;
  interactionBlocked?: boolean;
  indicatorId: string;
  /** The address is the only place the selection lives; the map shows it and asks for changes. */
  selectedCode: RegionCode | null;
  /** Called with a 시군 to choose it, or null to let go of it (Esc, or a click beside the province). */
  onSelect: (code: RegionCode | null) => void;
  highlightedSchoolId: string | null;
  /** That school as of the survey on screen. It may not be among `schools`: its card stays while the years change. */
  selectedSchool: School | null;
  onHighlightSchool: (id: string | null, origin?: "map") => void;
  onSchoolStatistics?: (code: RegionCode) => void;
}

/**
 * The live map. This component only connects its parts: the layers are put
 * together in layers/mapLayers.ts, presses are read in useSchoolPicking, and
 * useRenderSignals reports what the frames say.
 */
export default function DeckMap({
  indicatorId,
  selectedCode,
  onSelect,
  highlightedSchoolId,
  selectedSchool,
  onHighlightSchool,
  onSchoolStatistics,
  schools,
  provinceSchools,
  flight = 0,
  telling = false,
  asking = false,
  arrival = 0,
  onLights,
  onLive,
  shoot = null,
  statisticsVisible = false,
  interactionBlocked = false,
  issueModel = null,
  schoolFacts = null,
  mapMetric,
  compareCode = null,
  emphasizeZero = false,
}: DeckMapProps) {
  const def = indicatorById(indicatorId);
  if (!def) throw new Error(`DeckMap: unknown indicatorId "${indicatorId}"`);
  const bundle = useBundle();
  const { years } = useYear();
  const mobile = useMobile();
  const reduceMotion = useReducedMotion();
  const containerRef = useRef<HTMLDivElement>(null);
  const deckRef = useRef<DeckGLRef | null>(null);
  const hudLayout = useHudLayout(containerRef);
  const gpu = useGpu(containerRef);
  const { scene, setScene, enabled: sceneChoice } = useScene();
  const world = useWorld(scene === "city", reduceMotion);
  const online = useOnline();
  const { able } = world;
  useEffect(() => {
    onLights?.(able);
    return () => onLights?.(false);
  }, [onLights, able]);
  const live = !gpu.contextLost;
  useEffect(() => {
    onLive?.(live);
    return () => onLive?.(false);
  }, [onLive, live]);
  const look: Look = world.on ? "world" : scene;

  // ---- what is measured
  const metric = useMemo(
    () => mapMetric ?? buildMapMetric(bundle, indicatorId, issueModel, schoolFacts),
    [mapMetric, bundle, indicatorId, issueModel, schoolFacts],
  );
  const chartMetric = useMemo(
    () => schoolChartMetric(indicatorId, issueModel?.metric, schoolFacts),
    [indicatorId, issueModel, schoolFacts],
  );
  const positionedSchools = useMemo(
    () => (schools ?? bundle.schools.schools).filter(hasCoordinates),
    [schools, bundle.schools],
  );
  const settings = useMapSettings({ scene, setScene, sceneChoice, regionMetric: metric.kind === "region" });
  const { schoolChart } = settings;
  const pointsVisible = metric.kind !== "region" || settings.showContextSchools;

  // ---- the city scene
  const worldRef = useRef<WorldHandle | null>(null);
  const sceneSchools = useMemo(() => provinceSchools?.filter(hasCoordinates) ?? positionedSchools, [provinceSchools, positionedSchools]);
  const view = useMemo(() => world.on ? {
    marks: marksFor({ metric, chart: schoolChart, selectedCode, compareCode, chosenId: highlightedSchoolId, schools: sceneSchools }),
    selectedCode, compareCode, arrival,
  } : null, [world.on, metric, schoolChart, selectedCode, compareCode, arrival, highlightedSchoolId, sceneSchools]);
  const raised = view && view.marks.kind !== "none" ? view.marks.kind : null;
  const pillarShare = useMemo(() => {
    if (!view) return null;
    const { peak, reach, schools: marks } = view.marks;
    const shares = new Map(marks.map(({ key, value }) => [key, Math.min(1, value / peak) * reach]));
    return (school: PositionedSchool) => shares.get(placeKey(school)) ?? 0;
  }, [view]);
  const currentViewport = useCallback(() => deckRef.current?.deck?.getViewports()[0] as unknown as MapViewport | undefined, []);
  const redraw = useCallback(() => { deckRef.current?.deck?.redraw("city scene"); }, []);
  // Always a function: deck.gl calls it without asking, so undefined would break the map.
  const onBeforeRender = useCallback(() => {
    const viewport = worldRef.current && currentViewport();
    if (viewport) worldRef.current?.draw(viewport);
  }, [currentViewport]);

  // ---- camera and choosing
  // `regions`, not `regionsMain`: its bbox covers the islands too, so none is cut off.
  const cameraLayout = useMemo(
    () => (world.on && hudLayout ? { ...hudLayout, headroom: mobile ? PILLAR_ROOM.phone : PILLAR_ROOM.desktop } : hudLayout),
    [world.on, hudLayout, mobile],
  );
  const { overview, cameraViewState, reselect, rememberViewState } = useCamera({
    layout: cameraLayout, regions: bundle.regions, selectedCode, reduceMotion, selectedSchool, flight, look, mobile, pillarShare, telling, asking,
  });
  // 지도 설정 closes by itself when another school is chosen.
  const [settingsPanel, setSettingsPanel] = useState({ schoolId: highlightedSchoolId, open: false });
  const settingsOpen = settingsPanel.schoolId === highlightedSchoolId && settingsPanel.open;
  const setSettingsOpen = useCallback((open: boolean) => setSettingsPanel({ schoolId: highlightedSchoolId, open }), [highlightedSchoolId]);
  const selectSchool = useCallback(
    (id: string) => { setSettingsOpen(false); onHighlightSchool(id, "map"); },
    [onHighlightSchool, setSettingsOpen],
  );
  const { selectRegion, onDeckClick, pressHandlers, pillarUnder, regionUnder } = useSchoolPicking({
    deckRef,
    schools: positionedSchools,
    sceneSchools,
    pillarShare,
    mobile,
    // On the plain overview a press chooses the 시군 first, then a school in it.
    schoolsFirst: selectedCode !== null || schoolChart !== "auto",
    pointsVisible,
    blocked: interactionBlocked,
    selectedCode,
    onSelectRegion: onSelect,
    onSelectSchool: selectSchool,
    reselect,
  });

  // ---- texts and their font
  const texts = useRegionTexts({ bundle, def, issueModel, selectedCode, showValues: statisticsVisible });
  const mapCharset = useMemo(
    () => Array.from(new Set(
      bundle.charset + metricSchoolLabelCharset(metric) + (issueModel ? issueModel.regions.map((row) => row.text).join("") : ""),
    )).join(""),
    [bundle.charset, issueModel, metric],
  );
  const characterSet = useMemo(() => Array.from(mapCharset), [mapCharset]);
  const { fontReady, fontFamily } = useFontGate(mapCharset);
  const schoolText = useCallback((school: School) => metricSchoolLabel(metric, school), [metric]);
  const getTooltip = useMapTooltip(texts.tooltipLines, chartMetric, pillarUnder, regionUnder);
  const { handleWrapperKeyDown } = useRegionKeyboardNav({
    disabled: interactionBlocked,
    orderedCodes: texts.orderedCodes,
    selectedCode,
    onSelect,
    reselect,
    highlightedSchoolId,
    onHighlightSchool,
  });

  // ---- what the frames report
  const { labelViewport, zoom, noteZoom, onAfterRender } = useRenderSignals({
    containerRef,
    deckRef,
    fontReady,
    openingZoom: selectedSchool?.lat != null && selectedSchool.lng != null ? SCHOOL_ZOOM : VIEW_LIMITS.minZoom,
    selectRegion,
  });
  const onViewStateChange = useCallback(<T extends MapViewState>({ viewState, interactionState }: ViewStateChangeParameters<T>) => {
    const next = { ...viewState, bearing: 0, pitch: scenePitch(look, viewState.zoom, mobile) };
    rememberViewState(next, byHand(interactionState));
    noteZoom(next.zoom);
    return next;
  }, [rememberViewState, noteZoom, look, mobile]);

  // ---- what is drawn
  const densityWanted = !world.on && schoolChart === "auto" && metric.kind === "density" && zoom < 13;
  const densityVisible = densityWanted && gpu.heatmapSupported === true;
  // Waiting for the device must not show another legend first: it is twice as
  // tall, and shrinking a second later shifts everything measured against it.
  const densityLegend = densityWanted && gpu.heatmapSupported !== false;
  const columnsVisible = !world.on && scene === "city" && schoolChart === "columns" && chartMetric !== null;
  const heightOfSchool = useCallback(
    // One scale for every survey, so that columns really shrink while the years play.
    (school: School) => columnsVisible && chartMetric ? chartHeight(chartMetric.value(school), metric.maximum, zoom, chartMetric.heightMode) : 0,
    [columnsVisible, chartMetric, metric, zoom],
  );
  const schoolLabelsVisible = pointsVisible && settings.showSchoolNames && (zoom >= SCHOOL_LABEL_MIN_ZOOM || !!highlightedSchoolId);
  // `labelPoint` already carries the manual nudges of data/manual/label-offsets.json. The scene has places clear of the pillars.
  const labelPlaces = world.on ? world.assets?.labels : undefined;
  const regionLabels = useMemo(
    () => bundle.regionsMain.features.map(({ properties: { code, name, labelPoint } }) => ({ code, name, position: labelPlaces?.[code] ?? labelPoint })),
    [bundle.regionsMain, labelPlaces],
  );
  const cardShown = !!selectedSchool && !telling && !((settingsOpen || asking) && !!labelViewport && labelViewport.width < 1024);
  const chosenShare = selectedSchool && hasCoordinates(selectedSchool) ? pillarShare?.(selectedSchool) : undefined;
  const visibleLabels = useVisibleLabels({
    viewport: labelViewport, fontReady, fontFamily, zoom,
    regions: regionLabels, regionText: texts.labelText, selectedCode,
    schools: positionedSchools, schoolText, schoolsVisible: schoolLabelsVisible, highlightedSchoolId, heightOfSchool,
    cardSaysName: cardShown && !!labelViewport && cardSaysName(labelViewport, mobile, chosenShare ?? 0),
  });
  const buildings = useBuildings({ enabled: sceneChoice, scene, zoom, mobile, issueActive: !!issueModel });
  const emd = useEmdBoundaries(selectedCode, settings.emdEnabled);
  // Constant without the scene, so the plain map rebuilds its layers no more often than it has to.
  const worldZoom = world.on ? zoom : 0;
  const posing = shoot !== null, roads = settings.roads && !posing;
  const worldLayers = useMemo(
    () => (world.on ? { zoom: worldZoom, ready: world.backend !== null, landed: world.landed, raised: raised !== null, roads } : null),
    [world.on, worldZoom, world.backend, world.landed, raised, roads],
  );

  // ---- pictures
  const handOver = useShoot({
    shoot, deckRef, worldRef,
    marks: marksOf({ metric, raised, density: densityVisible, columns: columnsVisible, sized: schoolChart === "auto" }),
    ready: fontReady && (!world.on || world.backend !== null),
  });
  const onRendered = useCallback(() => { onAfterRender(); handOver(); }, [onAfterRender, handOver]);

  const layers = useMemo(() => makeMapLayers({
    indicatorId, metric, regions: bundle.regions, selectedCode, compareCode,
    schools: positionedSchools, highlightedSchoolId, issueModel, schoolFacts, emphasizeZero,
    basemap: settings.basemap, basemapLayer: settings.basemapLayer, buildingLayer: buildings.layer, ownOnly: posing,
    emd: settings.emdEnabled && selectedCode ? emd : null,
    densityVisible, columnsVisible, pointsVisible, sizedPoints: schoolChart === "auto", heightOfSchool, world: worldLayers, mobile,
    labels: fontReady ? {
      ...visibleLabels, schoolsVisible: schoolLabelsVisible,
      regionText: texts.labelText, schoolText, priorityOf: texts.priorityOf, fontFamily, characterSet,
    } : null,
    onRegionClick: selectRegion, onSchoolClick: selectSchool,
  }), [
    indicatorId, metric, bundle.regions, selectedCode, compareCode,
    positionedSchools, highlightedSchoolId, issueModel, schoolFacts, emphasizeZero,
    settings.basemap, settings.basemapLayer, buildings.layer, posing, settings.emdEnabled, emd,
    densityVisible, columnsVisible, pointsVisible, schoolChart, heightOfSchool, worldLayers, mobile,
    fontReady, visibleLabels, schoolLabelsVisible, texts.labelText, schoolText, texts.priorityOf, fontFamily, characterSet,
    selectRegion, selectSchool,
  ]);

  // 전체보기 always means the whole province, also while a 시군 is chosen, so it
  // gets the overview by hand. The zoom buttons come last: tests rely on the order.
  const widgets = useMemo(() => [
    new ResetViewWidget({ id: "reset-view", placement: "bottom-left", label: "전체보기", initialViewState: overview ?? undefined }),
    new ZoomWidget({ id: "zoom", placement: "bottom-left", zoomInLabel: "확대", zoomOutLabel: "축소" }),
  ], [overview]);

  // Counted over all schools, so the numbers would not fit the lights of only some.
  const everySchool = (provinceSchools ?? schools ?? bundle.schools.schools).length === bundle.schools.schools.length;
  const turnover = useTurnover(indicatorId, selectedCode, { shown: raised === "lights" && !issueModel && everySchool, load: world.backend !== null });

  const reopenFlat = () => {
    setScene("flat");
    const url = new URL(window.location.href);
    url.searchParams.set("scene", "flat");
    window.location.assign(url);
  };

  return (
    <div
      id="school-map"
      ref={containerRef}
      className="hud-map relative h-full w-full bg-paper outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent"
      style={WIDGET_THEME_STYLE}
      tabIndex={0}
      aria-label={`${ACTIVE_PROFILE.province.shortName} 학교 위치 지도`}
      onKeyDown={handleWrapperKeyDown}
      // The map does not rotate, so a right click is nothing here; do not open the browser's menu either.
      onContextMenu={(event) => event.preventDefault()}
      {...pressHandlers}
      // Only the font itself. Labels are really on screen at data-labels-ready (see useRenderSignals).
      data-font-ready={fontReady ? "true" : undefined}
      data-world={world.on ? world.backend ?? "loading" : "off"}
    >
      {view && world.assets && labelViewport && (
        <WorldCanvas
          key={mobile ? "phone" : "desktop"}
          ref={worldRef}
          assets={world.assets}
          view={view}
          webglOnly={world.webglOnly}
          mobile={mobile}
          reduceMotion={reduceMotion}
          roads={roads}
          posing={shoot}
          viewport={currentViewport}
          redraw={redraw}
          onReady={world.onReady}
          onFail={world.onFail}
        />
      )}
      {cameraViewState && (
        <DeckGL
          ref={deckRef}
          initialViewState={cameraViewState}
          views={VIEW}
          controller={interactionBlocked ? false : { ...CONTROLLER, maxBounds: undefined }}
          layers={layers}
          widgets={widgets}
          style={BETWEEN}
          getTooltip={getTooltip}
          getCursor={getCursor}
          onBeforeRender={onBeforeRender}
          onAfterRender={onRendered}
          onClick={onDeckClick}
          onViewStateChange={onViewStateChange}
          onDeviceInitialized={gpu.onDeviceInitialized}
          onError={gpu.onError}
          // An absolute multiplier, not relative to the screen's own: the cap never supersamples.
          useDevicePixels={shoot?.ratio ?? Math.min(window.devicePixelRatio || 1, mobile ? 1 : 1.5)}
        />
      )}
      {cardShown && labelViewport && (
        <SchoolHud
          school={selectedSchool}
          viewport={labelViewport}
          metric={metric}
          obstacles={hudLayout?.obstacles}
          pillarShare={chosenShare}
          onClose={() => onHighlightSchool(null)}
          onStatistics={onSchoolStatistics}
        />
      )}
      <MapLegend
        key={highlightedSchoolId ?? "overview"}
        metric={metric}
        raised={raised}
        plates={world.backend !== null && (zoom < STREET_FROM || !settings.roads)}
        turnover={turnover}
        scene={scene}
        schoolChart={schoolChart}
        chartMetric={chartMetric}
        years={years}
        issue={!!issueModel}
        zoom={zoom}
        density={densityLegend}
        densityUnavailable={densityWanted && gpu.heatmapSupported === false}
        columnsVisible={columnsVisible}
        contextSchools={settings.showContextSchools}
        schoolSelected={!!highlightedSchoolId}
        selectedRegionSummary={texts.summary}
      />
      <MapOverlay
        collapsible
        expanded={settingsOpen}
        onExpandedChange={setSettingsOpen}
        items={settings.items}
        attribution={world.on && (zoom < STREET_FROM || !settings.roads) ? TERRAIN_ATTRIBUTION : settings.basemap !== "off" ? BASEMAP_ATTRIBUTION : undefined}
      >
        <OfflineNotice />
        {scene === "city" && !(world.on && zoom < BUILDINGS_HINT_FROM) && (buildings.visible ? online || buildings.fetchedAt : online && !telling) && (
          <BuildingStatus offered={buildings.offered} visible={buildings.visible} fetchedAt={buildings.fetchedAt} incomplete={buildings.incomplete} onRetry={buildings.retry} />
        )}
      </MapOverlay>
      {gpu.contextLost && <ContextLostNotice onReopen={reopenFlat} />}
      <div aria-live="polite" className="sr-only">{telling ? "" : texts.announcement}</div>
    </div>
  );
}
