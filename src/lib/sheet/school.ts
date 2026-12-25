/** What the page of one school says. Every sentence and number is worked out from the published data. */
import { formatInt } from "../format";
import { regionName } from "../geo/regions";
import type { SchoolHistory } from "../history/types";
import { periodAt } from "../history/year";
import { ACTIVE_PROFILE } from "../profiles";
import type { School } from "../schools/types";
import { SCHOOL_LEVEL_NAMES } from "../schoolVisuals";
import { HISTORY, PLACES, SCHOOLS } from "./data";
import { schoolIdFrom, schoolPath } from "./paths";
import { changeSince, longDate, sheetRow, type SheetRow } from "./wording";

export interface SchoolSheet {
  id: string;
  path: string;
  name: string;
  /** "초등학교", "초등학교 분교장" */
  kind: string;
  region: { code: string; name: string };
  /** False for a school that is gone from the newest survey. */
  open: boolean;
  /** Its pupils now, and against earlier. */
  lead: [string, string];
  notes: string[];
  years: number[];
  /** One per survey, null where the school was not in it. */
  students: (number | null)[];
  rows: SheetRow[];
  /** Every school of its kind nearby, by size. Null where there is nothing to compare. */
  among: { scope: string; rank: number; median: number; sizes: number[]; mine: number } | null;
  nearby: { path: string; name: string; distance: string; students: number }[];
  /** Longitude and latitude. */
  spot: [number, number];
  /** The map with this school chosen. */
  mapHref: string;
  /** Where its place comes from. Where that is only estimated, as the notes say, this is about the schools nearby (`own` is false). */
  placeSource: { own: boolean; name: string; url: string; on: string; checked: boolean };
}

const NEARBY = 5;
const { years } = HISTORY, newest = years.length - 1;
const byId = new Map(SCHOOLS.map((school) => [school.id, school]));
const closedById = new Map(HISTORY.closed.map((school) => [school.id, school]));

export const schoolSlugs = () => [...byId.keys(), ...closedById.keys()].map((id) => schoolPath(id).split("/").pop()!);

function leadOf({ students }: SchoolHistory, closedIn?: number): [string, string] {
  const first = students.findIndex((value) => value !== null), last = students.findLastIndex((value) => value !== null);
  const then = students[first] ?? 0, now = students[last] ?? 0;
  if (closedIn) return [`${closedIn}년 조사부터 폐교입니다.`, now ? `${years[last]}년에는 학생 ${formatInt(now)}명이 다녔습니다.` : `${years[last]}년에는 학생이 없었습니다.`];
  const today = now ? `학생 ${formatInt(now)}명이 다닙니다.` : `${longDate(HISTORY.referenceDates[newest])}에는 학생이 없었습니다.`;
  if (first > 0) return [today, `${years[first]}년 조사부터 있는 학교입니다.`];
  if (!now) return [today, then ? `${years[0]}년에는 ${formatInt(then)}명이었습니다.` : `${years[0]}년에도 없었습니다.`];
  return [today, changeSince(years[0], then, now)];
}

function notesOf({ formerNames = [], formerSites = [] }: SchoolHistory, small: boolean, near?: string): string[] {
  return [
    ...(small ? ["소규모학교(학생 60명 이하)"] : []),
    ...formerNames.map(({ name, until }) => `옛 이름은 ${name}입니다(${until}년까지).`),
    ...formerSites.map((site) => {
      const period = periodAt(site, years[0]);
      return `${period}${period.endsWith("까지") ? "는" : "에는"} 다른 곳${site.near ? `(${site.near})` : ""}에 있었습니다.`;
    }),
    ...(near ? [`위치는 ${near} 중심으로 어림했습니다.`] : []),
  ];
}

const per = (over: (number | null)[], under: (number | null)[]) => over.map((value, i) => (value === null || !under[i] ? null : value / under[i]));

function rowsOf(past: SchoolHistory, special: boolean): SheetRow[] {
  return [
    sheetRow("신입생", "명", past.entrants),
    sheetRow("학급", "개", past.classes),
    sheetRow("학급당 학생", "명", per(past.students, past.classes), 1),
    sheetRow("교원", "명", past.teachers),
    sheetRow("교원 1인당 학생", "명", per(past.students, past.teachers), 1),
    // Every class of a 특수학교 is one. How many children have special needs is left to totals of a 시군: in one school it can point at one child.
    ...(special ? [] : [sheetRow("특수학급", "개", past.specialClasses)]),
  ];
}

function amongOf({ id, level, regionCode, students, branch }: School): SchoolSheet["among"] {
  const special = level === "special";
  const sizes = SCHOOLS.filter((peer) => !peer.branch && peer.level === level && (special || peer.regionCode === regionCode)).flatMap((peer) => (peer.students === null ? [] : [peer.students])).sort((a, b) => a - b);
  if (branch || students === null || sizes.length < 2 || !byId.has(id)) return null;
  const middle = sizes.length / 2;
  return {
    scope: `${special ? ACTIVE_PROFILE.province.shortName : regionName(regionCode)} ${SCHOOL_LEVEL_NAMES[level]}`,
    rank: sizes.filter((size) => size > students).length + 1,
    median: (sizes[Math.floor(middle)] + sizes[Math.ceil(middle) - 1]) / 2,
    sizes,
    mine: sizes.indexOf(students),
  };
}

const radians = (degrees: number) => (degrees * Math.PI) / 180;

function metersBetween([lng, lat]: [number, number], to: [number, number]): number {
  const half = Math.sin(radians(to[1] - lat) / 2) ** 2 + Math.cos(radians(lat)) * Math.cos(radians(to[1])) * Math.sin(radians(to[0] - lng) / 2) ** 2;
  return 2 * 6371008.8 * Math.asin(Math.sqrt(half));
}

/** To the nearest ten metres, then in tenths of a kilometre: as the crow flies is no better than that. */
function distanceText(meters: number): string {
  const tens = Math.round(meters / 10) * 10;
  return tens < 1000 ? `${tens}m` : `${(meters / 1000).toFixed(1)}km`;
}

export function schoolSheet(slug: string): SchoolSheet | null {
  const id = schoolIdFrom(slug);
  const school = byId.get(id), closed = closedById.get(id);
  const place = school ?? closed, past = school ? HISTORY.schools[id] : closed;
  if (!place || !past || place.lng === null || place.lat === null || schoolPath(id) !== `/school/${slug}`) return null;
  const { name, level, regionCode } = place, spot: [number, number] = [place.lng, place.lat];
  const about = closed?.near ? "약 " : "";
  const last = past.students.findLastIndex((value) => value !== null);
  return {
    id, path: schoolPath(id), name, spot, years,
    kind: `${SCHOOL_LEVEL_NAMES[level]}${place.branch ? " 분교장" : ""}`,
    region: { code: regionCode, name: regionName(regionCode) },
    open: !!school,
    lead: leadOf(past, closed?.closedIn),
    notes: notesOf(past, !!school?.small && !school.branch, closed?.near),
    students: past.students,
    rows: rowsOf(past, level === "special"),
    among: school ? amongOf(school) : null,
    nearby: SCHOOLS.flatMap((peer) => (peer.level !== level || peer.id === id || peer.lng === null || peer.lat === null ? [] : [{ peer, meters: metersBetween(spot, [peer.lng, peer.lat]) }]))
      .sort((a, b) => a.meters - b.meters).slice(0, NEARBY)
      .map(({ peer, meters }) => ({ path: schoolPath(peer.id), name: peer.name, distance: about + distanceText(meters), students: peer.students ?? 0 })),
    placeSource: school?.locationSource
      ? { own: true, name: "학교 공식 위치 안내", url: school.locationSource.url, on: longDate(school.locationSource.verifiedAt), checked: true }
      : { own: !closed?.near, name: PLACES.name, url: PLACES.url, on: longDate(PLACES.referenceDate), checked: false },
    // A closed school is on the map of the last survey that had it.
    mapHref: `/?region=${regionCode}${school ? "" : `&year=${years[last]}`}&school=${id}`,
  };
}
