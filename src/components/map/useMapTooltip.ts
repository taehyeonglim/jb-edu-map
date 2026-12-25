"use client";

import { useMemo } from "react";
import type { PickingInfo } from "@deck.gl/core";

import type { IssueResource } from "@/lib/issues/types";
import { chartValueText, type SchoolChartMetric } from "@/lib/schools/chart";
import type { School } from "@/lib/schools/types";
import { schoolTooltipLines } from "@/lib/tooltipText";
import { makeSchoolTooltip, makeTooltip } from "./tooltip";

/** One tooltip for whatever is under the pointer: schools are plain rows, borders are GeoJSON features. It names what a press would choose. */
export function useMapTooltip(
  regionLines: (code: string) => string[] | null,
  chartMetric: SchoolChartMetric | null,
  pillarUnder: (info: PickingInfo) => School | null,
  regionUnder: (info: PickingInfo) => string | null,
) {
  return useMemo(() => {
    const ofRegion = makeTooltip(regionLines);
    const ofSchool = makeSchoolTooltip((school) => [
      ...schoolTooltipLines(school),
      ...(chartMetric ? [`${chartMetric.label}: ${chartValueText(chartMetric.value(school), chartMetric.unit)}`] : []),
    ]);
    return (info: PickingInfo) => {
      const school = pillarUnder(info);
      if (school) return ofSchool({ ...info, object: school });
      const layer = info.layer?.id;
      if (layer === "issue-resources") {
        const resource = info.object as IssueResource | undefined;
        return resource ? { text: `${resource.name}\n${resource.address ?? ""}` } : null;
      }
      if (layer?.startsWith("schools") || layer === "school-columns") return ofSchool(info);
      const code = regionUnder(info);
      return ofRegion(code ? { ...info, object: { properties: { code } } } : info);
    };
  }, [regionLines, chartMetric, pillarUnder, regionUnder]);
}
