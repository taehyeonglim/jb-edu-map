"use client";

import { useEffect, useEffectEvent, useState, type KeyboardEvent } from "react";

import type { DataBundle } from "@/lib/data/types";
import { PROVINCE_CODE, regionName } from "@/lib/geo/regions";
import { useYear } from "@/lib/history/YearProvider";
import { indicatorById } from "@/lib/indicators/registry";
import { ACTIVE_PROFILE } from "@/lib/profiles";
import { useMapQuery } from "@/lib/state/urlState";
import { displayLabel, trend } from "@/lib/stats";
import { formatChangeSince } from "@/lib/tooltipText";

/** Long enough to read the caption of one survey before the next one arrives. */
const STEP_MS = 1400;

/** Chooses which survey the whole screen shows, or plays through all of them. `held`: something else needs the years to stand still. */
export default function Timeline({ bundle, held = false }: { bundle: DataBundle; held?: boolean }) {
  const { indicatorId, regionCode } = useMapQuery();
  const { years, year, pending, fixedBecause, error, setYear, retry, prepare } = useYear();
  const [playing, setPlaying] = useState(false);
  if (playing && (held || fixedBecause || error)) setPlaying(false);

  const advance = useEffectEvent(() => {
    const next = years[years.indexOf(year) + 1];
    if (next === undefined || next === years[years.length - 1]) setPlaying(false);
    if (next !== undefined) setYear(next);
  });
  useEffect(() => {
    if (!playing || pending !== null) return;
    const timer = setTimeout(advance, STEP_MS);
    return () => clearTimeout(timer);
  }, [playing, pending, year]);

  const def = indicatorById(indicatorId);
  if (!def || years.length < 2) return null;
  const first = years[0];
  const last = years[years.length - 1];
  const chosen = pending ?? year;
  const start = chosen === last ? first : chosen;
  const values = new Map(fixedBecause ? [] : trend(bundle.series[indicatorId], regionCode ?? PROVINCE_CODE).map((row) => [row.year, row.value]));
  const [then, now] = [values.get(first), values.get(year)];

  const pick = (next: number) => {
    setPlaying(false);
    setYear(next);
  };
  const jump = (event: KeyboardEvent<HTMLFieldSetElement>) => {
    const target = event.key === "Home" ? first : event.key === "End" ? last : null;
    if (target === null) return;
    event.preventDefault();
    pick(target);
    event.currentTarget.querySelector<HTMLInputElement>(`input[value="${target}"]`)?.focus();
  };

  return (
    <fieldset
      className="cyber-timeline cyber-frame"
      data-map-obstacle="timeline"
      disabled={!!fixedBecause}
      onPointerEnter={prepare}
      onFocus={prepare}
      onKeyDown={jump}
    >
      <legend className="sr-only">조사 연도</legend>
      <button
        type="button"
        className="cyber-timeline-play"
        aria-label={playing ? "멈춤" : `${start}년부터 재생`}
        title={playing ? "멈춤" : `${start}년부터 재생`}
        onClick={() => {
          if (!playing && start !== chosen) setYear(start);
          setPlaying(!playing);
        }}
      >
        <svg viewBox="0 0 16 16" aria-hidden="true"><path d={playing ? "M4 3h3v10H4zM9 3h3v10H9z" : "M4 2.5v11L13.5 8z"} /></svg>
      </button>
      <div className="cyber-timeline-caption" data-notice={!!(fixedBecause || error)} aria-live={playing ? "off" : "polite"}>
        {fixedBecause ? <span>{fixedBecause}</span>
          : error ? <><span>{error}</span><button type="button" onClick={retry}>다시 시도</button></>
          : <>
            <strong>{regionCode ? regionName(regionCode) : ACTIVE_PROFILE.province.shortName} {displayLabel(def, bundle.series)}</strong>
            <span>{pending !== null ? `${pending}년 자료 불러오는 중…` : then != null && now != null && year !== first ? formatChangeSince(def, first, now - then) : ""}</span>
          </>}
      </div>
      <div className="cyber-timeline-stops">
        {years.map((stop) => {
          const value = values.get(stop);
          return (
            <label key={stop} data-chosen={stop === chosen} data-passed={stop < chosen} data-pending={stop === pending}>
              <span className="cyber-timeline-dot">
                <input type="radio" name="survey-year" value={stop} checked={stop === chosen} onChange={() => pick(stop)} />
              </span>
              <span className="cyber-timeline-year">{stop}년</span>
              {value != null && (
                <span className="cyber-timeline-value">
                  {def.format(value)}{!def.format(value).endsWith(def.unit) && <span className="sr-only">{def.unit}</span>}
                </span>
              )}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
