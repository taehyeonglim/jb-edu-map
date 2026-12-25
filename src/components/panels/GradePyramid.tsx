"use client";

import { PROVINCE_CODE, regionName, type RegionCode } from "@/lib/geo/regions";
import { gradeRows } from "@/lib/history/grades";
import { useGrades } from "@/lib/history/useGrades";
import { useYear } from "@/lib/history/YearProvider";
import { ACTIVE_PROFILE } from "@/lib/profiles";

import GradeBars, { change, count } from "./GradeBars";

/** How many pupils each grade has, on the survey that is on screen. */
export default function GradePyramid({ region }: { region: RegionCode | null }) {
  const { year } = useYear();
  const { grades, failed, retry } = useGrades();

  const place = region ? regionName(region) : `${ACTIVE_PROFILE.province.shortName} 전체`;
  const title = `학년별 학생수 · ${place}`;
  const pyramid = grades && gradeRows(grades, region, year);
  if (!pyramid) return (
    <section aria-label={title} aria-busy={!failed && !grades} className="analysis-chart cyber-frame min-h-[372px] p-3 text-xs text-ink-muted">
      <h3 className="text-sm font-semibold text-ink">{title}</h3>
      {failed || grades ? <>
        <p className="mt-2">학년별 자료를 불러오지 못했습니다.</p>
        <button type="button" className="mt-2 min-h-11 rounded border border-line px-3" onClick={retry}>다시 시도</button>
      </> : <p className="mt-2">학년별 자료 불러오는 중…</p>}
    </section>
  );

  const { rows, first } = pyramid;
  const index = grades.years.indexOf(year);
  const oldest = rows[0].now;
  const youngest = rows[rows.length - 1].now;
  const special = grades.specialSchools[region ?? PROVINCE_CODE]?.[index] ?? 0;

  return (
    <section aria-label={title} className="analysis-chart cyber-frame p-3">
      <h3 className="text-sm font-semibold">{title}</h3>
      {oldest > 0 && <p className="mt-1 text-xs"><strong>초1은 고3의 {Math.round((youngest / oldest) * 100)}%</strong><span className="text-ink-muted"> · {count(youngest)}명과 {count(oldest)}명</span></p>}
      <GradeBars {...pyramid} year={year} />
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
        기준 {grades.referenceDates[index]} · 일반학교의 특수학급 학생은 들어 있습니다.{special > 0 && ` 특수학교 ${count(special)}명은 학년 자료가 없어 빠졌습니다.`}
      </p>
    </section>
  );
}
