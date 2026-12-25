/**
 * What a saved picture or film of the map says about itself. It leaves the app,
 * so it has to name its metric, its place, its day and its sources on its own.
 * Pure: no React, no canvas.
 */
import type { DataBundle } from "../data/types";
import { ACTIVE_PROFILE } from "../profiles";
import { isRegionCode, regionName } from "../geo/regions";
import { indicatorById } from "../indicators/registry";
import type { IssueMapModel } from "../issues/types";
import { legendOnMap, lightsLegend, type LegendItem, type MapMarks } from "../legend";
import { METRIC_RAMP, metricValueText, type MapMetricSpec } from "../mapMetrics";
import { SCHOOL_LEVEL_NAMES } from "../schoolVisuals";
import type { School } from "../schools/types";
import { SITE_TITLE } from "../site";
import { valueMap } from "../stats";
import { formatWithUnit } from "../tooltipText";

export interface PictureCaption {
  title: string;
  /** The chosen place in one word or two, as the name of the file has it. */
  place: string;
  /** The place with its value. */
  headline: string;
  /** The survey, where there are several to play through. */
  year: number | null;
  details: string[];
  legend: { key: string | null; ramp: boolean; items: LegendItem[] };
  note: string;
  source: string;
}

export interface PictureOf {
  /** The survey on screen. */
  bundle: DataBundle;
  indicatorId: string;
  metric: MapMetricSpec;
  issue?: IssueMapModel | null;
  region?: string | null;
  compare?: string | null;
  school?: School | null;
  /** What narrows the schools on the map. */
  level?: School["level"] | "all";
  name?: string;
  marks: MapMarks;
  /** The city scene, which stands on real terrain. */
  world: boolean;
}

const SCHOOL_PLACES = "한국교육시설안전원";
const BORDERS = "통계청 SGIS(vuski/admdongkor)";
const TERRAIN = "Mapzen Terrain Tiles(USGS·NOAA) 가공";

function legendOf(metric: MapMetricSpec, marks: MapMarks, world: boolean): PictureCaption["legend"] {
  const { kind } = metric;
  if (marks === "density") return { key: "상대 집중도", ramp: true, items: METRIC_RAMP.map((color, i) => ({ color, label: i === 0 ? "낮음" : i === METRIC_RAMP.length - 1 ? "높음" : "" })) };
  if (marks === "lights") {
    const { label, items: lights } = lightsLegend(metric);
    return { key: lights[0]?.label === label ? null : label, ramp: false, items: lights };
  }
  const mark = { pillars: "기둥", columns: "원통", circles: "원", points: "점", region: "" }[marks];
  const key = marks === "region" ? "시군 단위"
    : kind === "category" || marks === "points" ? `${mark} 하나 = 학교 1곳`
    : `${mark} ${marks === "circles" ? "넓이" : "높이"}는 값에 비례`;
  return { key, ramp: false, items: legendOnMap(metric, world) };
}

export function pictureCaption({ bundle, indicatorId, metric, issue = null, region = null, compare = null, school = null, level = "all", name = "", marks, world }: PictureOf): PictureCaption {
  const def = indicatorById(indicatorId);
  if (!def) throw new Error(`pictureCaption: unknown indicatorId "${indicatorId}"`);
  const file = bundle.indicators[indicatorId];
  const values = valueMap(file);
  const nameOf = (code: string) => (isRegionCode(code) ? regionName(code) : code);
  const regionText = (code: string) => {
    const value = values.get(code);
    return `${nameOf(code)} ${issue ? issue.regions.find((row) => row.code === code)?.text ?? "자료 없음" : value == null ? "자료 없음" : formatWithUnit(def, value)}`;
  };
  // A metric of whole 시군 has nothing to say about one school.
  const one = metric.kind === "region" ? null : school;
  const shown = [level === "all" ? "" : SCHOOL_LEVEL_NAMES[level], name.trim() && `이름에 ‘${name.trim()}’`].filter(Boolean);
  const from = issue ? [...new Set(issue.sources.map((source) => source.name))] : [file.source.name];

  return {
    title: metric.title,
    place: one?.name ?? (region ? nameOf(region) : ACTIVE_PROFILE.province.shortName),
    headline: one ? `${one.name} ${metricValueText(metric, one)}` : region ? regionText(region) : metric.summary,
    year: !issue && bundle.manifest.indicators[indicatorId].years.length > 1 ? file.year : null,
    details: [
      metric.date.replace(/^기준 (.+)$/, "$1 기준"),
      ...(compare ? [`비교: ${regionText(compare)}`] : []),
      ...(shown.length ? [`지도에 표시: ${shown.join(", ")}`] : []),
    ],
    legend: legendOf(metric, marks, world),
    // Special schools have a mark of their own wherever special education is on the map, counted or not.
    note: metric.specialEducation && !metric.note.includes("◆") ? `◆는 특수학교입니다. ${metric.note}` : metric.note,
    source: [
      `자료: ${from.join(", ")}`,
      ...(marks === "region" ? [] : [`학교 위치: ${SCHOOL_PLACES}`]),
      `경계: ${BORDERS}`,
      ...(world ? [`지형 음영: ${TERRAIN}`] : []),
    ].join(" · "),
  };
}

/** "전북교육지도_학생수_전주시_2026.png", or with the first and the last survey of a film. */
export function pictureName({ title, place, year }: PictureCaption, extension: string, film?: readonly [number, number]): string {
  const parts = [SITE_TITLE, title, place, film ? film.join("-") : year];
  return `${parts.filter((part) => part !== null).join("_").replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ")}.${extension}`;
}
