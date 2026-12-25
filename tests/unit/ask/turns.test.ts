import { expect, it } from "vitest";

import { afterEvent, examples, newTurn, quotedIn, remembered, stopped, waits, type Turn } from "@/lib/ask/turns";
import { LONGEST_QUESTION, type AskEvent, type AskTable } from "@/lib/ask/types";

const table = (id: string): AskTable => ({ id, title: `표 ${id}`, rowTitle: "시군", columns: ["학생수"], rows: [], notes: [], source: { name: "출처", url: "https://example.com", date: "2026년" } });
const after = (turn: Turn, ...events: AskEvent[]) => events.reduce(afterEvent, turn);
const answered = (id: number, question: string, answer: string) => after(newTurn(id, question), { type: "answer", parts: [{ text: answer }] });

it("collects what is found until the answer is there", () => {
  const asked = newTurn(1, "어디인가요?");
  expect(waits(asked)).toBe(true);
  expect(asked.stage).toBe("choosing");
  const found = after(asked, { type: "table", table: table("t1") }, { type: "stage", stage: "writing" }, { type: "table", table: table("t2") });
  expect([found.stage, found.tables.map(({ id }) => id), waits(found)]).toEqual(["writing", ["t1", "t2"], true]);
  const done = after(found, { type: "answer", parts: [{ text: "전주시입니다." }] });
  expect([done.answer, waits(done)]).toEqual([[{ text: "전주시입니다." }], false]);
  expect(asked.tables).toEqual([]);
});

it("keeps the last place the map went to", () => {
  const turn = after(newTurn(1, "?"), { type: "map", command: { region: "52110" }, says: "전주시" }, { type: "map", command: { region: "52130" }, says: "군산시" });
  expect(turn.place).toEqual({ command: { region: "52130" }, says: "군산시" });
});

it("ends without an answer, and keeps what was found", () => {
  const turn = after(newTurn(1, "?"), { type: "table", table: table("t1") }, { type: "failed", why: "unproven" });
  expect([turn.failed, turn.tables.length, waits(turn)]).toEqual(["unproven", 1, false]);
  expect(stopped(newTurn(2, "?")).failed).toBe("stopped");
  expect(stopped(turn).failed).toBe("unproven");
});

it("remembers the last three answers, oldest first", () => {
  const turns = [newTurn(6, "지금"), answered(5, "다섯", "5"), after(newTurn(4, "넷"), { type: "failed", why: "late" }), answered(3, "셋", "3"), answered(2, "둘", "2"), answered(1, "하나", "1")];
  expect(remembered(turns)).toEqual([{ question: "둘", answer: "2" }, { question: "셋", answer: "3" }, { question: "다섯", answer: "5" }]);
});

it("knows the cells and the notes that the answer quotes", () => {
  const turn = after(newTurn(1, "?"), { type: "answer", parts: [
    { text: "전주시", spot: undefined }, { text: "70,444명", spot: { table: "t1", row: 1, column: 0 } }, { text: "9,815명", spot: { table: "t1", row: 1, column: 2 } },
    { text: "14곳", spot: { table: "t1", note: 0 } }, { text: "3곳", spot: { table: "t2", row: 4, column: 0 } }, { text: "70,444명", spot: { table: "t1", row: 1, column: 0 } },
  ] });
  expect(quotedIn(turn)).toEqual(new Map([["t1", [{ table: "t1", row: 1, column: 0 }, { table: "t1", row: 1, column: 2 }, { table: "t1", note: 0 }]], ["t2", [{ table: "t2", row: 4, column: 0 }]]]));
  expect(quotedIn(newTurn(2, "?")).size).toBe(0);
});

it("suggests questions about what is chosen on the map", () => {
  const all = [examples({ region: null, school: null }), examples({ region: "임실군", school: null }), examples({ region: null, school: { name: "전주초등학교", region: "전주시" } }), examples({ region: null, school: { name: "가력도초등학교 분교장", region: "부안군" } })];
  for (const questions of all) {
    expect(new Set(questions).size).toBe(4);
    for (const question of questions) expect(question.length).toBeLessThanOrEqual(LONGEST_QUESTION);
  }
  const [, region, school, branch] = all;
  expect(region.every((question) => question.startsWith("임실군"))).toBe(true);
  expect(school[0]).toBe("전주초등학교의 학생 수는 어떻게 바뀌었나요?");
  expect(school[1]).toBe("전주초등학교는 전주시에서 몇 번째로 큰 학교인가요?");
  expect(branch[1]).toBe("가력도초등학교 분교장은 부안군에서 몇 번째로 큰 학교인가요?");
});
