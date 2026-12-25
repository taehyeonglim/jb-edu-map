"use client";

import { useCallback, useMemo } from "react";

import { isRegionCode, REGION_CODES, regionName, type RegionCode } from "@/lib/geo/regions";
import type { IndicatorDef } from "@/lib/indicators/types";
import type { DataBundle } from "@/lib/data/types";
import type { IssueMapModel } from "@/lib/issues/types";
import { regionRankList, selectionAnnouncement } from "@/lib/selection";
import { collisionPriorityFromRank, displayLabel, rank, valueMap } from "@/lib/stats";
import { formatWithUnit, makeLinesOf } from "@/lib/tooltipText";

const nameOf = (code: string) => (isRegionCode(code) ? regionName(code) : code);

/** What each 시군 says: on its label, in its tooltip, in the legend and to a screen reader. */
export function useRegionTexts({ bundle, def, issueModel, selectedCode, showValues }: {
  bundle: DataBundle;
  def: IndicatorDef;
  issueModel: IssueMapModel | null;
  selectedCode: RegionCode | null;
  /** Labels carry the value too while the statistics panel is open. */
  showValues: boolean;
}) {
  const file = bundle.indicators[def.id];
  const map = useMemo(() => valueMap(file), [file]);
  const label = useMemo(() => displayLabel(def, bundle.series), [def, bundle.series]);
  const issueText = useCallback(
    (code: string) => issueModel?.regions.find((row) => row.code === code)?.text ?? "자료 없음",
    [issueModel],
  );

  /** The order ←/→ steps through, and the order of the 시군 list. */
  const orderedCodes = useMemo(
    () => (issueModel ? issueModel.regions.map((row) => row.code) : regionRankList(map)),
    [map, issueModel],
  );

  /** A larger value wins a collision between two labels; a 시군 without data always loses. */
  const priorityOf = useMemo(() => {
    const ranks = rank(map);
    return (code: string) => collisionPriorityFromRank(ranks.get(code), REGION_CODES.length);
  }, [map]);

  const labelText = useCallback((code: string): string => {
    const name = nameOf(code);
    if (issueModel) return `${name}\n${issueText(code)}`;
    if (!showValues) return name;
    const value = map.get(code);
    return `${name}\n${value === null || value === undefined ? "자료 없음" : def.format(value)}`;
  }, [map, def, showValues, issueModel, issueText]);

  const tooltipLines = useMemo(
    () => issueModel
      ? (code: string) => [nameOf(code), issueModel.title, issueText(code), issueModel.date]
      : makeLinesOf({ def, label, map }),
    [def, label, map, issueModel, issueText],
  );

  const announcement = useMemo(() => {
    if (!selectedCode) return "선택 해제됨, 전체 보기";
    if (issueModel) return `${nameOf(selectedCode)} · ${issueModel.title} · ${issueText(selectedCode)}`;
    const value = map.get(selectedCode);
    return selectionAnnouncement({
      name: nameOf(selectedCode),
      label,
      valueText: value === null || value === undefined ? "자료 없음" : formatWithUnit(def, value),
      rank: rank(map).get(selectedCode) ?? null,
      total: REGION_CODES.length,
    });
  }, [selectedCode, map, def, label, issueModel, issueText]);

  const summary = useMemo(() => {
    if (!selectedCode) return undefined;
    const value = map.get(selectedCode);
    return `${nameOf(selectedCode)} · ${issueModel ? issueText(selectedCode) : value == null ? "자료 없음" : formatWithUnit(def, value)}`;
  }, [selectedCode, map, def, issueModel, issueText]);

  return { orderedCodes, priorityOf, labelText, tooltipLines, announcement, summary };
}
