/**
 * The shapes of public/data/school-history.json and public/data/grades.json.
 * No React import: the data pipeline writes these files with the same types
 * the app reads them with.
 */
import type { SchoolLevel } from "../indicators/types";

export const YEARLY_FIELDS = ["students", "classes", "teachers", "entrants", "specialClasses", "specialStudents"] as const;
export type YearlyField = (typeof YEARLY_FIELDS)[number];

/**
 * One value per survey, in the order of `SchoolHistoryFile.years`. `null`
 * means the school was not open in that survey, never "0" and never "the
 * survey did not say": the pipeline refuses a file where those would mix.
 */
export type YearlyValues = Record<YearlyField, (number | null)[]>;

/** Where a school stood in earlier surveys, when that is not where it stands now. */
export interface FormerSite {
  /** First and last survey at this site. */
  from: number;
  to: number;
  lat: number;
  lng: number;
  /** Set when only the 읍·면·동 is known: the point lies in that district, not at the school. */
  near?: string;
}

export interface SchoolHistory extends YearlyValues {
  /** Earlier names, oldest first, each with the last survey that used it. */
  formerNames?: { name: string; until: number }[];
  formerSites?: FormerSite[];
}

/** A school that was open in an earlier survey and is gone from the latest one. */
export interface ClosedSchool extends SchoolHistory {
  id: string;
  name: string;
  level: SchoolLevel;
  branch: boolean;
  regionCode: string;
  lat: number;
  lng: number;
  near?: string;
  /** First survey that lists it as 폐교. */
  closedIn: number;
}

export interface HistorySource {
  name: string;
  url: string;
}

export interface SchoolHistoryFile {
  version: 1;
  years: number[];
  /** 조사 기준일 of each year, in the same order. */
  referenceDates: string[];
  source: HistorySource;
  /** Keyed by the `id` of schools.json; every school there has an entry. */
  schools: Record<string, SchoolHistory>;
  closed: ClosedSchool[];
}

export type GradeLevel = "elem" | "mid" | "high";

export interface GradesFile {
  version: 1;
  years: number[];
  referenceDates: string[];
  source: HistorySource;
  /** 시군 code (and 52000 for the province) → level → one list per year, 1학년 first. */
  regions: Record<string, Record<GradeLevel, number[][]>>;
  /** Pupils of 특수학교 per year. The survey reports no grade for them, so they are in no list above. */
  specialSchools: Record<string, number[]>;
}
