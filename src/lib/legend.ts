import { mix, parseColor } from "./colors";
import type { MapMetricSpec, MetricColor } from "./mapMetrics";
import { THEME } from "./theme";

/** What stands for a value on the map. A circle is as large as its value, a point only shows where a school is. */
export type MapMarks = "lights" | "pillars" | "columns" | "density" | "circles" | "points" | "region";

/** Whether the value of a school can be the area of a circle. */
export const growsWithValue = (metric: MapMetricSpec) => metric.kind === "density" || !!metric.proportional;

export const marksOf = ({ metric, raised, density, columns, sized }: {
  metric: MapMetricSpec;
  raised: "lights" | "pillars" | null;
  density: boolean;
  columns: boolean;
  /** Whether the settings of the map let circles grow. */
  sized: boolean;
}): MapMarks =>
  raised ?? (density ? "density" : columns ? "columns" : metric.kind === "region" ? "region" : sized && growsWithValue(metric) ? "circles" : "points");

export interface LegendItem { label: string; color: MetricColor }

const PAPER = parseColor(THEME.paper);
/** What is seen of a colour that lets the night of the map shine through. */
export const onPaper = ([r, g, b, alpha]: MetricColor): MetricColor => [...mix(PAPER, [r, g, b], alpha / 255), 255];

/** The classes of a metric in the colours that the map really shows. In the city scene the 시군 are solid plates, on the flat map only a tint. */
export const legendOnMap = (metric: MapMetricSpec, plates: boolean): LegendItem[] =>
  plates || !(metric.kind === "region" || metric.regionOverlay) ? metric.legend : metric.legend.map((item) => ({ ...item, color: onPaper(item.color) }));

/** The legend of the lights. With one colour for everyone, classes of values would describe nothing on the map, unless they are those of the 시군 below. */
export function lightsLegend(metric: MapMetricSpec): { label: string | null; items: LegendItem[] } {
  if (!metric.light) return { label: null, items: metric.legend };
  const { person, color } = metric.light;
  const label = `빛 하나 = ${person} 1명`;
  if (!color) return { label, items: metric.legend };
  return { label, items: [{ label, color }, ...metric.legend.filter((item) => metric.regionOverlay || item.label === "0" || item.label === "자료 없음")] };
}
