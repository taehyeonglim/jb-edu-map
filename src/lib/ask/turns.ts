/** The conversation of 지도에게 묻기, as the panel shows it. Pure, no React import. */
import { josa } from "es-hangul";

import type { MapCommand } from "../commands/mapCommand";
import { REMEMBERED, type AnswerPart, type AskEvent, type AskFailure, type AskRequest, type AskTable, type Spot } from "./types";

/** One question, with everything that has come back for it. */
export interface Turn {
  id: number;
  question: string;
  stage: Extract<AskEvent, { type: "stage" }>["stage"];
  tables: AskTable[];
  /** Where the map went last. */
  place: { command: MapCommand; says: string } | null;
  answer: AnswerPart[] | null;
  failed: AskFailure | "stopped" | null;
}

export const newTurn = (id: number, question: string): Turn => ({ id, question, stage: "choosing", tables: [], place: null, answer: null, failed: null });
export const waits = ({ answer, failed }: Turn) => !answer && !failed;
export const stopped = (turn: Turn): Turn => (waits(turn) ? { ...turn, failed: "stopped" } : turn);

export function afterEvent(turn: Turn, event: AskEvent): Turn {
  switch (event.type) {
    case "stage": return { ...turn, stage: event.stage };
    case "table": return { ...turn, tables: [...turn.tables, event.table] };
    case "map": return { ...turn, place: { command: event.command, says: event.says } };
    case "answer": return { ...turn, answer: event.parts };
    case "failed": return { ...turn, failed: event.why };
  }
}

/** What goes along with the next question. `turns` has the newest first. */
export const remembered = (turns: readonly Turn[]): AskRequest["earlier"] => turns
  .flatMap(({ question, answer }) => (answer ? [{ question, answer: answer.map(({ text }) => text).join("") }] : []))
  .slice(0, REMEMBERED)
  .reverse();

/** The cells and notes that the answer quotes, for every table that has any. */
export function quotedIn({ answer }: Turn): Map<string, Spot[]> {
  const quoted = new Map<string, Spot[]>();
  for (const { spot } of answer ?? []) {
    if (!spot) continue;
    const spots = quoted.get(spot.table) ?? [];
    if (!spots.some((one) => JSON.stringify(one) === JSON.stringify(spot))) spots.push(spot);
    quoted.set(spot.table, spots);
  }
  return quoted;
}

/** Four questions to start with, about what is chosen on the map. Names as they are shown. */
export function examples({ region, school }: { region: string | null; school: { name: string; region: string } | null }): string[] {
  if (school) return [
    `${school.name}의 학생 수는 어떻게 바뀌었나요?`,
    `${josa(school.name, "은/는")} ${school.region}에서 몇 번째로 큰 학교인가요?`,
    `${school.name}의 학급당 학생 수는 몇 명인가요?`,
    `${school.region}에서 학생이 가장 많이 늘어난 학교는 어디인가요?`,
  ];
  if (region) return [
    `${region}의 학생 수는 어떻게 바뀌었나요?`,
    `${region}에서 학생이 가장 많은 학교는 어디인가요?`,
    `${region}의 소규모학교 비율은 전북에서 몇 번째인가요?`,
    `${region}에서 2022년 이후 문을 닫은 학교가 있나요?`,
  ];
  return [
    "학생이 가장 많이 줄어든 시군은 어디인가요?",
    "초1 학생은 2022년보다 얼마나 줄었나요?",
    "신입생이 없는 학교는 몇 곳인가요?",
    "전주시와 군산시의 학급당 학생 수를 비교해 주세요.",
  ];
}
