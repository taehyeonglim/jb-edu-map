"use client";

import { parseAsString, useQueryState } from "nuqs";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import Ask, { prepareAsk } from "@/components/ask/Ask";
import Finder from "@/components/find/Finder";
import KeepOffline from "@/components/offline/KeepOffline";
import SavePicture from "@/components/picture/SavePicture";
import Story from "@/components/story/Story";
import { worldChoice } from "@/components/world/capability";
import IssueExplorer from "@/components/panels/IssueExplorer";
import { useIssueData } from "@/lib/issues/useIssueData";
import { issueById } from "@/lib/issues/registry";
import { buildIssueModel } from "@/lib/issues/model";
import SchoolExplorer from "@/components/panels/SchoolExplorer";
import ExploreToolbar from "@/components/panels/ExploreToolbar";
import { SCHOOL_LEVEL_LABELS } from "@/lib/schoolVisuals";
import { filterSchools, hasCoordinates, type SchoolFilters } from "@/lib/schools/filter";
import MapShell from "@/components/map/MapShell";
import { SCENE_NAMES } from "@/components/map/scene";
import type { Shoot } from "@/components/map/useShoot";
import Footer from "@/components/panels/Footer";
import { chartValueText } from "@/lib/schools/chart";
import { buildMapMetric } from "@/lib/mapMetrics";
import RegionList from "@/components/panels/RegionList";
import RegionPanel from "@/components/panels/RegionPanel";
import MetricDetailCharts from "@/components/panels/MetricDetailCharts";
import Timeline from "@/components/panels/Timeline";
import TopBar from "@/components/panels/TopBar";
import type { MapCommand, SceneNumber } from "@/lib/commands/mapCommand";
import type { MapMarks } from "@/lib/legend";
import { pictureCaption } from "@/lib/picture/caption";
import { useMapCommand } from "@/lib/commands/useMapCommand";
import { DataProvider, useData, useRetry } from "@/lib/data/DataProvider";
import type { DataBundle } from "@/lib/data/types";
import type { FindItem } from "@/lib/find/items";
import { regionName, type RegionCode } from "@/lib/geo/regions";
import { absentSchool, factsForYear } from "@/lib/history/year";
import { useLatestData, useSchoolHistory, useYear, YearProvider } from "@/lib/history/YearProvider";
import { indicatorById } from "@/lib/indicators/registry";
import { ANALYSIS_REQUEST_EVENT, MAP_VIEWS, storyParser, useMapQuery } from "@/lib/state/urlState";
import { afterFilterUpdate } from "@/lib/state/filterHistory";

function CenteredMessage({ children }: { children: ReactNode }) {
  return (
    <div className="flex h-full w-full items-center justify-center bg-paper px-6 text-center text-sm text-ink-muted">
      {children}
    </div>
  );
}

/**
 * Task 6, Section A.5 — DataProvider's error state: shows the underlying
 * cause (load.ts's fetchJson throws e.g. "loadBundle: failed to fetch
 * /data/regions.geojson (HTTP 404)" — filename + HTTP status already
 * embedded in the message for the common "file missing/renamed" case) and a
 * "다시 시도" button that re-runs the SAME load from scratch via
 * DataProvider's useRetry().
 */
function DataErrorMessage({ error }: { error: string }) {
  const retry = useRetry();
  return (
    <div className="flex h-full w-full flex-col items-center justify-center gap-3 bg-paper px-6 text-center text-sm text-ink-muted">
      <p>데이터를 불러오지 못했습니다.</p>
      <p className="max-w-md text-xs text-ink-muted">{error}</p>
      <button
        type="button"
        onClick={retry}
        className="rounded bg-ink/5 px-3 py-1.5 text-ink hover:bg-ink/15"
      >
        다시 시도
      </button>
    </div>
  );
}

const ACTIONS: FindItem[] = [
  { id: "action:story", kind: "action", name: "이야기로 보기", detail: "지도가 차례로 보여주는 여섯 장면", command: { story: 1 } },
  { id: "action:province", kind: "action", name: "전북 전체 보기", detail: "처음 자리로", command: { region: null, school: null } },
  { id: "action:city", kind: "action", name: SCENE_NAMES.city, detail: "학교마다 학생 수만큼 빛나는 화면", also: ["빛", "3D", "기둥"], command: { scene: "city" } },
  { id: "action:flat", kind: "action", name: SCENE_NAMES.flat, detail: "위에서 내려다보는 화면", also: ["2D"], command: { scene: "flat" } },
];
const SAVE: FindItem = { id: "action:save", kind: "action", name: "지도 저장", detail: "지금 화면을 이미지나 연도 영상으로", also: ["공유", "사진", "그림", "캡처", "다운로드", "내보내기", "동영상", "PNG"] };
const ASK: FindItem = { id: "action:ask", kind: "action", name: "지도에게 묻기", detail: "자료를 찾아 문장으로 답합니다", also: ["질문", "물어보기", "대화", "AI", "인공지능", "클로드"] };

function DashboardInner({
  bundle,
  indicatorId,
  regionCode,
  setRegion,
  exploreRequest,
  finding,
  setFinding,
  story,
  setStory,
  canAsk,
}: {
  bundle: DataBundle;
  indicatorId: string;
  regionCode: RegionCode | null;
  setRegion: (code: RegionCode | null) => void;
  exploreRequest: number;
  finding: boolean;
  setFinding: (finding: boolean) => void;
  /** The scene of 이야기 that is open. */
  story: SceneNumber | null;
  setStory: (scene: SceneNumber | null) => void;
  canAsk: boolean;
}) {
  const def = indicatorById(indicatorId);
  if (!def) throw new Error(`Dashboard: unknown indicatorId "${indicatorId}"`);
  const {
    view: tab,
    setView: setTab,
    issueId,
    issueMetric,
    setIssue,
    setIssueMetric,
    issueLevel, compareRegion, zeroEntrants,
    search: name, schoolLevel: level, setSearch: setName, setSchoolLevel: setLevel,
  } = useMapQuery();

  const [highlightedSchoolId, updateHighlightedSchoolId] = useQueryState(
    "school",
    parseAsString.withOptions({ history: "push", shallow: true }),
  );
  // `bundle` is the survey on screen. The education questions exist only for the newest one.
  const latestData = useLatestData();
  const latest = latestData.status === "ready" ? latestData.bundle : bundle;
  const { year, pending: pendingYear, error: historyError, fixedBecause } = useYear();
  const [asking, setAsking] = useState(false);
  /** A question that was begun in the finder. */
  const [draft, setDraft] = useState<{ question: string } | null>(null);
  const askButtonRef = useRef<HTMLButtonElement>(null);
  const history = useSchoolHistory(highlightedSchoolId !== null || finding || asking || story !== null);
  const { state: issueState, retry: retryIssues } = useIssueData(
    !!issueId ||
      tab === "issues" ||
      ["special_classes", "special_students", "zero_entrant_schools"].includes(
        indicatorId,
      ),
    latest.schools,
  );
  const facts = useMemo(() => {
    if (issueState.status !== "ready") return null;
    return history && bundle !== latest ? factsForYear(issueState.data, history, year) : issueState.data;
  }, [issueState, history, bundle, latest, year]);
  const issueModel = useMemo(() => {
    const definition = issueById(issueId);
    return definition && issueState.status === "ready"
      ? buildIssueModel(bundle, issueState.data, definition, issueMetric, issueLevel)
      : null;
  }, [issueId, issueMetric, issueState, bundle, issueLevel]);
  const mapMetric = useMemo(
    () =>
      buildMapMetric(
        bundle,
        indicatorId,
        issueModel,
        facts,
      ),
    [bundle, indicatorId, issueModel, facts],
  );
  const needsFacts =
    !!issueId ||
    ["special_classes", "special_students", "zero_entrant_schools"].includes(
      indicatorId,
    );
  const metricPending = needsFacts && issueState.status !== "ready";
  const setHighlightedSchoolId = useCallback((id: string | null, options?: { history: "replace" }) => {
    const update = () => { void updateHighlightedSchoolId(id, options); };
    if (options?.history === "replace") update();
    else afterFilterUpdate(update);
  }, [updateHighlightedSchoolId]);
  const initiallyUnlocated = bundle.schools.schools.some((s) => s.id === highlightedSchoolId && !hasCoordinates(s));
  const [panelOpen, setPanelOpen] = useState(() => (tab !== "schools" || initiallyUnlocated) && typeof window !== "undefined" && window.matchMedia("(max-width: 1023px)").matches);
  const [collapsed, setCollapsed] = useState(
    tab === "schools" && !initiallyUnlocated,
  );
  const panelRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const reveal = () => {
      const content = panelRef.current?.querySelector<HTMLElement>('[role="tabpanel"]');
      if (content) content.scrollTop = 0;
      const compact = window.matchMedia("(max-width: 1023px)").matches;
      if (compact && document.activeElement?.closest('[aria-label="학교 탐색 및 시군 통계"]')) return;
      setCollapsed(compact);
      setPanelOpen(false);
    };
    window.addEventListener(ANALYSIS_REQUEST_EVENT, reveal);
    return () => window.removeEventListener(ANALYSIS_REQUEST_EVENT, reveal);
  }, []);
  const [handledExplore, setHandledExplore] = useState(0);
  if (handledExplore !== exploreRequest) {
    setHandledExplore(exploreRequest);
    setCollapsed(false);
    setPanelOpen(typeof window !== "undefined" && window.matchMedia("(max-width: 1023px)").matches);
  }
  /** Counts the commands that name a place: the camera flies there even if the address already says so. */
  const [flight, setFlight] = useState(0);
  /** Counts how often the lights have to come down once more. */
  const [arrival, setArrival] = useState(0);
  /** Whether the map draws a light for every student: a guess until the map is there, so that the story does not change its words. */
  const [lights, setLights] = useState(() => worldChoice() !== "off");
  /** Whether there is a live map to take a picture of. */
  const [live, setLive] = useState(false);
  const [saving, setSaving] = useState(false);
  const [shoot, setShoot] = useState<Shoot | null>(null);
  const panelButtonRef = useRef<HTMLButtonElement>(null);
  const panelReturnFocusRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const content = panelRef.current?.querySelector<HTMLElement>('[role="tabpanel"]');
    if (content) content.scrollTop = 0;
  }, [indicatorId, issueId, issueMetric]);
  const filteredSchools = useMemo(
    () =>
      filterSchools(issueModel?.schools ?? bundle.schools.schools, {
        name,
        level,
        regionCode,
      }),
    [bundle.schools, name, level, regionCode, issueModel],
  );
  /** Everything an education question puts on the map. */
  const issueSchools = useMemo(() => {
    if (!issueModel) return null;
    const base = [...issueModel.schools];
    if (issueModel.issue.id === "special-education") {
      const ids = new Set(base.map(s => s.id));
      base.push(...bundle.schools.schools.filter(s => s.level === "special" && !ids.has(s.id)));
    }
    return base;
  }, [issueModel, bundle]);
  const mapSchools = useMemo(
    () => (issueSchools ? filterSchools(issueSchools, { name, level, regionCode: null }) : filteredSchools),
    [issueSchools, filteredSchools, name, level],
  );
  // The city scene dims the other 시군 instead of putting their lights out.
  const provinceSchools = useMemo(
    () => (issueModel || !regionCode ? mapSchools : filterSchools(bundle.schools.schools, { name, level, regionCode: null })),
    [issueModel, regionCode, mapSchools, bundle.schools, name, level],
  );
  const selectedSchool = useMemo(() => {
    const shown = mapSchools.find((s) => s.id === highlightedSchoolId);
    if (shown || !highlightedSchoolId || !history) return shown ?? null;
    const absent = absentSchool(latest.schools.schools, history, highlightedSchoolId, year);
    return (absent && filterSchools([absent], { name, level, regionCode: null })[0]) || null;
  }, [mapSchools, highlightedSchoolId, history, latest, year, name, level]);
  const captionOf = useCallback((marks: MapMarks, world: boolean) => pictureCaption({
    bundle, indicatorId, metric: mapMetric, issue: issueModel, region: regionCode, compare: compareRegion, school: selectedSchool, level, name, marks, world,
  }), [bundle, indicatorId, mapMetric, issueModel, regionCode, compareRegion, selectedSchool, level, name]);
  // A school of another survey is only known once the yearly file is here.
  const lookingForSchool = !history && !historyError && !bundle.schools.schools.some((s) => s.id === highlightedSchoolId);
  useEffect(() => {
    if (highlightedSchoolId && !selectedSchool && !lookingForSchool)
      void setHighlightedSchoolId(null, { history: "replace" });
  }, [highlightedSchoolId, selectedSchool, lookingForSchool, setHighlightedSchoolId]);

  useEffect(() => {
    if (!selectedSchool || hasCoordinates(selectedSchool) || tab === "statistics" || collapsed) return;
    if (window.matchMedia("(max-width: 1023px)").matches && !panelOpen) return;
    panelRef.current
      ?.querySelector('[aria-label="선택한 학교"]')
      ?.scrollIntoView({ block: "nearest" });
  }, [selectedSchool, tab, collapsed, panelOpen]);

  useEffect(() => {
    if (!panelOpen && collapsed) return;
    const previous =
      panelReturnFocusRef.current ??
      (document.activeElement as HTMLElement | null);
    const opener = panelButtonRef.current;
    panelRef.current
      ?.querySelector<HTMLButtonElement>('[aria-label="패널 닫기"]')
      ?.focus();
    const close = (event: KeyboardEvent) => {
      const target = event.target;
      const otherDialog = target instanceof HTMLElement && target.closest('[role="dialog"]') && !panelRef.current?.contains(target);
      if (event.key === "Escape" && !event.defaultPrevented && !otherDialog) {
        event.preventDefault();
        event.stopImmediatePropagation();
        setPanelOpen(false);
        setCollapsed(true);
      }
    };
    document.addEventListener("keydown", close, true);
    return () => {
      document.removeEventListener("keydown", close, true);
      if (previous?.isConnected && previous.getClientRects().length) previous.focus();
      else opener?.focus();
    };
  }, [panelOpen, collapsed]);

  useEffect(() => {
    const compact = window.matchMedia("(max-width: 1023px)");
    const resize = () => {
      setPanelOpen(compact.matches && !collapsed);
    };
    compact.addEventListener("change", resize);
    return () => compact.removeEventListener("change", resize);
  }, [collapsed]);

  const closePanel = () => { setPanelOpen(false); setCollapsed(true); };
  /** 이야기 and the panel with the schools stand in its place while they are open. */
  const askShown = asking && !story && !panelOpen && collapsed;
  const openAsk = (question?: string) => {
    closePanel();
    setDraft(question ? { question } : null);
    setAsking(true);
  };
  const closeAsk = () => {
    setAsking(false);
    askButtonRef.current?.focus({ preventScroll: true });
  };
  const arrive = ({ school: id, region, story: scene }: MapCommand, mapOnly: boolean) => {
    const compact = window.matchMedia("(max-width: 1023px)").matches;
    if (mapOnly) {
      if (id || region !== undefined) setFlight((n) => n + 1);
    } else if (scene) {
      if (region !== undefined) setFlight((n) => n + 1);
      closePanel();
    } else if (id && latest.schools.schools.some((s) => s.id === id && !hasCoordinates(s))) {
      // Its card has no place on the map, so it is in the panel.
      setCollapsed(false);
      setPanelOpen(compact);
    } else if (id) {
      setFlight((n) => n + 1);
      closePanel();
      // A phone has no room for its card above the answers.
      if (compact) setAsking(false);
      requestAnimationFrame(() => document.getElementById("school-map")?.focus());
    } else if (region !== undefined) {
      setFlight((n) => n + 1);
      if (compact) closePanel();
    }
  };
  const run = useMapCommand({ latest, history, issueSchools, arrive });
  const selectSchool = (id: string | null) => run({ school: id });
  const changeFilters = (filters: SchoolFilters) => {
    setName(filters.name);
    setLevel(filters.level);
    if (filters.regionCode !== regionCode)
      setRegion(filters.regionCode as RegionCode | null);
  };
  const showStatistics = (code: RegionCode) => {
    setRegion(code);
    setTab("statistics");
    setCollapsed(false);
    setPanelOpen(window.matchMedia("(max-width: 1023px)").matches);
  };

  return (
    <div className="absolute inset-0 flex min-h-0 flex-col overflow-hidden">
      <span
        aria-live="polite"
        className="sr-only"
        data-testid="indicator-announcement"
      >{story ? "" : `지표 변경: ${mapMetric.title}`}</span>
      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {panelOpen && (
          <button
            type="button"
            aria-label="패널 바깥 닫기"
            onClick={() => { setPanelOpen(false); setCollapsed(true); }}
            className="cyber-explorer-backdrop lg:hidden"
          />
        )}
        <aside
          ref={panelRef}
          data-map-obstacle="panel"
          data-open={!collapsed}
          aria-label="학교 탐색 및 시군 통계"
          role={panelOpen ? "dialog" : undefined}
          aria-modal={panelOpen ? true : undefined}
          onKeyDown={(event) => {
            if (!panelOpen || event.key !== "Tab") return;
            const items = Array.from(
              event.currentTarget.querySelectorAll<HTMLElement>(
                'button, input, select, a[href], summary, [tabindex="0"]',
              ),
            ).filter(
              (el) =>
                el.getClientRects().length &&
                el.tabIndex >= 0 &&
                !el.hasAttribute("disabled"),
            );
            const first = items[0],
              last = items[items.length - 1];
            if (event.shiftKey && document.activeElement === first) {
              event.preventDefault();
              last?.focus();
            } else if (!event.shiftKey && document.activeElement === last) {
              event.preventDefault();
              first?.focus();
            }
          }}
          className={`cyber-explorer cyber-frame ${panelOpen ? "flex" : "hidden"} ${collapsed ? "lg:hidden" : "lg:flex"} flex-col`}
        >
          <div className="flex shrink-0 items-center gap-1 border-b border-line px-3 py-2">
            <div
              role="tablist"
              aria-label="탐색 유형"
              className="flex flex-1 gap-1"
            >
              {MAP_VIEWS.map((value, index) => (
                <button
                  type="button"
                  role="tab"
                  id={`tab-${value}`}
                  aria-controls={`panel-${value}`}
                  aria-selected={tab === value}
                  tabIndex={tab === value ? 0 : -1}
                  key={value}
                  onClick={() => setTab(value)}
                  onKeyDown={(event) => {
                    if (
                      ["ArrowLeft", "ArrowRight", "Home", "End"].includes(
                        event.key,
                      )
                    ) {
                      event.preventDefault();
                      const next =
                        event.key === "Home"
                          ? MAP_VIEWS[0]
                          : event.key === "End"
                            ? MAP_VIEWS[MAP_VIEWS.length - 1]
                            : MAP_VIEWS[
                                (index +
                                  (event.key === "ArrowRight"
                                    ? 1
                                    : MAP_VIEWS.length - 1)) %
                                  MAP_VIEWS.length
                              ];
                      setTab(next);
                      document.getElementById(`tab-${next}`)?.focus();
                    }
                  }}
                  className={`min-h-11 rounded-lg px-3 text-sm ${tab === value ? "bg-accent-soft font-semibold text-accent-text" : "text-ink-muted hover:bg-paper"}`}
                >
                  {value === "schools"
                    ? "학교 탐색"
                    : value === "issues"
                      ? "교육문제"
                      : "시군 통계"}
                </button>
              ))}
            </div>
            <button
              type="button"
              aria-label="패널 닫기"
              onClick={() => {
                setPanelOpen(false);
                setCollapsed(true);
              }}
              className="min-h-11 min-w-11 rounded-lg text-ink-muted hover:bg-paper"
            >
              ✕
            </button>
          </div>
          <div
            className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain p-4"
            role="tabpanel"
            id={`panel-${tab}`}
            aria-labelledby={`tab-${tab}`}
          >
            <ExploreToolbar title={mapMetric.title} compact={tab !== "schools"} />
            {tab === "schools" ? (
              <SchoolExplorer
                metric={mapMetric}
                sourceFile={bundle.schools}
                exportContext={issueModel ? `교육문제=${issueModel.issue.title}; 지표=${issueModel.title}; 집계 학교급=${issueModel.issue.id === "school-size" ? SCHOOL_LEVEL_LABELS[issueModel.level ?? "elem"] : "지표별 정의 참조"}` : `지표=${mapMetric.title}`}
                schools={filteredSchools}
                filters={{ name, level, regionCode }}
                onFilters={changeFilters}
                selectedSchoolId={highlightedSchoolId}
                selectedSchool={selectedSchool && !hasCoordinates(selectedSchool) ? selectedSchool : null}
                onSelect={selectSchool}
                onStatistics={showStatistics}
              />
            ) : tab === "issues" ? (
              issueState.status === "ready" ? (
                <IssueExplorer
                  bundle={latest}
                  data={issueState.data}
                  model={issueModel}
                  issueId={issueId}
                  region={regionCode}
                  schools={filteredSchools}
                  selectedSchool={selectedSchool}
                  onIssue={(id) => {
                    setHighlightedSchoolId(null);
                    setIssue(id);
                  }}
                  onMetric={(metric) => {
                    setHighlightedSchoolId(null);
                    setIssueMetric(metric);
                  }}
                  onRegion={setRegion}
                  onSchool={selectSchool}
                  onStatistics={showStatistics}
                  onSearch={(code) => {
                    setName("");
                    setLevel("all");
                    setRegion(code);
                    setTab("schools");
                  }}
                />
              ) : issueState.status === "error" ? (
                <div role="alert" className="space-y-3 text-sm">
                  <p>{issueState.message}</p>
                  <button
                    className="min-h-11 rounded border border-line px-3"
                    onClick={retryIssues}
                  >
                    다시 시도
                  </button>
                </div>
              ) : (
                <p role="status" className="py-8 text-sm text-ink-muted">
                  교육문제 자료 불러오는 중…
                </p>
              )
            ) : (
              <>
                {issueModel ? (
                  <section
                    aria-label="선택 지표 시군 비교"
                    className="space-y-3"
                  >
                    <h2 className="font-semibold">{issueModel.title}</h2>
                    <p className="text-xs text-ink-muted">
                      {issueModel.date} · 시군 전체 집계
                    </p>
                    <p className="text-sm">{issueModel.provinceText}</p>
                    <ul className="space-y-1">
                      {issueModel.regions.map((row) => (
                        <li key={row.code}>
                          <button
                            className="flex min-h-11 w-full items-center justify-between rounded border border-line p-3 text-sm aria-pressed:bg-accent-soft"
                            aria-pressed={regionCode === row.code}
                            onClick={() => setRegion(row.code)}
                          >
                            <span>
                              {
                                bundle.regions.features.find(
                                  (f) => f.properties.code === row.code,
                                )?.properties.name
                              }
                            </span>
                            <span>{row.text}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                    <p className="text-xs text-ink-muted">{issueModel.note}</p>
                  </section>
                ) : regionCode ? (
                  <RegionPanel
                    bundle={bundle}
                    metric={mapMetric}
                    facts={facts}
                    highlightedSchoolId={highlightedSchoolId}
                    onHighlightSchool={selectSchool}
                    showSchools={false}
                  />
                ) : (
                  <div className="space-y-4">
                    <section className="cyber-frame p-3" aria-label="선택 지표 요약"><h2 className="font-semibold">{mapMetric.title}</h2><p className="mt-1 text-lg font-bold tabular-nums">{mapMetric.summary}</p><p className="mt-1 text-xs text-ink-muted">{mapMetric.date}</p></section>
                    <MetricDetailCharts bundle={bundle} indicator={indicatorId} metric={mapMetric} facts={facts} />
                    <RegionList bundle={bundle} />
                  </div>
                )}
                <footer
                  role="contentinfo"
                  aria-label="데이터 출처"
                  className="mt-4"
                >
                  <Footer manifest={bundle.manifest} />
                </footer>
              </>
            )}
          </div>
        </aside>
        {canAsk && (
          <Ask
            open={askShown}
            draft={draft}
            about={{
              showing: mapMetric.title,
              region: regionCode && regionName(regionCode),
              school: selectedSchool && { name: selectedSchool.name, region: regionName(selectedSchool.regionCode) },
              year,
            }}
            run={run}
            onClose={closeAsk}
          />
        )}
        <main inert={panelOpen || undefined} className="relative min-h-0 min-w-0 flex-1 overflow-hidden">
          <MapShell
            mapMetric={mapMetric}
            indicatorId={indicatorId}
            selectedCode={regionCode}
            // During the story only a 시군 is a choice; a press on the sea is not.
            onSelect={story ? (code) => { if (code) run({ region: code }); } : setRegion}
            telling={story !== null}
            asking={askShown}
            arrival={arrival}
            onLights={setLights}
            onLive={setLive}
            shoot={shoot}
            highlightedSchoolId={highlightedSchoolId}
            selectedSchool={selectedSchool}
            onHighlightSchool={selectSchool}
            onSchoolStatistics={showStatistics}
            schools={mapSchools}
            provinceSchools={provinceSchools}
            compareCode={compareRegion}
            emphasizeZero={zeroEntrants}
            flight={flight}
            issueModel={issueModel}
            schoolFacts={facts}
            statisticsVisible={
              tab === "statistics" || mapMetric.kind === "region" || !!mapMetric.regionOverlay
            }
            interactionBlocked={panelOpen}
          />
          {story ? (
            <Story
              at={story}
              latest={latest}
              history={history}
              lights={lights}
              waiting={pendingYear !== null}
              busy={finding || saving}
              run={run}
              onScene={setStory}
              onCurtain={() => setArrival((n) => n + 1)}
              onFind={() => setFinding(true)}
              onClose={() => setStory(null)}
            />
          ) : <Timeline bundle={bundle} held={saving} />}
          {!story && metricPending && (
            <div
              role="status"
              className="absolute inset-0 z-20 flex items-center justify-center bg-surface/90 p-6 text-sm"
            >
              {issueState.status === "error" ? (
                <div>
                  <p>선택 지표 자료를 불러오지 못했습니다.</p>
                  <button className="min-h-11 underline" onClick={retryIssues}>
                    다시 시도
                  </button>
                </div>
              ) : (
                "선택한 교육지표 자료를 불러오는 중…"
              )}
            </div>
          )}
          {!story && <div className="cyber-corner" data-map-obstacle="explore"><button
            ref={panelButtonRef}
            type="button"
            onClick={(event) => {
              panelReturnFocusRef.current = event.currentTarget;
              setPanelOpen(window.matchMedia("(max-width: 1023px)").matches);
              setCollapsed(false);
            }}
            className="cyber-explore-button cyber-frame min-h-11 px-3 text-sm font-medium"
            aria-expanded={panelOpen || !collapsed}
          >
            학교·통계
          </button>
          {canAsk && (
            <button
              ref={askButtonRef}
              type="button"
              className="cyber-explore-button cyber-frame min-h-11 px-3 text-sm font-medium"
              aria-label="지도에게 묻기"
              aria-expanded={askShown}
              onClick={() => (askShown ? setAsking(false) : openAsk())}
              onPointerEnter={prepareAsk}
              onFocus={prepareAsk}
            >
              묻기
            </button>
          )}
          {live && !metricPending && (
            <button type="button" className="cyber-explore-button cyber-frame min-h-11 px-3 text-sm font-medium" aria-label="지도 저장" onClick={() => setSaving(true)}>
              저장
            </button>
          )}</div>}
          {!story && !panelOpen && !selectedSchool && <button type="button" className="cyber-analysis-peek cyber-frame lg:hidden" data-map-obstacle="analysis-peek" aria-label="분석 펼치기" onClick={() => { setCollapsed(false); setPanelOpen(true); }}>
            <strong className="min-w-0 truncate text-sm">{metricPending ? "자료 불러오는 중…" : mapMetric.summary}</strong>
            <span className="shrink-0 text-xs text-accent-text">분석 펼치기 ↑</span>
          </button>}
          {!story && selectedSchool && !hasCoordinates(selectedSchool) && (
            <button
              type="button"
              aria-label={`${selectedSchool.name} 학교 정보 보기`}
              onClick={(event) => {
                panelReturnFocusRef.current = event.currentTarget;
                setPanelOpen(window.matchMedia("(max-width: 1023px)").matches);
                if (tab !== "issues") setTab("schools");
                requestAnimationFrame(() =>
                  panelRef.current
                    ?.querySelector('[aria-label="선택한 학교"]')
                    ?.scrollIntoView({ block: "nearest" }),
                );
              }}
              className={`${panelOpen ? "hidden" : ""} absolute bottom-[var(--bars)] left-16 right-3 z-10 rounded-xl border border-accent/30 bg-surface p-3 text-left text-sm shadow-lg lg:hidden`}
            >
              <span className="font-semibold">{selectedSchool.name}</span>
              <span className="ml-2 text-xs text-ink-muted">
                학교 정보 보기
              </span>
              {mapMetric.kind !== "region" && (
                <span className="block text-xs text-ink-muted">
                  {mapMetric.title} ·{" "}
                  {chartValueText(
                    mapMetric.value(selectedSchool),
                    mapMetric.unit,
                  )}
                </span>
              )}
            </button>
          )}
        </main>
      </div>
      <Finder
        open={finding}
        onOpenChange={setFinding}
        latest={latest}
        history={history}
        actions={[...(canAsk ? [ASK] : []), ...ACTIONS, ...(live && !metricPending ? [SAVE] : [])]}
        yearly={!fixedBecause}
        onChoose={(item) => {
          if (item.id === SAVE.id) setSaving(true);
          else if (item.id === ASK.id) openAsk();
          else if (item.command) run(item.command, { analysis: item.kind === "indicator" || item.kind === "issue" });
        }}
        onAsk={canAsk ? openAsk : undefined}
      />
      <SavePicture open={saving} onOpenChange={setSaving} onShoot={setShoot} captionOf={captionOf} />
      <KeepOffline ready={live} />
    </div>
  );
}

function DashboardBody({ canAsk }: { canAsk: boolean }) {
  // URL is the source of truth for indicatorId (nuqs) — this replaces Task
  // 2's local useState. Called unconditionally here (not inside the
  // status === "ready" branch below), so the URL is established immediately
  // and TopBar (rendered regardless of load status) always has it.
  const { indicatorId, regionCode, setRegion } = useMapQuery();
  const state = useData();
  const [exploreRequest, setExploreRequest] = useState(0);
  const [finding, setFinding] = useState(false);
  const [story, setStory] = useQueryState("story", storyParser);
  const bundle = state.status === "ready" ? state.bundle : null;

  return (
    <div className="cyber-shell bg-paper text-ink" data-story={story ?? undefined}>
      <TopBar
        indicatorId={indicatorId}
        bundle={bundle}
        onExploreIssues={() => setExploreRequest(n => n + 1)}
        onFind={() => setFinding(true)}
        onStory={() => afterFilterUpdate(() => { void setStory(1, { history: "push" }); })}
      />
      {state.status === "loading" && (
        <CenteredMessage>데이터 불러오는 중…</CenteredMessage>
      )}
      {state.status === "error" && <DataErrorMessage error={state.error} />}
      {state.status === "ready" && (
        <DashboardInner
          bundle={state.bundle}
          exploreRequest={exploreRequest}
          finding={finding}
          setFinding={setFinding}
          story={story}
          setStory={(scene) => void setStory(scene)}
          canAsk={canAsk}
          indicatorId={indicatorId}
          regionCode={regionCode}
          setRegion={setRegion}
        />
      )}
    </div>
  );
}

/** `canAsk` is whether there is a key for 지도에게 묻기. */
export default function Dashboard({ canAsk = false }: { canAsk?: boolean }) {
  return (
    <DataProvider>
      <YearProvider>
        <DashboardBody canAsk={canAsk} />
      </YearProvider>
    </DataProvider>
  );
}
