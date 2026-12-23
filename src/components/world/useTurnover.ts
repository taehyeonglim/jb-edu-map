"use client";

import { useMemo } from "react";
import { regionName, type RegionCode } from "@/lib/geo/regions";
import { useLatestData, useSchoolHistory, useYear } from "@/lib/history/YearProvider";
import { turnover } from "@/lib/history/year";
import { ACTIVE_PROFILE } from "@/lib/profiles";

/** The yearly values that lights stand for. */
const FIELDS = { students_total: "students", teachers_total: "teachers", special_students: "specialStudents" } as const;

export interface Turnover { place: string; since: number; gone: number; come: number }

/** How many lights went out and came on since the first survey, in the province or in one 시군. Loads the yearly file once it is `wanted`. */
export function useTurnover(indicatorId: string, regionCode: RegionCode | null, wanted: boolean): Turnover | null {
  const { years, year } = useYear();
  const latest = useLatestData();
  const field = wanted ? FIELDS[indicatorId as keyof typeof FIELDS] : undefined;
  const history = useSchoolHistory(!!field);
  return useMemo(() => {
    if (!history || !field || year === years[0] || latest.status !== "ready") return null;
    // A school is either open today or in the list of closed ones, whatever year is on screen.
    const here = regionCode
      ? new Set([...latest.bundle.schools.schools, ...history.closed].filter((school) => school.regionCode === regionCode).map((school) => school.id))
      : undefined;
    return {
      place: regionCode ? regionName(regionCode) : `${ACTIVE_PROFILE.province.shortName} 전체`, since: years[0],
      ...turnover(history, field, years[0], year, here),
    };
  }, [history, field, year, years, regionCode, latest]);
}
