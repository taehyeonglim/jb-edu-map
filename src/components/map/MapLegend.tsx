import MetricLegend from "@/components/panels/MetricLegend";
import { metricRadius, metricReferenceValues, type MapMetricSpec } from "@/lib/mapMetrics";
import { ACTIVE_PROFILE } from "@/lib/profiles";
import { chartHeight, chartValueText, type SchoolChartMetric } from "@/lib/schools/chart";
import type { Scene } from "./scene";
import type { SchoolChart } from "./useMapSettings";

/** Describes the marks that are really on the map: a density field, dots, columns or 시군 areas. */
export default function MapLegend({ metric, scene, schoolChart, chartMetric, chartMax, years, issue, zoom, density, densityUnavailable, columnsVisible, contextSchools, schoolSelected, selectedRegionSummary }: {
  metric: MapMetricSpec;
  scene: Scene;
  schoolChart: SchoolChart;
  chartMetric: SchoolChartMetric | null;
  chartMax: number;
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
  const sizeSamples = columnsVisible && chartMetric && !chartMetric.heightMode
    ? metricReferenceValues(chartMax).map((value) => ({ value, size: chartHeight(value, chartMax, zoom) / chartHeight(chartMax, chartMax, zoom) * 48 }))
    : schoolChart === "auto" && !density && (metric.kind === "density" || metric.proportional)
      ? metricReferenceValues(metric.maximum).map((value) => ({ value, size: metricRadius(value, metric.maximum) }))
      : undefined;
  return (
    <MetricLegend
      metric={metric}
      density={density}
      mode={density ? "density" : columnsVisible ? "columns" : metric.kind === "region" ? "region" : "points"}
      contextualSchools={metric.kind === "region" && contextSchools}
      sizeSamples={sizeSamples}
      schoolSelected={schoolSelected}
      selectedRegionSummary={selectedRegionSummary}
      densityUnavailable={densityUnavailable}
    >
      {schoolChart === "columns" && (
        <div data-testid="school-chart-legend" className="max-w-full rounded border border-line bg-surface/95 px-3 py-2 text-xs text-ink-muted">
          {scene === "flat" ? (
            "원통 높이는 입체 현황판에서 표시됩니다"
          ) : chartMetric ? (
            <>
              <p className="font-semibold text-ink">원통 높이 · {chartMetric.label}</p>
              {chartMetric.heightMode === "school-count" ? (
                <>
                  <p>원통 1개 = 학교 1교 · 낮은 동일 높이</p>
                  <p>집계 제외·자료 없음은 점으로 표시</p>
                </>
              ) : (
                <>
                  <p>
                    0 → {chartValueText(chartMax, chartMetric.unit)} · {ACTIVE_PROFILE.province.shortName}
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
