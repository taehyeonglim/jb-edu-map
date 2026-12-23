import { PROVINCE_CODE, type RegionCode } from "@/lib/geo/regions";
import type { GradesFile } from "@/lib/history/types";

/** Oldest pupils on top, the way a population pyramid is read. */
const LEVELS = [["high", "고", 3], ["mid", "중", 3], ["elem", "초", 6]] as const;
export const count = (value: number) => value.toLocaleString("ko-KR");
export const change = (from: number, to: number) => {
  const percent = ((to - from) / from) * 100;
  return `${percent < 0 ? "−" : "+"}${Math.abs(percent).toFixed(1)}%`;
};

export interface GradeRow {
  name: string;
  startsLevel: boolean;
  now: number;
  /** The same grade in the first survey; null where that is the one shown. */
  then: number | null;
}

/** Every grade of one survey, or null for a survey that the file does not have. */
export function gradeRows(file: GradesFile, region: RegionCode | null, year: number): { rows: GradeRow[]; max: number; first: number } | null {
  const index = file.years.indexOf(year);
  if (index < 0) return null;
  const grades = file.regions[region ?? PROVINCE_CODE];
  return {
    first: file.years[0],
    // One scale for every survey, so a grade that shrinks also looks smaller while the years play.
    max: Math.max(1, ...Object.values(grades).flat(2)),
    rows: LEVELS.flatMap(([level, short, last]) => Array.from({ length: last }, (_, step) => {
      const grade = last - step;
      return { name: `${short}${grade}`, startsLevel: step === 0, now: grades[level][index][grade - 1], then: index > 0 ? grades[level][0][grade - 1] : null };
    })),
  };
}

/** One bar per grade, with a mark where the same grade stood in the first survey. */
export default function GradeBars({ rows, max, first, year }: { rows: GradeRow[]; max: number; first: number; year: number }) {
  return <>
    {year !== first && <p className="mt-2 flex gap-4 text-xs text-ink-muted" aria-hidden="true">
      <span className="flex items-center gap-1.5"><span className="h-2.5 w-4 rounded-r-[3px] bg-accent" />{year}년</span>
      <span className="flex items-center gap-1.5"><span className="h-3.5 w-0.5 bg-ink" />{first}년 같은 학년</span>
    </p>}
    <ul className="grade-bars mt-2 text-xs">
      {rows.map(({ name, startsLevel, now, then }) => (
        <li key={name} data-testid="grade-row" title={then === null ? `${name} ${count(now)}명` : `${name} ${first}년 ${count(then)}명 → ${year}년 ${count(now)}명 (${change(then, now)})`}
          className={`grid grid-cols-[2rem_1fr_3.25rem] items-center gap-2 rounded-sm hover:bg-ink/5 ${startsLevel ? "mt-1.5" : ""}`}>
          <span className="sr-only" data-testid="spoken">{name} {count(now)}명{then !== null && `, ${first}년 ${count(then)}명`}</span>
          <span aria-hidden="true" className="text-ink-muted">{name}</span>
          <span aria-hidden="true" className="grade-track relative block h-6">
            <span className="grade-bar absolute inset-y-1.5 left-0 rounded-r-[4px] bg-accent transition-[width] duration-500" style={{ width: `${(now / max) * 100}%` }} />
            {then !== null && <span className="grade-mark absolute inset-y-0.5 -ml-px w-0.5 bg-ink shadow-[0_0_0_1px_var(--panel-fill)]" style={{ left: `${(then / max) * 100}%` }} />}
          </span>
          <span aria-hidden="true" className="text-right tabular-nums">{count(now)}</span>
        </li>
      ))}
    </ul>
  </>;
}
