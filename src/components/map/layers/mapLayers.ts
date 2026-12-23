import type { Layer, LayersList, PickingInfo } from "@deck.gl/core";
import { ScatterplotLayer } from "@deck.gl/layers";
import type { FeatureCollection } from "geojson";

import type { RegionsFeatureCollection } from "@/lib/data/types";
import type { EducationIssuesFile, IssueMapModel, IssueResource } from "@/lib/issues/types";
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
  mobile: boolean;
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

/** Everything deck.gl draws, bottom to top. */
export function makeMapLayers(input: MapLayersInput): LayersList {
  const { metric, regions, selectedCode, compareCode, schools, highlightedSchoolId, issueModel, schoolFacts, onRegionClick, onSchoolClick } = input;
  const regionLines = {
    getLineColor: (f: { properties: { code: string } }) => f.properties.code === selectedCode ? SELECTED_LINE : f.properties.code === compareCode ? COMPARE_LINE : PLAIN_LINE,
    getLineWidth: (f: { properties: { code: string } }) => f.properties.code === selectedCode || f.properties.code === compareCode ? 3 : 1,
  };
  const lineTriggers = { getLineColor: [selectedCode, compareCode], getLineWidth: [selectedCode, compareCode] };
  return [
    input.basemapLayer,
    input.basemapLayer && input.basemap !== "off" ? makeBasemapWashLayer(input.basemap) : null,
    makeFlatRegionsLayer(regions, selectedCode, onRegionClick, issueModel).clone({
      ...regionLines,
      getFillColor: (f) => metric.kind === "region" || metric.regionOverlay ? metric.regionColor(f.properties.code) : [255, 255, 255, 0],
      updateTriggers: { ...lineTriggers, getFillColor: [metric] },
    }),
    input.densityVisible ? makeDensityLayer(schools, metric, input.mobile) : null,
    input.buildingLayer,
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
    input.pointsVisible && metric.specialEducation ? makeSpecialSchoolLayer(schools, metric, onSchoolClick) : null,
    issueModel && schoolFacts?.resources?.length ? resourcePoints(schoolFacts.resources, issueModel, onRegionClick) : null,
    ...(input.labels ? labelLayers(input, input.labels) : []),
  ];
}

function schoolPoints({ metric, schools, highlightedSchoolId, issueModel, schoolFacts, emphasizeZero, selectedCode, compareCode, sizedPoints, densityVisible, onSchoolClick }: MapLayersInput) {
  const noEntrants = (id: string) => emphasizeZero && issueModel?.metric === "decline-small" && schoolFacts?.schools[id]?.entrants === 0;
  const sized = sizedPoints && !densityVisible && (metric.kind === "density" || metric.proportional);
  const lineTriggers = [highlightedSchoolId, emphasizeZero, issueModel, schoolFacts];
  return makeFlatSchoolsLayer(
    metric.specialEducation ? schools.filter((s) => s.level !== "special") : schools,
    highlightedSchoolId,
    onSchoolClick,
  ).clone({
    getFillColor: (s) => {
      const c = metric.kind === "region" ? CONTEXT_SCHOOL_COLOR : metric.color(s);
      return issueModel && selectedCode && s.regionCode !== selectedCode && s.regionCode !== compareCode ? [c[0], c[1], c[2], 65] : c;
    },
    getLineColor: (s) => s.id === highlightedSchoolId ? SELECTED_LINE : noEntrants(s.id) ? ZERO_LINE : SURFACE_LINE,
    getLineWidth: (s) => s.id === highlightedSchoolId || noEntrants(s.id) ? 3 : 1.5,
    getRadius: sized ? (s) => metricRadius(metric.value(s), metric.maximum) : 5,
    radiusMaxPixels: 18,
    updateTriggers: {
      getFillColor: [metric, selectedCode, compareCode, issueModel],
      getRadius: [metric, sizedPoints, densityVisible],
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
function labelLayers({ indicatorId, highlightedSchoolId, selectedCode, heightOfSchool }: MapLayersInput, labels: LabelLayersInput) {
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
      updateTriggers: { getPosition: [heightOfSchool] },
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
