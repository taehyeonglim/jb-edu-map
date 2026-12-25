/**
 * 이야기: six sentences about the map, each with the place on the map that
 * shows it. Every number is worked out here from the published data, so the
 * story stays true when the data is updated. Pure, no React import.
 */
import { josa } from "es-hangul";

import type { MapCommand } from "../commands/mapCommand";
import type { DataBundle } from "../data/types";
import { PROVINCE_CODE, regionName } from "../geo/regions";
import type { GradesFile, SchoolHistoryFile } from "../history/types";
import { turnover } from "../history/year";
import { ACTIVE_PROFILE } from "../profiles";
import { hasCoordinates } from "../schools/filter";
import { regionValues, trend, valueMap } from "../stats";

export interface StoryStep {
  /** Like the body, with hard spaces where a line must not end. */
  headline: string;
  /** The number in the headline that moves together with the lights. */
  count?: number;
  command: MapCommand;
  /** How long it stays before the story goes on. */
  ms: number;
}

export interface StoryScene {
  id: "all" | "city" | "years" | "small" | "grades" | "yours";
  name: string;
  /** One after the other. The last one is also what the scene shows while the story does not play. */
  steps: StoryStep[];
  body: string[];
  /** What a mark on the map stands for, where the text does not say it. */
  key?: { mark: "light" | "pillar"; label: string };
  note?: string;
  source: string;
}

const count = (value: number) => value.toLocaleString("ko-KR");
const percent = (part: number, whole: number, digits = 1) => `${((part / whole) * 100).toFixed(digits)}%`;
/** "열 명 중 네 명": tenths in words, for people rather than for places. */
const TENTHS = ["영", "한", "두", "세", "네", "다섯", "여섯", "일곱", "여덟", "아홉", "열"];
const tenths = (part: number, whole: number) => TENTHS[Math.round((part / whole) * 10)];
/** Speaking of now where `year` is the newest survey. */
const was = (year: number, latest: number) => (year === latest ? "입니다" : "이었습니다");

/** One scene for every number that `story` can have in the address. `history` and `grades` are null until they are loaded; what they tell is left out until then. `lights`: whether the map draws one light per student. */
export function storyScenes({ bundle, history, grades, lights }: {
  /** The newest survey, whatever year is on screen. */
  bundle: DataBundle;
  history: SchoolHistoryFile | null;
  grades: GradesFile | null;
  lights: boolean;
}): StoryScene[] {
  const { manifest, indicators, series, schools: { schools, source, referenceDate } } = bundle;
  const province = ACTIVE_PROFILE.province.shortName;
  const latest = manifest.latestYear;
  const at = `${referenceDate.stats} 기준`;
  const from = source.stats.name;
  const sourceLine = `${at} · ${from}`;

  /** A scene looks the same wherever it is entered from, so its command names everything. */
  const show = (command: MapCommand): MapCommand => ({ indicator: "students_total", region: null, compareRegion: null, school: null, year: null, scene: "city", unfiltered: true, ...command });

  const students = valueMap(indicators.students_total);
  const total = students.get(PROVINCE_CODE) ?? 0;
  const largest = regionValues(students).map(({ code, value }) => ({ code, value: value ?? 0 })).sort((a, b) => b.value - a.value).slice(0, 3);
  const together = largest.reduce((sum, region) => sum + region.value, 0);

  const totals = trend(series.students_total, PROVINCE_CODE).flatMap(({ year, value }) => (value === null ? [] : [{ year, value }]));
  const first = totals[0], fell = first.value - total;
  const change = history && turnover(history, "students", first.year, latest);
  const surveys = history ? totals : totals.slice(-1);

  const main = schools.filter((school) => !school.branch), small = main.filter((school) => school.small);
  const inSmall = small.reduce((sum, school) => sum + (school.students ?? 0), 0);

  const now = grades ? grades.years.indexOf(latest) : -1;
  const pupils = now < 0 ? null : grades!.regions[PROVINCE_CODE];
  const youngest = pupils?.elem.map((year) => year[0]), oldest = pupils?.high.map((year) => year[2]);
  const special = now < 0 ? 0 : grades!.specialSchools[PROVINCE_CODE]?.[now] ?? 0;

  const top = schools.filter(hasCoordinates).reduce((best, school) => ((school.students ?? 0) > (best.students ?? 0) ? school : best));

  return [
    {
      id: "all", name: `${province} 전체`, source: sourceLine,
      steps: [{ headline: `${province}의 학생은 ${count(total)}명입니다.`, count: total, command: show({}), ms: 9500 }],
      body: lights
        ? ["빛 하나가 학생 한 명이고, 빛기둥 하나가 학교\u00a0한\u00a0곳입니다.", "빛이 서 있는 자리는 집이 아니라 학교입니다."]
        : [`초등학교부터 고등학교까지, 특수학교를 더해 ${count(schools.length)}곳에 다닙니다.`],
    },
    {
      id: "city", name: regionName(largest[0].code), source: sourceLine,
      steps: [{ headline: `학생 열 명 중 ${tenths(largest[0].value, total)} 명이 ${regionName(largest[0].code)}의 학교에 다닙니다.`, command: show({ region: largest[0].code }), ms: 9000 }],
      body: [
        `${regionName(largest[0].code)} 학생은 ${count(largest[0].value)}명, ${province}의 ${percent(largest[0].value, total)}입니다.`,
        `${josa(regionName(largest[1].code), "와/과")} ${regionName(largest[2].code)}까지 세 곳을 합치면 ${percent(together, total)}입니다.`,
      ],
    },
    {
      id: "years", name: `${first.year}년부터 ${latest}년까지`,
      source: `${first.year}~${latest}년 4월 1일 기준 · ${from}`,
      steps: surveys.map(({ year, value }, index) => ({
        headline: `${year}년 학생은 ${count(value)}명${was(year, latest)}.`, count: value, command: show({ year }),
        // The first survey also waits for the camera, the last one for the reader.
        ms: index === surveys.length - 1 ? 6000 : index === 0 ? 3200 : 1900,
      })),
      body: !change ? [`${first.year}년보다 학생 ${count(fell)}명, ${percent(fell, first.value)}가 줄었습니다.`] : [
        lights
          ? `${latest - first.year}년 동안 빛 ${count(change.gone)}개가 꺼지고 ${count(change.come)}개가 켜졌습니다.`
          : `${latest - first.year}년 동안 학교마다 줄어든 수를 더하면 ${count(change.gone)}명, 늘어난 수를 더하면 ${count(change.come)}명입니다.`,
        `합치면 학생 ${count(fell)}명, ${percent(fell, first.value)}가 줄었습니다.`,
      ],
    },
    {
      id: "small", name: "소규모학교", source: sourceLine,
      steps: [{ headline: `학교 열 곳 중 ${tenths(small.length, main.length)} 곳은 학생이 60명 이하입니다.`, command: show({ indicator: "small_schools" }), ms: 9500 }],
      body: [
        `이런 소규모학교가 본교 ${count(main.length)}곳 중 ${count(small.length)}곳입니다.`,
        `다니는 학생을 모두 더하면 ${count(inSmall)}명, ${province} 학생의 ${percent(inSmall, total)}입니다.`,
      ],
      ...(lights ? { key: { mark: "pillar", label: "기둥 하나가 소규모학교 1곳" } as const } : {}),
    },
    {
      id: "grades", name: "초1과 고3", source: sourceLine,
      steps: [{
        headline: youngest && oldest ? `초등학교\u00a01학년은 고등학교\u00a03학년의 ${percent(youngest[now], oldest[now], 0)}입니다.` : "학년마다 학생 수가 다릅니다.",
        command: show({}), ms: 11000,
      }],
      body: youngest && oldest ? [
        `${latest}년 초1은 ${count(youngest[now])}명, 고3은 ${count(oldest[now])}명입니다.`,
        `${grades!.years[0]}년에는 초1이 ${count(youngest[0])}명으로 고3의 ${percent(youngest[0], oldest[0], 0)}였습니다.`,
      ] : [],
      ...(special ? { note: `특수학교 ${count(special)}명은 학년 자료가 없어 빠졌습니다.` } : {}),
    },
    {
      id: "yours", name: "우리 학교", source: sourceLine,
      steps: [{ headline: lights ? "우리 학교의 빛은 어디에 있을까요?" : "우리 학교에는 몇 명이 다닐까요?", command: show({ school: top.id }), ms: 10000 }],
      body: [
        `지금 보이는 학교는 학생이 가장 많은 ${top.name}, ${count(top.students ?? 0)}명입니다.`,
        `${count(schools.length)}곳 모두 이름으로 찾아 ${first.year}년부터 ${latest}년까지의 변화를 볼\u00a0수\u00a0있습니다.`,
      ],
    },
  ];
}
