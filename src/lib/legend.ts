import type { MapMetricSpec, MetricColor } from "./mapMetrics";

/** What stands for a value on the map. */
export type MapMarks = "lights" | "pillars" | "columns" | "density" | "points" | "region";

export const marksOf = ({ metric, raised, density, columns }: { metric: MapMetricSpec; raised: "lights" | "pillars" | null; density: boolean; columns: boolean }): MapMarks =>
  raised ?? (density ? "density" : columns ? "columns" : metric.kind === "region" ? "region" : "points");

export interface LegendItem { label: string; color: MetricColor }

/** The legend of the lights. With one colour for everyone, classes of values would describe nothing on the map. */
export function lightsLegend(metric: MapMetricSpec): { label: string | null; items: LegendItem[] } {
  if (!metric.light) return { label: null, items: metric.legend };
  const { person, color } = metric.light;
  const label = `빛 하나 = ${person} 1명`;
  return { label, items: color ? [{ label, color }, ...metric.legend.filter((item) => item.label === "0" || item.label === "자료 없음")] : metric.legend };
}
