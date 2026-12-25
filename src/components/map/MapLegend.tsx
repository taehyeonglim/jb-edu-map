import MetricLegend from "@/components/panels/MetricLegend";
import { growsWithValue, legendOnMap, lightsLegend, marksOf } from "@/lib/legend";
import { metricRadius, metricReferenceValues, type MapMetricSpec } from "@/lib/mapMetrics";
import { ACTIVE_PROFILE } from "@/lib/profiles";
import { chartHeight, chartValueText, type SchoolChartMetric } from "@/lib/schools/chart";
import type { Turnover } from "@/components/world/useTurnover";
import { SCENE_NAMES, type Scene } from "./scene";
import type { SchoolChart } from "./useMapSettings";

/** Describes the marks that are really on the map: lights, a density field, dots, columns or 시군 areas. */
export default function MapLegend({ metric, raised, plates, turnover, scene, schoolChart, chartMetric, years, issue, zoom, density, densityUnavailable, columnsVisible, contextSchools, schoolSelected, selectedRegionSummary }: {
  metric: MapMetricSpec;
  /** What stands on the schools in the city scene; null on the plain map. */
  raised: "lights" | "pillars" | null;
  /** The 시군 are solid plates of land, not a tint over the map. */
  plates: boolean;
  /** Lights that went out and came on since the first survey. */
  turnover: Turnover | null;
  scene: Scene;
  schoolChart: SchoolChart;
  chartMetric: SchoolChartMetric | null;
  /** The surveys the column height covers. */
  years: readonly number[];
  issue: boolean;
  zoom: number;
  density: boolean;
  densityUnavailable: boolean;
  columnsVisible: boolean;
  contextSchools: boolean;
  schoolSelected: boolean;
  selectedRegionSummary?: string;
}) {
  const sizeSamples = (columnsVisible || raised) && chartMetric && !chartMetric.heightMode
    ? metricReferenceValues(metric.maximum).map((value) => ({ value, size: chartHeight(value, metric.maximum, zoom) / chartHeight(metric.maximum, metric.maximum, zoom) * 48 }))
    : schoolChart === "auto" && !density && growsWithValue(metric)
      ? metricReferenceValues(metric.maximum).map((value) => ({ value, size: metricRadius(value, metric.maximum) }))
      : undefined;
  const lights = raised === "lights" ? lightsLegend(metric) : null;
  const legend = lights?.items ?? legendOnMap(metric, plates);
  return (
    <MetricLegend
      metric={legend === metric.legend ? metric : { ...metric, legend }}
      density={density}
      markText={(legend === metric.legend && lights?.label) || undefined}
      mode={marksOf({ metric, raised, density, columns: columnsVisible, sized: schoolChart === "auto" })}
      contextualSchools={metric.kind === "region" && contextSchools}
      sizeSamples={sizeSamples}
      schoolSelected={schoolSelected}
      selectedRegionSummary={selectedRegionSummary}
      densityUnavailable={densityUnavailable}
    >
      {turnover && (
        // The map is fitted beside the legend. So the lines keep their place until the numbers are there: a legend that grows would move the map.
        <p data-testid="light-turnover" className={`mt-2 border-t border-line pt-2 text-[11px] leading-relaxed text-ink-muted ${turnover.counts ? "" : "invisible"}`}>
          {turnover.since}년보다 꺼진 빛 <strong className="tabular-nums text-ink">{(turnover.counts?.gone ?? 10000).toLocaleString("ko-KR")}</strong> · 켜진 빛 <strong className="tabular-nums text-ink">{(turnover.counts?.come ?? 10000).toLocaleString("ko-KR")}</strong>
          <span className="block">학교별로 줄고 늘어난 수의 합 · {turnover.place}</span>
        </p>
      )}
      {(schoolChart === "columns" || (raised === "pillars" && chartMetric?.heightMode)) && (
        <div data-testid="school-chart-legend" className="max-w-full rounded border border-line bg-surface/95 px-3 py-2 text-xs text-ink-muted">
          {scene === "flat" ? (
            `원통 높이는 ${SCENE_NAMES.city}에서 표시됩니다`
          ) : chartMetric ? (
            <>
              <p className="font-semibold text-ink">{raised ? "기둥" : "원통"} 높이 · {chartMetric.label}</p>
              {chartMetric.heightMode === "school-count" ? (
                <>
                  <p>{raised ? "기둥" : "원통"} 1개 = 학교 1교 · 낮은 동일 높이</p>
                  <p>집계 제외·자료 없음은 점으로 표시</p>
                </>
              ) : (
                <>
                  <p>
                    0 → {chartValueText(metric.maximum, chartMetric.unit)} · {ACTIVE_PROFILE.province.shortName}
                    {" "}{issue ? "전체 학교 기준" : `전체 학교의 ${years[0]}~${years[years.length - 1]}년 최댓값 기준`}
                  </p>
                  <p>높이는 값에 정비례 · 0·자료 없음은 점으로 표시</p>
                </>
              )}
            </>
          ) : (
            <p>이 지표는 시군 단위로 표시합니다. 학교 위치는 지도 설정에서 켤 수 있습니다.</p>
          )}
        </div>
      )}
    </MetricLegend>
  );
}
