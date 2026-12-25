import type { Layer, LayersList, PickingInfo } from "@deck.gl/core";
import { ScatterplotLayer } from "@deck.gl/layers";
import type { FeatureCollection } from "geojson";

import { ramp, STREET_FROM, STREET_TO } from "@/components/world/scale";
import { ZoomFade } from "@/components/world/ZoomFade";
import type { RegionsFeatureCollection } from "@/lib/data/types";
import type { EducationIssuesFile, IssueMapModel, IssueResource } from "@/lib/issues/types";
import { growsWithValue } from "@/lib/legend";
import { CONTEXT_SCHOOL_COLOR, metricRadius, type MapMetricSpec, type MetricColor } from "@/lib/mapMetrics";
import type { PositionedSchool } from "@/lib/schools/filter";
import type { BasemapMode } from "../basemapPref";
import { makeBasemapWashLayer } from "./basemapLayer";
import { makeEmdBoundaryLayer } from "./emdLayer";
import { makeFlatRegionsLayer, makeFlatSchoolsLayer } from "./flatMapLayers";
import { makeRegionLabelLayer, type RegionLabel } from "./labelLayer";
import { makeDensityLayer, makeSpecialSchoolLayer } from "./metricLayers";
import { makeSchoolChartLayer } from "./schoolChartLayer";
import { makeSchoolLabelsLayer } from "./schoolLayers";

export interface LabelLayersInput {
  regions: RegionLabel[];
  schools: PositionedSchool[];
  schoolsVisible: boolean;
  regionText: (code: string) => string;
  schoolText: (school: PositionedSchool) => string;
  priorityOf: (code: string) => number;
  fontFamily: string;
  characterSet: string[];
}

export interface MapLayersInput {
  indicatorId: string;
  metric: MapMetricSpec;
  regions: RegionsFeatureCollection;
  selectedCode: string | null;
  compareCode: string | null;
  schools: PositionedSchool[];
  highlightedSchoolId: string | null;
  issueModel: IssueMapModel | null;
  schoolFacts: EducationIssuesFile | null;
  /** Rings the schools without new pupils while 작은학교 is on screen. */
  emphasizeZero: boolean;
  basemap: BasemapMode;
  basemapLayer: Layer | null;
  buildingLayer: Layer | null;
  /** 읍면동 borders of the chosen 시군, when they are switched on and here. */
  emd: FeatureCollection | null;
  densityVisible: boolean;
  columnsVisible: boolean;
  pointsVisible: boolean;
  /** Dots grow with the value only while the visitor left 학교 표현 on 자동. */
  sizedPoints: boolean;
  heightOfSchool: (school: PositionedSchool) => number;
  /** Set while the city scene is drawn below. It brings the land, the lights and the pillars, so deck.gl leaves those out. */
  world: {
    zoom: number;
    /** False while the scene is still loading. */
    ready: boolean;
    /** False until its lights have come down. */
    landed: boolean;
    /** Schools are lights or pillars, so their dots only mark the foot. */
    raised: boolean;
    /** Whether a road map takes over from the land when zoomed in. */
    roads: boolean;
  } | null;
  mobile: boolean;
  /** Hides what other providers do not allow to be copied, while a picture of the map is taken. */
  ownOnly: boolean;
  /** null until the label font is ready. */
  labels: LabelLayersInput | null;
  onRegionClick: (code: string, info?: PickingInfo) => void;
  onSchoolClick: (id: string) => void;
}

const SELECTED_LINE: MetricColor = [131, 230, 239, 255];
const COMPARE_LINE: MetricColor = [176, 185, 255, 255];
const PLAIN_LINE: MetricColor = [104, 144, 172, 190];
const SURFACE_LINE: MetricColor = [8, 20, 33, 255];
const ZERO_LINE: MetricColor = [242, 140, 98, 255];
/** Around the dots on the land of the city scene, which is as dark as the smallest class of values. */
const DOT_LINE: MetricColor = [175, 194, 208, 200];

/** Tiles are fetched a little before they become visible over the land. */
const TILES_FROM = STREET_FROM - 1;
/** In the city scene the streets are darkened by multiplying, not by a wash over them: that keeps roads and rivers in the picture. */
const NIGHT_TINT = { night: [150, 160, 170], satellite: [92, 112, 135], base: [52, 78, 102] } as const;
const PLAIN: ZoomFade[] = [], STREET_FADE = [new ZoomFade({ from: STREET_FROM, to: STREET_TO })];

/** Everything deck.gl draws, bottom to top. */
export function makeMapLayers(input: MapLayersInput): LayersList {
  const { metric, regions, selectedCode, compareCode, schools, highlightedSchoolId, issueModel, schoolFacts, world, onRegionClick, onSchoolClick } = input;
  // The land has its own borders and colours, until a road map covers it. In eight steps: every step rebuilds the outlines.
  const street = !world?.ready ? 1 : world.roads ? Math.round(ramp(STREET_FROM, STREET_TO, world.zoom) * 8) / 8 : 0;
  const fade = ([r, g, b, a]: MetricColor): MetricColor => [r, g, b, Math.round(a * street)];
  const regionLines = {
    getLineColor: (f: { properties: { code: string } }) => fade(f.properties.code === selectedCode ? SELECTED_LINE : f.properties.code === compareCode ? COMPARE_LINE : PLAIN_LINE),
    getLineWidth: (f: { properties: { code: string } }) => f.properties.code === selectedCode || f.properties.code === compareCode ? 3 : 1,
  };
  const lineTriggers = { getLineColor: [selectedCode, compareCode, street], getLineWidth: [selectedCode, compareCode] };
  const tiles = input.basemapLayer && input.basemap !== "off" && !(world && world.zoom < TILES_FROM) ? input.basemap : null;
  const extensions = world ? STREET_FADE : PLAIN;
  // Not dropped: the tiles are needed again right after the picture.
  const visible = !input.ownOnly;
  return [
    // A copy each time: deck.gl cannot take back a layer object that it has dropped.
    tiles && input.basemapLayer ? input.basemapLayer.clone({ visible, extensions, ...(world ? { tintColor: NIGHT_TINT[tiles] } : {}) }) : null,
    tiles && !world ? makeBasemapWashLayer(tiles).clone({ visible }) : null,
    makeFlatRegionsLayer(regions, selectedCode, onRegionClick, issueModel).clone({
      ...regionLines,
      getFillColor: (f) => metric.kind === "region" || metric.regionOverlay ? fade(metric.regionColor(f.properties.code)) : [255, 255, 255, 0],
      updateTriggers: { ...lineTriggers, getFillColor: [metric, street] },
    }),
    input.densityVisible ? makeDensityLayer(schools, metric, input.mobile) : null,
    input.buildingLayer?.clone({ visible }),
    // Borders stay readable over the buildings.
    input.buildingLayer
      ? makeFlatRegionsLayer(regions, selectedCode, onRegionClick).clone({
          ...regionLines,
          id: "region-boundaries",
          filled: false,
          pickable: false,
          parameters: { depthCompare: "always", depthWriteEnabled: false },
          updateTriggers: lineTriggers,
        })
      : null,
    input.emd ? makeEmdBoundaryLayer(input.emd, { elevation: 1, triggerKey: input.indicatorId, transitionDuration: 0 }) : null,
    input.columnsVisible
      ? makeSchoolChartLayer(schools, input.heightOfSchool, highlightedSchoolId, onSchoolClick).clone({
          getFillColor: metric.color,
          updateTriggers: { getElevation: [input.heightOfSchool], getFillColor: [metric] },
        })
      : null,
    input.pointsVisible ? schoolPoints(input) : null,
    input.pointsVisible && metric.specialEducation ? makeSpecialSchoolLayer(schools, metric, onSchoolClick).clone({ pickable: !world }) : null,
    issueModel && schoolFacts?.resources?.length ? resourcePoints(schoolFacts.resources, issueModel, onRegionClick) : null,
    ...(input.labels ? labelLayers(input, input.labels) : []),
  ];
}

function schoolPoints({ metric, schools, highlightedSchoolId, issueModel, schoolFacts, emphasizeZero, selectedCode, compareCode, sizedPoints, densityVisible, world, onSchoolClick }: MapLayersInput) {
  const noEntrants = (id: string) => emphasizeZero && issueModel?.metric === "decline-small" && schoolFacts?.schools[id]?.entrants === 0;
  const sized = sizedPoints && !densityVisible && growsWithValue(metric);
  const plainLine = world && !world.raised ? DOT_LINE : SURFACE_LINE;
  const lineTriggers = [highlightedSchoolId, emphasizeZero, issueModel, schoolFacts, plainLine];
  const lightColor = world?.raised && sizedPoints ? metric.light?.color : null;
  // From far away a lit school is its own mark. Closer, and until the lights have come down, a point shows where exactly it stands.
  const foot = world?.raised && world.landed ? Math.round(ramp(10, 11.5, world.zoom) * 8) / 8 : 1;
  return makeFlatSchoolsLayer(
    metric.specialEducation ? schools.filter((s) => s.level !== "special") : schools,
    highlightedSchoolId,
    onSchoolClick,
  ).clone({
    getFillColor: (s) => {
      const c = metric.kind === "region" ? CONTEXT_SCHOOL_COLOR : lightColor && metric.value(s) ? lightColor : metric.color(s);
      const alpha = issueModel && selectedCode && s.regionCode !== selectedCode && s.regionCode !== compareCode ? 65 : c[3];
      return [c[0], c[1], c[2], Math.round(alpha * (metric.value(s) ? foot : 0.4 + 0.6 * foot))];
    },
    getLineColor: (s) => s.id === highlightedSchoolId ? SELECTED_LINE : noEntrants(s.id) ? ZERO_LINE : plainLine,
    getLineWidth: (s) => s.id === highlightedSchoolId || noEntrants(s.id) ? 3 : 1.5,
    getRadius: sized ? (s) => metricRadius(metric.value(s), metric.maximum) : 5,
    radiusMaxPixels: 18,
    // The scene tells which pillar a press means. At the foot, a school without a pillar still has to be seen.
    ...(world ? { pickable: false } : {}),
    ...(world?.raised ? {
      getRadius: (s: PositionedSchool) => metric.value(s) ? 1 : 1.7,
      radiusMinPixels: 1,
      radiusScale: 1.4 + 2.6 * ramp(11.6, 14, world.zoom),
      stroked: highlightedSchoolId !== null || emphasizeZero,
    } : {}),
    updateTriggers: {
      getFillColor: [metric, selectedCode, compareCode, issueModel, lightColor, foot],
      getRadius: [metric, sizedPoints, densityVisible, world?.raised],
      getLineColor: lineTriggers,
      getLineWidth: lineTriggers,
    },
  });
}

function resourcePoints(resources: IssueResource[], issueModel: IssueMapModel, onRegionClick: MapLayersInput["onRegionClick"]) {
  return new ScatterplotLayer<IssueResource>({
    id: "issue-resources",
    data: resources.filter((r) => r.issue === issueModel.issue.id && r.metric === issueModel.metric && r.lat != null && r.lng != null),
    getPosition: (r) => [r.lng!, r.lat!],
    getRadius: 6,
    radiusUnits: "pixels",
    getFillColor: [67, 207, 224, 225],
    getLineColor: SURFACE_LINE,
    lineWidthUnits: "pixels",
    getLineWidth: 2,
    stroked: true,
    pickable: true,
    onClick: ({ object }) => {
      if (object?.regionCode) onRegionClick(object.regionCode);
    },
  });
}

/** Collisions are already resolved on screen by useVisibleLabels, so neither layer tests for them. */
function labelLayers({ indicatorId, highlightedSchoolId, selectedCode, heightOfSchool, world }: MapLayersInput, labels: LabelLayersInput) {
  const shared = { collisionEnabled: false, fontFamily: labels.fontFamily, characterSet: labels.characterSet, triggerKey: indicatorId, transitionDuration: 0 };
  return [
    makeSchoolLabelsLayer(labels.schools, {
      ...shared,
      highlightedId: highlightedSchoolId,
      textOf: labels.schoolText,
      elevationOf: () => 0,
      heightOf: () => 0,
      heightKey: "flat",
      visible: labels.schoolsVisible,
    }).clone({
      getPosition: (school) => [school.lng, school.lat, heightOfSchool(school)],
      // Below the point where the pillar stands on it.
      ...(world?.raised ? { getPixelOffset: [0, 12] as [number, number], getAlignmentBaseline: "top" as const } : {}),
      updateTriggers: { getPosition: [heightOfSchool], getPixelOffset: [world?.raised], getAlignmentBaseline: [world?.raised] },
    }),
    makeRegionLabelLayer(labels.regions, {
      ...shared,
      elevationOf: () => 0,
      textOf: labels.regionText,
      selectedCode,
      priorityOf: labels.priorityOf,
    }),
  ];
}
