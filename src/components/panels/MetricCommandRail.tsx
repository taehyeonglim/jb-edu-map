"use client";

import { useState } from "react";

import { GROUP_ORDER, GROUP_LABELS } from "@/lib/indicators/groups";
import { INDICATORS, indicatorById } from "@/lib/indicators/registry";
import type { SeriesFile } from "@/lib/indicators/types";
import { useMapQuery } from "@/lib/state/urlState";
import { displayLabel } from "@/lib/stats";

/** Every map metric on one line, a group at a time; the registry remains the source of truth. */
export default function MetricCommandRail({ series }: { series: Record<string, SeriesFile> }) {
  const query = useMapQuery();
  const current = indicatorById(query.indicatorId)?.group ?? GROUP_ORDER[0];
  const [open, setOpen] = useState(current);
  // A look at another group lasts until the metric on the map changes, from here or elsewhere.
  const [metric, setMetric] = useState(query.indicatorId);
  if (metric !== query.indicatorId) {
    setMetric(query.indicatorId);
    setOpen(current);
  }
  return (
    <nav aria-label="전체 지도 지표" className="cyber-metric-rail">
      <fieldset className="cyber-metric-groups">
        <legend className="sr-only">지표 묶음</legend>
        {GROUP_ORDER.map((group) => (
          <label key={group} data-current={!query.issueId && group === current}>
            <input type="radio" name="metric-group" className="sr-only" checked={group === open} onChange={() => setOpen(group)} />
            {GROUP_LABELS[group]}
          </label>
        ))}
      </fieldset>
      <div role="group" aria-label={GROUP_LABELS[open]} className="cyber-metric-list">
        {INDICATORS.filter((item) => item.group === open).map((item) => (
          <button
            key={item.id}
            type="button"
            title={item.description}
            aria-pressed={!query.issueId && query.indicatorId === item.id}
            onClick={() => query.setIndicator(item.id)}
            className="border border-line bg-surface px-2 text-ink-muted aria-pressed:border-accent aria-pressed:bg-accent-soft aria-pressed:text-accent-text"
          >
            {displayLabel(item, series)}
          </button>
        ))}
      </div>
    </nav>
  );
}
