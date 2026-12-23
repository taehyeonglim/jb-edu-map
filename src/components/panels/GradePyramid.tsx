"use client";

import { useEffect, useState } from "react";

import { PROVINCE_CODE, regionName, type RegionCode } from "@/lib/geo/regions";
import type { GradesFile } from "@/lib/history/types";
import { useYear } from "@/lib/history/YearProvider";
import { ACTIVE_PROFILE } from "@/lib/profiles";

/** Oldest pupils on top, the way a population pyramid is read. */
const LEVELS = [["high", "고", 3], ["mid", "중", 3], ["elem", "초", 6]] as const;
const count = (value: number) => value.toLocaleString("ko-KR");
const change = (from: number, to: number) => {
  const percent = ((to - from) / from) * 100;
  return `${percent < 0 ? "−" : "+"}${Math.abs(percent).toFixed(1)}%`;
};

/** How many pupils each grade has, with a mark where the same grade stood in the first survey. */
export default function GradePyramid({ region }: { region: RegionCode | null }) {
  const { year } = useYear();
  const [attempt, setAttempt] = useState(0);
  const [file, setFile] = useState<GradesFile | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    fetch("/data/grades.json", { cache: "no-cache", signal: controller.signal })
      .then((response) => (response.ok ? response.json() : Promise.reject(new Error(`HTTP ${response.status}`))))
      .then((loaded: GradesFile) => { if (!controller.signal.aborted) setFile(loaded); })
      .catch(() => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [attempt]);

  const place = region ? regionName(region) : `${ACTIVE_PROFILE.province.shortName} 전체`;
  const title = `학년별 학생수 · ${place}`;
  const index = file?.version === 1 ? file.years.indexOf(year) : -1;
  if (!file || index < 0) return (
    <section aria-label={title} aria-busy={!failed && !file} className="analysis-chart cyber-frame min-h-[372px] p-3 text-xs text-ink-muted">
      <h3 className="text-sm font-semibold text-ink">{title}</h3>
      {failed || file ? <>
        <p className="mt-2">학년별 자료를 불러오지 못했습니다.</p>
        <button type="button" className="mt-2 min-h-11 rounded border border-line px-3" onClick={() => { setFailed(false); setFile(null); setAttempt((n) => n + 1); }}>다시 시도</button>
      </> : <p className="mt-2">학년별 자료 불러오는 중…</p>}
    </section>
  );

  const grades = file.regions[region ?? PROVINCE_CODE];
  const first = file.years[0];
  const rows = LEVELS.flatMap(([level, short, last]) => Array.from({ length: last }, (_, step) => {
    const grade = last - step;
    return { name: `${short}${grade}`, startsLevel: step === 0, now: grades[level][index][grade - 1], then: index > 0 ? grades[level][0][grade - 1] : null };
  }));
  // One scale for every survey, so a grade that shrinks also looks smaller while the years play.
  const max = Math.max(1, ...Object.values(grades).flat(2));
  const oldest = rows[0].now;
  const youngest = rows[rows.length - 1].now;
  const special = file.specialSchools[region ?? PROVINCE_CODE]?.[index] ?? 0;

  return (
    <section aria-label={title} className="analysis-chart cyber-frame p-3">
      <h3 className="text-sm font-semibold">{title}</h3>
      {oldest > 0 && <p className="mt-1 text-xs"><strong>초1은 고3의 {Math.round((youngest / oldest) * 100)}%</strong><span className="text-ink-muted"> · {count(youngest)}명과 {count(oldest)}명</span></p>}
      {index > 0 && <p className="mt-2 flex gap-4 text-xs text-ink-muted" aria-hidden="true">
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-4 rounded-r-[3px] bg-accent" />{year}년</span>
        <span className="flex items-center gap-1.5"><span className="h-3.5 w-0.5 bg-ink" />{first}년 같은 학년</span>
      </p>}
      <ul className="mt-2 text-xs">
        {rows.map(({ name, startsLevel, now, then }) => (
          <li key={name} title={then === null ? `${name} ${count(now)}명` : `${name} ${first}년 ${count(then)}명 → ${year}년 ${count(now)}명 (${change(then, now)})`}
            className={`grid grid-cols-[2rem_1fr_3.25rem] items-center gap-2 rounded-sm hover:bg-ink/5 ${startsLevel ? "mt-1.5" : ""}`}>
            <span className="sr-only" data-testid="spoken">{name} {count(now)}명{then !== null && `, ${first}년 ${count(then)}명`}</span>
            <span aria-hidden="true" className="text-ink-muted">{name}</span>
            <span aria-hidden="true" className="relative block h-6">
              <span className="grade-bar absolute inset-y-1.5 left-0 rounded-r-[4px] bg-accent transition-[width] duration-500" style={{ width: `${(now / max) * 100}%` }} />
              {then !== null && <span className="grade-mark absolute inset-y-0.5 -ml-px w-0.5 bg-ink shadow-[0_0_0_1px_var(--panel-fill)]" style={{ left: `${(then / max) * 100}%` }} />}
            </span>
            <span aria-hidden="true" className="text-right tabular-nums">{count(now)}</span>
          </li>
        ))}
      </ul>
      <details className="mt-2 text-xs">
        <summary className="min-h-11 cursor-pointer py-2 text-accent-text">표로 보기</summary>
        <table className="w-full">
          <thead><tr className="border-b border-line text-right text-ink-muted">
            <th scope="col" className="py-1 text-left font-normal">학년</th>
            {index > 0 && <th scope="col" className="font-normal">{first}년(명)</th>}
            <th scope="col" className="font-normal">{year}년(명)</th>
            {index > 0 && <th scope="col" className="font-normal">변화</th>}
          </tr></thead>
          <tbody>{rows.map(({ name, now, then }) => <tr key={name} className="border-b border-line/60 text-right tabular-nums">
            <th scope="row" className="py-1 text-left font-normal">{name}</th>
            {then !== null && <td>{count(then)}</td>}
            <td>{count(now)}</td>
            {then !== null && <td>{then ? change(then, now) : "–"}</td>}
          </tr>)}</tbody>
        </table>
      </details>
      <p className="mt-2 text-xs leading-relaxed text-ink-muted">
        기준 {file.referenceDates[index]} · 일반학교의 특수학급 학생은 들어 있습니다.{special > 0 && ` 특수학교 ${count(special)}명은 학년 자료가 없어 빠졌습니다.`}
      </p>
    </section>
  );
}
