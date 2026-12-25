/**
 * Where the map can be taken. The finder, the story and the answers of
 * 지도에게 묻기 all move the map with a MapCommand, so the rules between the
 * parts of the address live here and nowhere else. Pure, no React import.
 */
import type { inferParserType } from "nuqs";

import type { RegionCode } from "../geo/regions";
import { DEFAULT_INDICATOR_ID } from "../indicators/registry";
import { issueById, resolveIssueMetric } from "../issues/registry";
import { filterSchools } from "../schools/filter";
import type { School } from "../schools/types";
import type { commandParsers } from "../state/urlState";

/** What a command leaves out stays as it is. */
export interface MapCommand {
  indicator?: string;
  /** An education question, shown instead of an indicator. */
  issue?: string;
  issueMetric?: string;
  /** null for the whole province. */
  region?: RegionCode | null;
  compareRegion?: RegionCode | null;
  school?: string | null;
  year?: number | null;
  scene?: "city" | "flat";
  /** The scene of 이야기 it belongs to. A command without one ends the story. */
  story?: SceneNumber;
  /** Also takes away what hides or marks some of the schools: a search, a school level, the ring around schools without entrants. */
  unfiltered?: true;
}

/** The part of the address that commands change, with its defaults filled in. */
export type MapState = inferParserType<typeof commandParsers>;
export type SceneNumber = NonNullable<MapState["story"]>;

/** What the rules need to know that the address does not say. */
export interface CommandContext {
  latestYear: number;
  /** Whether an indicator has a value for every survey. */
  yearly: (indicator: string) => boolean;
  /** The school a command names; absent if there is none with that id. */
  school?: Pick<School, "name" | "level" | "regionCode"> & {
    /** Part of the education question on the map, if there is one. */
    inIssue: boolean;
    /** The surveys it is in; null while the yearly file has not been loaded. */
    years: readonly number[] | null;
  };
}

/**
 * The changes to the address that carry out a command, empty if it is already
 * carried out. `analysis` also asks for the panel that explains a metric.
 */
export function commandQuery(command: MapCommand, now: MapState, { latestYear, yearly, school }: CommandContext, analysis = false): Partial<MapState> {
  const next = { ...now };
  const setYear = (year: number | null) => { next.year = year === latestYear ? null : year; };
  const noFilters = { q: "", schoolLevel: "all" } as const;
  const noIssue = { issue: null, issueMetric: null };

  next.story = command.story ?? null;
  if (command.scene) next.scene = command.scene;
  if (command.unfiltered) Object.assign(next, noFilters, { zeroEntrants: "off" });
  if (command.year !== undefined) setYear(command.year);
  // The card of a school would stay in front of the place that was asked for.
  if (command.region !== undefined) Object.assign(next, { region: command.region, school: null });
  if (command.compareRegion !== undefined) next.compareRegion = command.compareRegion;

  const issue = issueById(command.issue ?? (command.issueMetric ? now.issue : null));
  if (issue) {
    const same = issue.id === now.issue;
    Object.assign(next, { view: "issues", issue: issue.id, issueMetric: resolveIssueMetric(issue, command.issueMetric ?? (same ? now.issueMetric : null)) });
    // A search made for other schools would hide the ones the question is about.
    if (!same) Object.assign(next, noFilters);
  } else if (command.indicator) {
    Object.assign(next, { indicator: command.indicator, ...noIssue }, now.issue && noFilters);
    if (analysis) next.view = now.view === "schools" && (now.q || now.schoolLevel !== "all") ? "schools" : "statistics";
    else if (now.view === "issues") next.view = "statistics";
  }

  if (command.school === null) next.school = null;
  if (command.school && school) {
    next.school = command.school;
    const [shown] = filterSchools([{ ...school, id: command.school }], { name: next.q, level: next.schoolLevel, regionCode: null });
    if (!shown) Object.assign(next, noFilters);
    if (next.region) next.region = school.regionCode;
    if (next.issue && !school.inIssue) Object.assign(next, noIssue, next.view === "issues" && { view: "schools" });
    if (school.years) {
      const wanted = next.year ?? latestYear;
      if (command.year === undefined && !school.years.includes(wanted))
        setYear(school.years.reduce((best, year) => (Math.abs(year - wanted) < Math.abs(best - wanted) ? year : best)));
      if (!school.years.includes(latestYear) && !yearly(next.indicator)) next.indicator = DEFAULT_INDICATOR_ID;
    }
  }

  if (!next.region || next.region === next.compareRegion) next.compareRegion = null;
  return Object.fromEntries(Object.entries(next).filter(([key, value]) => value !== now[key as keyof MapState]));
}
