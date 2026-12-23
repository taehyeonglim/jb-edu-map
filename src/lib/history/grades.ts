import { PROVINCE_CODE, type RegionCode } from "../geo/regions";
import type { GradesFile } from "./types";

/** Oldest pupils on top, the way a population pyramid is read. */
const LEVELS = [["high", "고", 3], ["mid", "중", 3], ["elem", "초", 6]] as const;

export interface GradeRow {
  name: string;
  startsLevel: boolean;
  now: number;
  /** The same grade in the first survey; null where that is the one shown. */
  then: number | null;
}

export interface GradePyramidRows {
  rows: GradeRow[];
  max: number;
  /** The first survey. */
  first: number;
}

/** Every grade of one survey, or null for a survey that the file does not have. */
export function gradeRows(file: GradesFile, region: RegionCode | null, year: number): GradePyramidRows | null {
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
