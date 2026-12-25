"use client";

import { changesBefore, changesSince, historyOf } from "@/lib/history/year";
import { useSchoolHistory, useYear } from "@/lib/history/YearProvider";
import type { School } from "@/lib/schools/types";

/** What has become of a school: its students in every survey, on one scale from zero, and its names and moves. */
export default function SchoolYears({ school }: { school: School }) {
  const { year, error } = useYear();
  const history = useSchoolHistory();
  const past = history && historyOf(history, school.id);
  const since = changesSince(school);
  const notes = since.length || !past ? since : changesBefore(past, history.years[0]);
  const max = Math.max(1, ...(past?.students ?? []).map((value) => value ?? 0));
  if (!past && !notes.length && error) return null;

  return (
    <div className="school-years mt-2 text-[11px] text-ink-muted" aria-busy={!past && !error}>
      {past ? <>
        <p>연도별 학생수</p>
        <ol className="mt-1 grid grid-cols-5 gap-1">
          {history.years.map((survey, index) => {
            const students = past.students[index];
            const shown = survey === year;
            return (
              <li key={survey} data-shown={shown} className="flex flex-col items-center text-center">
                <span className="sr-only" data-testid="spoken">{survey}년 {students === null ? "조사에 없음" : `${students.toLocaleString("ko-KR")}명`}</span>
                <span aria-hidden="true" className={`leading-4 ${shown ? "font-bold text-ink" : ""}`}>{students === null ? "–" : students.toLocaleString("ko-KR")}</span>
                <span aria-hidden="true" className="flex h-7 w-full items-end justify-center border-b border-line">
                  <span className={`school-years-bar block w-5 rounded-t-[3px] ${shown ? "bg-accent" : "bg-ink-muted/45"}`} style={{ height: `${((students ?? 0) / max) * 100}%` }} />
                </span>
                <span aria-hidden="true" className={`leading-4 ${shown ? "font-bold text-ink" : ""}`}>{survey}</span>
              </li>
            );
          })}
        </ol>
      </> : !error && <div aria-hidden="true" className="h-[81px]" />}
      {notes.map((note) => <p key={note} className="mt-1 text-accent-text">{note}</p>)}
    </div>
  );
}
