"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

import { DataContext, useData, type DataState } from "../data/DataProvider";
import type { DataBundle } from "../data/types";
import { useMapQuery } from "../state/urlState";
import type { SchoolHistoryFile } from "./types";
import { bundleForYear } from "./year";

export interface YearState {
  /** Every survey the app has, oldest first. */
  years: readonly number[];
  /** The survey on screen. */
  year: number;
  /** A chosen survey whose data is still on its way; the screen keeps showing `year` until then. */
  pending: number | null;
  /** Why the year cannot be changed right now, if it cannot. */
  fixedBecause: string | null;
  error: string | null;
  setYear: (year: number) => void;
  retry: () => void;
  /** Starts loading the yearly file before a year is chosen. */
  prepare: () => void;
}

const nothing = () => {};
const YearContext = createContext<YearState>({ years: [], year: 0, pending: null, fixedBecause: null, error: null, setYear: nothing, retry: nothing, prepare: nothing });
const LatestContext = createContext<DataState | null>(null);
const HistoryContext = createContext<SchoolHistoryFile | null>(null);

async function loadHistory(bundle: DataBundle, signal: AbortSignal): Promise<SchoolHistoryFile> {
  const response = await fetch("/data/school-history.json", { cache: "no-cache", signal }).catch(() => null);
  if (!response?.ok) throw new Error("연도별 자료를 불러오지 못했습니다.");
  const file = (await response.json().catch(() => null)) as SchoolHistoryFile | null;
  // A deployment can land between the two requests; never mix their schools.
  const sameBuild = file?.version === 1 &&
    file.years.at(-1) === bundle.manifest.latestYear &&
    file.referenceDates.at(-1) === bundle.schools.referenceDate.stats &&
    bundle.schools.schools.every((school) => school.id in file.schools);
  if (!sameBuild) throw new Error("연도별 자료가 갱신 중입니다. 잠시 후 다시 시도해 주세요.");
  return file;
}

/**
 * Puts one survey on the whole screen. Everything below it reads the chosen
 * year through useData()/useBundle() as if it were the only one; the few parts
 * that must stay on the newest survey use useLatestData(). The yearly file is
 * loaded the first time a year, or a part of the screen, asks for it.
 */
export function YearProvider({ children }: { children: ReactNode }) {
  const data = useData();
  const query = useMapQuery();
  const [requested, setRequested] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ history: SchoolHistoryFile } | { error: string } | null>(null);
  const [opened, setOpened] = useState(false);
  const prepare = useCallback(() => setRequested(true), []);
  const retry = useCallback(() => {
    setResult(null);
    setAttempt((n) => n + 1);
  }, []);

  const bundle = data.status === "ready" ? data.bundle : null;
  const latest = bundle?.manifest.latestYear ?? 0;
  const years = bundle?.manifest.indicators.students_total.years ?? [];
  const fixedBecause = !bundle ? null
    : query.issueId ? `교육문제는 최신 조사로 봅니다 · ${bundle.schools.referenceDate.stats} 기준`
    : bundle.manifest.indicators[query.indicatorId].years.length < 2 ? `해마다 조사한 값이 없는 지표입니다 · ${bundle.indicators[query.indicatorId].referenceDate} 기준`
    : null;
  const wanted = query.year !== null && years.includes(query.year) && !fixedBecause ? query.year : latest;
  if (wanted !== latest && !requested) setRequested(true);

  useEffect(() => {
    if (!bundle || !requested) return;
    const controller = new AbortController();
    loadHistory(bundle, controller.signal).then(
      (history) => { if (!controller.signal.aborted) setResult({ history }); },
      (error: Error) => { if (!controller.signal.aborted) setResult({ error: error.message }); },
    );
    return () => controller.abort();
  }, [bundle, requested, attempt]);

  const history = result && "history" in result ? result.history : null;
  const year = history ? wanted : latest;
  const pending = !result && wanted !== latest ? wanted : null;
  // A link to an earlier year waits for it; a screen already in use never goes blank.
  const waiting = !bundle || (pending !== null && !opened);
  if (!waiting && !opened) setOpened(true);

  const shown = useMemo<DataState>(() => {
    if (!bundle) return data;
    if (waiting) return { status: "loading" };
    return year === latest || !history ? data : { status: "ready", bundle: bundleForYear(bundle, history, year) };
  }, [data, bundle, waiting, history, year, latest]);

  return (
    <LatestContext.Provider value={data}>
      <HistoryContext.Provider value={history}>
        <YearContext.Provider value={{
          years, year, pending, fixedBecause, retry, prepare,
          error: result && "error" in result ? result.error : null,
          setYear: (next) => query.setYear(next === latest ? null : next),
        }}>
          <DataContext.Provider value={shown}>{children}</DataContext.Provider>
        </YearContext.Provider>
      </HistoryContext.Provider>
    </LatestContext.Provider>
  );
}

export function useYear(): YearState {
  return useContext(YearContext);
}

/** Ties a chart over the years to the survey on screen. Empty while that cannot change: the chart then keeps its own year. */
export function useYearOfChart(): { year?: number; onYear?: (year: number) => void } {
  const { years, year, pending, fixedBecause, setYear } = useYear();
  return years.length < 2 || fixedBecause ? {} : { year: pending ?? year, onYear: setYear };
}

/** The newest survey, whatever year is on screen. */
export function useLatestData(): DataState {
  const data = useData();
  return useContext(LatestContext) ?? data;
}

/** Every survey of every school; null until it has been loaded, which this starts once it is `wanted`. */
export function useSchoolHistory(wanted = true): SchoolHistoryFile | null {
  const { prepare } = useYear();
  useEffect(() => { if (wanted) prepare(); }, [wanted, prepare]);
  return useContext(HistoryContext);
}
