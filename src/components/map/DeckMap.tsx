"use client";

import { useCallback, useMemo, useRef, useState, type CSSProperties } from "react";
import DeckGL, { type DeckGLRef } from "@deck.gl/react";
import { MapView, type MapViewState, type ViewStateChangeParameters } from "@deck.gl/core";
import { DarkGlassTheme, ResetViewWidget, ZoomWidget } from "@deck.gl/widgets";
import "@deck.gl/widgets/stylesheet.css";

import { useBundle } from "@/lib/data/DataProvider";
import type { RegionCode } from "@/lib/geo/regions";
import { useYear } from "@/lib/history/YearProvider";
import { indicatorById } from "@/lib/indicators/registry";
import type { EducationIssuesFile, IssueMapModel } from "@/lib/issues/types";
import { buildMapMetric, metricSchoolLabel, metricSchoolLabelCharset, type MapMetricSpec } from "@/lib/mapMetrics";
import { ACTIVE_PROFILE } from "@/lib/profiles";
import { chartHeight, chartMaximum, schoolChartMetric } from "@/lib/schools/chart";
import { hasCoordinates } from "@/lib/schools/filter";
import type { School } from "@/lib/schools/types";
import { HUD_THEME, THEME } from "@/lib/theme";
import { useReducedMotion } from "@/lib/useReducedMotion";
import BuildingStatus from "./BuildingStatus";
import { CONTROLLER, SCHOOL_ZOOM, VIEW_LIMITS } from "./camera";
import ContextLostNotice from "./ContextLostNotice";
import { makeMapLayers } from "./layers/mapLayers";
import MapLegend from "./MapLegend";
import MapOverlay from "./MapOverlay";
import { scenePitch } from "./scene";
import SchoolHud from "./SchoolHud";
import { useBuildings } from "./useBuildings";
import { useCamera } from "./useCamera";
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
import { SCHOOL_LABEL_MIN_ZOOM, useVisibleLabels } from "./useVisibleLabels";

/** No "기준일" and no date here: both belong to the statistics, not to the tiles below them. */
const BASEMAP_ATTRIBUTION = "배경지도 © 국토교통부 브이월드(VWorld)";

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

const getCursor = ({ isDragging, isHovering }: { isDragging: boolean; isHovering: boolean }) =>
  isDragging ? "grabbing" : isHovering ? "pointer" : "grab";

export interface DeckMapProps {
  mapMetric?: MapMetricSpec;
  compareCode?: RegionCode | null;
  emphasizeZero?: boolean;
  issueModel?: IssueMapModel | null;
  schoolFacts?: EducationIssuesFile | null;
  schools?: School[];
  schoolFocusNonce?: number;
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
  schoolFocusNonce = 0,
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

  // ---- what is measured
  const metric = useMemo(
    () => mapMetric ?? buildMapMetric(bundle, indicatorId, issueModel, schoolFacts),
    [mapMetric, bundle, indicatorId, issueModel, schoolFacts],
  );
  const chartMetric = useMemo(
    () => schoolChartMetric(indicatorId, issueModel?.metric, schoolFacts),
    [indicatorId, issueModel, schoolFacts],
  );
  // One scale for every survey, so that columns really shrink while the years play.
  const chartMax = useMemo(
    () => (!chartMetric ? 0 : issueModel ? chartMaximum(bundle.schools.schools, chartMetric) : metric.maximum),
    [bundle.schools, chartMetric, issueModel, metric],
  );
  const positionedSchools = useMemo(
    () => (schools ?? bundle.schools.schools).filter(hasCoordinates),
    [schools, bundle.schools],
  );
  const settings = useMapSettings({ scene, setScene, sceneChoice, regionMetric: metric.kind === "region" });
  const { schoolChart } = settings;
  const pointsVisible = metric.kind !== "region" || settings.showContextSchools;

  // ---- camera and choosing
  // `regions`, not `regionsMain`: its bbox covers the islands too, so none is cut off.
  const { overview, cameraViewState, reselect, rememberViewState } = useCamera(
    hudLayout, bundle.regions, selectedCode, reduceMotion, selectedSchool, schoolFocusNonce, scene, mobile,
  );
  // 지도 설정 closes by itself when another school is chosen.
  const [settingsPanel, setSettingsPanel] = useState({ schoolId: highlightedSchoolId, open: false });
  const settingsOpen = settingsPanel.schoolId === highlightedSchoolId && settingsPanel.open;
  const setSettingsOpen = useCallback((open: boolean) => setSettingsPanel({ schoolId: highlightedSchoolId, open }), [highlightedSchoolId]);
  const selectSchool = useCallback(
    (id: string) => { setSettingsOpen(false); onHighlightSchool(id, "map"); },
    [onHighlightSchool, setSettingsOpen],
  );
  const { selectRegion, onDeckClick, pressHandlers } = useSchoolPicking({
    deckRef,
    schools: positionedSchools,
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
  const getTooltip = useMapTooltip(texts.tooltipLines, chartMetric);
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
  const onViewStateChange = useCallback(<T extends MapViewState>({ viewState }: ViewStateChangeParameters<T>) => {
    const next = { ...viewState, bearing: 0, pitch: scenePitch(scene, viewState.zoom, mobile) };
    rememberViewState(next);
    noteZoom(next.zoom);
    return next;
  }, [rememberViewState, noteZoom, scene, mobile]);

  // ---- what is drawn
  const densityWanted = schoolChart === "auto" && metric.kind === "density" && zoom < 13;
  const densityVisible = densityWanted && gpu.heatmapSupported === true;
  // Waiting for the device must not show another legend first: it is twice as
  // tall, and shrinking a second later shifts everything measured against it.
  const densityLegend = densityWanted && gpu.heatmapSupported !== false;
  const columnsVisible = scene === "city" && schoolChart === "columns" && chartMetric !== null;
  const heightOfSchool = useCallback(
    (school: School) => columnsVisible && chartMetric ? chartHeight(chartMetric.value(school), chartMax, zoom, chartMetric.heightMode) : 0,
    [columnsVisible, chartMetric, chartMax, zoom],
  );
  const schoolLabelsVisible = pointsVisible && settings.showSchoolNames && (zoom >= SCHOOL_LABEL_MIN_ZOOM || !!highlightedSchoolId);
  // `labelPoint` already carries the manual nudges of data/manual/label-offsets.json.
  const regionLabels = useMemo(
    () => bundle.regionsMain.features.map(({ properties: { code, name, labelPoint } }) => ({ code, name, position: labelPoint })),
    [bundle.regionsMain],
  );
  const visibleLabels = useVisibleLabels({
    viewport: labelViewport, fontReady, fontFamily, zoom,
    regions: regionLabels, regionText: texts.labelText, selectedCode,
    schools: positionedSchools, schoolText, schoolsVisible: schoolLabelsVisible, highlightedSchoolId, heightOfSchool,
  });
  const buildings = useBuildings({ enabled: sceneChoice, scene, zoom, mobile, issueActive: !!issueModel });
  const emd = useEmdBoundaries(selectedCode, settings.emdEnabled);

  const layers = useMemo(() => makeMapLayers({
    indicatorId, metric, regions: bundle.regions, selectedCode, compareCode,
    schools: positionedSchools, highlightedSchoolId, issueModel, schoolFacts, emphasizeZero,
    basemap: settings.basemap, basemapLayer: settings.basemapLayer, buildingLayer: buildings.layer,
    emd: settings.emdEnabled && selectedCode ? emd : null,
    densityVisible, columnsVisible, pointsVisible, sizedPoints: schoolChart === "auto", heightOfSchool, mobile,
    labels: fontReady ? {
      ...visibleLabels, schoolsVisible: schoolLabelsVisible,
      regionText: texts.labelText, schoolText, priorityOf: texts.priorityOf, fontFamily, characterSet,
    } : null,
    onRegionClick: selectRegion, onSchoolClick: selectSchool,
  }), [
    indicatorId, metric, bundle.regions, selectedCode, compareCode,
    positionedSchools, highlightedSchoolId, issueModel, schoolFacts, emphasizeZero,
    settings.basemap, settings.basemapLayer, buildings.layer, settings.emdEnabled, emd,
    densityVisible, columnsVisible, pointsVisible, schoolChart, heightOfSchool, mobile,
    fontReady, visibleLabels, schoolLabelsVisible, texts.labelText, schoolText, texts.priorityOf, fontFamily, characterSet,
    selectRegion, selectSchool,
  ]);

  // 전체보기 always means the whole province, also while a 시군 is chosen, so it
  // gets the overview by hand. The zoom buttons come last: tests rely on the order.
  const widgets = useMemo(() => [
    new ResetViewWidget({ id: "reset-view", placement: "bottom-left", label: "전체보기", initialViewState: overview ?? undefined }),
    new ZoomWidget({ id: "zoom", placement: "bottom-left", zoomInLabel: "확대", zoomOutLabel: "축소" }),
  ], [overview]);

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
    >
      {cameraViewState && (
        <DeckGL
          ref={deckRef}
          initialViewState={cameraViewState}
          views={VIEW}
          controller={interactionBlocked ? false : { ...CONTROLLER, maxBounds: undefined }}
          layers={layers}
          widgets={widgets}
          getTooltip={getTooltip}
          getCursor={getCursor}
          onAfterRender={onAfterRender}
          onClick={onDeckClick}
          onViewStateChange={onViewStateChange}
          onDeviceInitialized={gpu.onDeviceInitialized}
          onError={gpu.onError}
          // An absolute multiplier, not relative to the screen's own: the cap never supersamples.
          useDevicePixels={Math.min(window.devicePixelRatio || 1, mobile ? 1 : 1.5)}
        />
      )}
      {selectedSchool && labelViewport && !(settingsOpen && labelViewport.width < 1024) && (
        <SchoolHud
          school={selectedSchool}
          viewport={labelViewport}
          metric={metric}
          obstacles={hudLayout?.obstacles}
          onClose={() => onHighlightSchool(null)}
          onStatistics={onSchoolStatistics}
        />
      )}
      <MapLegend
        key={highlightedSchoolId ?? "overview"}
        metric={metric}
        scene={scene}
        schoolChart={schoolChart}
        chartMetric={chartMetric}
        chartMax={chartMax}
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
        attribution={settings.basemap !== "off" ? BASEMAP_ATTRIBUTION : undefined}
      >
        {scene === "city" && (
          <BuildingStatus visible={buildings.visible} fetchedAt={buildings.fetchedAt} incomplete={buildings.incomplete} onRetry={buildings.retry} />
        )}
      </MapOverlay>
      {gpu.contextLost && <ContextLostNotice onReopen={reopenFlat} />}
      <div aria-live="polite" className="sr-only">{texts.announcement}</div>
    </div>
  );
}
