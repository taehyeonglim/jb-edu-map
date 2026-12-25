/**
 * URL-synchronized state for the map's selected indicator and region, via
 * nuqs (v2). The URL is the single source of truth for both — share,
 * refresh, and back/forward all just re-derive state from it; no React
 * state duplicates these values anywhere else in the app (see the task
 * brief's "상태·데이터 흐름" excerpt).
 *
 * `region` (시군 selection) is parsed/typed here the same way. useMapQuery()
 * exposes both as regionCode/setRegion, consumed by Dashboard/DeckMap for
 * the map's click/keyboard/RegionList selection.
 */
"use client";

import { parseAsInteger, parseAsNumberLiteral, parseAsString, parseAsStringLiteral, throttle, useQueryStates } from "nuqs";
import { commandQuery, type MapCommand } from "../commands/mapCommand";
import type { SchoolFilters } from "../schools/filter";
import { afterFilterUpdate, trackFilterUpdate } from "./filterHistory";

import { ISSUE_IDS, ISSUE_METRICS, issueById, resolveIssueMetric } from "../issues/registry";

export const MAP_VIEWS = ["schools", "issues", "statistics"] as const;
export type MapPanelView = (typeof MAP_VIEWS)[number];
/** UI-only request: selecting the same indicator again also reopens its analysis. */
export const ANALYSIS_REQUEST_EVENT = "edu-map:analysis-request";

import { REGION_CODES, type RegionCode } from "../geo/regions";
import { DEFAULT_INDICATOR_ID, INDICATOR_IDS } from "../indicators/registry";

/**
 * Invalid or missing -> DEFAULT_INDICATOR_ID. The map always has an
 * indicator selected, so this parser never surfaces null to callers.
 */
export const indicatorParser = parseAsStringLiteral(INDICATOR_IDS).withDefault(DEFAULT_INDICATOR_ID);

/**
 * Invalid or missing -> null (no 시군 selected). REGION_CODES deliberately
 * excludes '52000' (전북 전체, the province aggregate row) — it is not a
 * selectable 시군, so `?region=52000` parses to null same as any other
 * unrecognized value.
 */
export const regionParser = parseAsStringLiteral(REGION_CODES);

/** Shared by useMapQuery() and tests/unit/urlState.test.ts's createLoader() check. */
export const mapQueryParsers = {
  // Keep client-only search on the normal queue. Navigation waits for the
  // pending filter replacement below, including nuqs' default URL throttle.
  q: parseAsString.withDefault(""),
  schoolLevel: parseAsStringLiteral(["all", "elem", "mid", "high", "special"] as const).withDefault("all"),
  indicator: indicatorParser,
  // The survey year; absent for the newest one, so plain links stay current after a data update.
  year: parseAsInteger,
  region: regionParser,
  view: parseAsStringLiteral(MAP_VIEWS).withDefault("schools"),
  issue: parseAsStringLiteral(ISSUE_IDS),
  issueMetric: parseAsStringLiteral(ISSUE_METRICS),
  compareRegion: regionParser,
  issueLevel: parseAsStringLiteral(["elem", "mid", "high"] as const).withDefault("elem"),
  zeroEntrants: parseAsStringLiteral(["on", "off"] as const).withDefault("off"),
};

export const sceneParser = parseAsStringLiteral(["city", "flat"] as const);
/** The scene of 이야기 that is open; absent while the map is not telling anything. */
export const storyParser = parseAsNumberLiteral([1, 2, 3, 4, 5, 6] as const);

/** Every key a map command may change. One hook writes them together, so that a single Back takes a command back. */
export const commandParsers = { ...mapQueryParsers, school: parseAsString, scene: sceneParser, story: storyParser };

export interface MapQuery {
  search: string;
  schoolLevel: SchoolFilters["level"];
  setSearch: (name: string) => void;
  setSchoolLevel: (level: SchoolFilters["level"]) => void;
  resetFilters: () => void;
  view: MapPanelView;
  compareRegion: RegionCode | null;
  issueLevel: "elem" | "mid" | "high";
  zeroEntrants: boolean;
  setCompareRegion: (code: RegionCode | null) => void;
  setIssueLevel: (level: "elem" | "mid" | "high") => void;
  setZeroEntrants: (enabled: boolean) => void;
  issueId: string | null;
  issueMetric: string | null;
  setView: (view: MapPanelView) => void;
  setIssue: (id: string | null, metric?: string) => void;
  setIssueMetric: (metric: string) => void;
  indicatorId: string;
  /** What the address asks for. The year on screen is useYear().year: not every year exists or is loaded. */
  year: number | null;
  setYear: (year: number | null) => void;
  regionCode: RegionCode | null;
  /** Replaces the current history entry — switching indicators doesn't clutter back/forward. */
  setIndicator: (id: string) => void;
  /**
   * A transition to/from "nothing selected" (null <-> code) pushes a new
   * history entry — Back after Esc/✕ restores the prior selection, and Back
   * after the first selection returns to the unselected list, per the task
   * brief. A transition BETWEEN two selected regions (arrow-key cycling, a
   * canvas click on a different region, …) instead REPLACES the current
   * entry, so cycling doesn't push one history entry per step (fix round 1,
   * review finding #2) — see the history-mode branch inside useMapQuery.
   */
  setRegion: (code: RegionCode | null) => void;
}

/**
 * The single hook every component reads/writes {indicator, region} through.
 * Multiple components may call this independently (e.g. both Dashboard and
 * IndicatorMenu do) — nuqs keeps them in sync via the URL, so no prop
 * drilling of the setters is needed.
 */
export function useMapQuery(): MapQuery {
  const [state, setQuery] = useQueryStates(mapQueryParsers, {
    history: "replace",
    shallow: true,
  });
  const { q, schoolLevel, indicator, year, region, view, issue, issueMetric, compareRegion, issueLevel, zeroEntrants } = state;

  const definition = issueById(issue);
  // No survey, school or scene is named here, so nothing has to be known about them.
  const withAnalysis = (command: MapCommand) =>
    commandQuery(command, { ...state, school: null, scene: null, story: null }, { latestYear: 0, yearly: () => true }, true);
  return {
    search: q,
    schoolLevel,
    setSearch(name) { trackFilterUpdate(setQuery({ q: name })); },
    setSchoolLevel(level) { trackFilterUpdate(setQuery({ schoolLevel: level })); },
    resetFilters() { trackFilterUpdate(setQuery({ q: null, schoolLevel: null, year: null, region: null, compareRegion: null }, { limitUrlUpdates: throttle(0) })); },
    view,
    compareRegion: region && compareRegion !== region ? compareRegion : null,
    issueLevel,
    zeroEntrants: zeroEntrants === "on",
    setCompareRegion(code) { void setQuery({ compareRegion: code === region ? null : code }); },
    setIssueLevel(level) { void setQuery({ issueLevel: level }); },
    setZeroEntrants(enabled) { void setQuery({ zeroEntrants: enabled ? "on" : "off" }); },
    issueId: definition?.id ?? null,
    issueMetric: definition ? resolveIssueMetric(definition, issueMetric) : null,
    setView(next) {
      afterFilterUpdate(() => { void setQuery({ view: next }, { history: "push" }); });
    },
    setIssue(id, metric) {
      const next = issueById(id);
      const patch = next
        ? withAnalysis({ issue: next.id, issueMetric: metric ?? next.metrics[0] })
        : { view: "issues" as const, issue: null, issueMetric: null, ...(definition ? { q: "", schoolLevel: "all" as const } : {}) };
      afterFilterUpdate(() => { void setQuery(patch, { history: "push", limitUrlUpdates: throttle(0) }); });
      if (next && typeof window !== "undefined") window.dispatchEvent(new Event(ANALYSIS_REQUEST_EVENT));
    },
    setIssueMetric(metric) {
      if (definition) void setQuery({ issueMetric: resolveIssueMetric(definition, metric) });
    },
    indicatorId: indicator,
    year,
    setYear(next) { void setQuery({ year: next }); },
    regionCode: region,
    setIndicator(id) {
      void setQuery(withAnalysis({ indicator: id }), { limitUrlUpdates: throttle(0) });
      if (typeof window !== "undefined") window.dispatchEvent(new Event(ANALYSIS_REQUEST_EVENT));
    },
    setRegion(code) {
      // History semantics (fix round 1, review finding #2): only a
      // transition to/from "nothing selected" pushes — a transition between
      // two selected regions (any path: arrow keys, a list click while
      // already selected, a canvas click on a different region, ...)
      // replaces instead, so e.g. cycling ←/→ through several regions
      // doesn't push one history entry per step (which would make a single
      // Back only undo the last step, instead of leaving the map). `region`
      // here is the CURRENT value from this render's useQueryStates()
      // destructure above, so this always compares against the selection
      // being replaced, not a stale snapshot.
      const history = code === null || region === null ? "push" : "replace";
      const update = () => { void setQuery({ region: code, ...(!code || code === compareRegion ? { compareRegion: null } : {}) }, { history }); };
      if (history === "push") afterFilterUpdate(update);
      else update();
    },
  };
}
