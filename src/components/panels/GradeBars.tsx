import type { GradePyramidRows } from "@/lib/history/grades";

export const count = (value: number) => value.toLocaleString("ko-KR");
export const change = (from: number, to: number) => {
  const percent = ((to - from) / from) * 100;
  return `${percent < 0 ? "−" : "+"}${Math.abs(percent).toFixed(1)}%`;
};

/** One bar per grade, with a mark where the same grade stood in the first survey. */
export default function GradeBars({ rows, max, first, year }: GradePyramidRows & { year: number }) {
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
