import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import "@/components/ask/AskPanel";
import "@/components/find/FinderList";
import { ground } from "@/lib/ask/grounding";
import { carryOut, type Desk } from "@/lib/ask/tools";
import type { AskEvent, AskFailure, AskRequest } from "@/lib/ask/types";
import { openDashboard, stubBrowser } from "./openDashboard";
import { serveData } from "./serveData";

beforeEach(() => stubBrowser());
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

/** The server of the app, which says what the test wants it to say, when it wants it. */
function server() {
  const asked: AskRequest[] = [], signals: AbortSignal[] = [], letters = new TextEncoder();
  let line: ReadableStreamDefaultController<Uint8Array>;
  serveData({
    "/api/ask": async (init) => {
      asked.push(JSON.parse(String(init!.body)));
      signals.push(init!.signal!);
      return new Response(new ReadableStream<Uint8Array>({ start: (controller) => { line = controller; } }));
    },
  });
  const say = (...events: AskEvent[]) => act(async () => {
    for (const event of events) line.enqueue(letters.encode(`${JSON.stringify(event)}\n`));
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  return { asked, signals, say };
}

/** What the server's own code finds with these searches, and makes of this answer. */
function found(searches: [string, unknown][], answer: string, question = "") {
  const events: AskEvent[] = [], desk: Desk = { tables: new Map(), emit: (event) => events.push(event) };
  for (const [name, input] of searches) carryOut(desk, name, input);
  const checked = ground(answer, desk.tables, question);
  if (!("parts" in checked)) throw new Error(checked.problems.join("\n"));
  return { events, answer: { type: "answer", parts: checked.parts } satisfies AskEvent };
}
const FALL: [string, unknown] = ["compare_regions", { indicator: "학생수", since: 2022, sort_by: "change", order: "smallest_first" }];
const JEONJU = "2022년보다 학생이 가장 많이 줄어든 시군은 전주시입니다. 80,259명에서 70,444명으로 9,815명 줄었습니다.";

const opener = () => screen.getByRole("button", { name: "지도에게 묻기" });
const panel = () => screen.getByRole("complementary", { name: "지도에게 묻기" });
const box = () => within(panel()).getByRole("textbox", { name: "질문" });
async function open(searchParams = "") {
  const app = await openDashboard(searchParams, { canAsk: true });
  await userEvent.click(opener());
  await waitFor(() => expect(box()).toHaveFocus());
  return app;
}
const ask = (question: string) => userEvent.type(box(), `${question}{Enter}`);

it("is not there without a key", async () => {
  await openDashboard("");
  expect(screen.queryByRole("button", { name: "지도에게 묻기" })).toBeNull();
  await userEvent.keyboard("{Meta>}k{/Meta}");
  await userEvent.type(await screen.findByRole("combobox", { name: "찾기" }), "묻기");
  expect(within(screen.getByRole("dialog", { name: "찾기" })).queryAllByRole("option")).toEqual([]);
});

it("sends the question with what the map shows, and shows what is found before the answer", async () => {
  const { asked, say } = server();
  await open("?region=52130&year=2024&indicator=small_school_share");
  await ask("학생이 가장 많이 줄어든 시군은 어디인가요?");
  expect(asked).toEqual([{
    question: "학생이 가장 많이 줄어든 시군은 어디인가요?", earlier: [],
    map: { showing: "소규모학교 비율", region: "군산시", school: null, year: 2024 },
  }]);
  expect(box()).toHaveValue("");
  await say({ type: "stage", stage: "choosing" });
  expect(panel()).toHaveTextContent("어떤 자료를 볼지 고르는 중");

  const { events, answer } = found([FALL], JEONJU);
  await say(...events, { type: "stage", stage: "writing" });
  expect(panel()).toHaveTextContent("찾은 자료로 답을 쓰는 중");
  const table = within(panel()).getByRole("table", { name: "시군별 학생수, 2022년과 2026년" });
  expect(within(table).getByRole("row", { name: /^전주시/ })).toHaveTextContent("−9,815명");

  await say(answer);
  expect(panel()).toHaveTextContent(JEONJU);
  expect(panel()).not.toHaveTextContent("쓰는 중");
  expect(within(panel()).getByRole("link", { name: /KESS/ })).toHaveAttribute("href", "https://kess.kedi.re.kr/contents/dataset");
  expect(panel()).toHaveTextContent("2022년과 2026년 4월 1일 기준");
});

it("leads from every number of the answer to its cell", async () => {
  const { say } = server();
  await open();
  await ask("어디인가요?");
  const { events, answer } = found([FALL], JEONJU);
  await say(...events, answer);
  await userEvent.click(within(panel()).getByRole("button", { name: "9,815명" }));
  expect(document.activeElement).toHaveTextContent("−9,815명");
  expect(document.activeElement!.closest("tr")).toHaveTextContent("전주시");
  await userEvent.click(within(panel()).getByRole("button", { name: "80,259명" }));
  expect(document.activeElement!.tagName).toBe("TD");
  expect(document.activeElement).toHaveTextContent(/^80,259명$/);
});

it("folds a long table, but never a row that the answer quotes", async () => {
  const { say } = server();
  await open();
  await ask("고3은 몇 명인가요?");
  const { events, answer } = found([["students_by_grade", {}]], "고3 학생은 15,616명입니다.");
  await say(...events);
  const rows = () => within(within(panel()).getByRole("table")).getAllByRole("rowheader").map((cell) => cell.textContent);
  expect(rows()).toEqual(["초1", "초2", "초3", "초4", "초5"]);
  await say(answer);
  expect(rows()).toEqual(["초1", "초2", "초3", "초4", "초5", "고3"]);
  await userEvent.click(within(panel()).getAllByRole("button", { name: /줄 더 보기/ })[0]);
  expect(rows()).toHaveLength(17);
  expect(within(panel()).queryByRole("button", { name: /줄 더 보기/ })).toBeNull();
});

it("shows the tables that the answer does not use folded away", async () => {
  const { say } = server();
  await open();
  await ask("어디인가요?");
  const { events, answer } = found([["compare_regions", { indicator: "학교수" }], FALL], JEONJU);
  await say(...events);
  const tables = () => within(panel()).getAllByRole("group", { name: /^시군별/ }).map((group) => [group.closest("details")!.open, group.getAttribute("aria-label")]);
  expect(tables()).toEqual([[true, "시군별 학교수, 2026년"], [true, "시군별 학생수, 2022년과 2026년"]]);
  await say(answer);
  expect(tables()).toEqual([[true, "시군별 학생수, 2022년과 2026년"], [false, "시군별 학교수, 2026년"]]);
});

it("moves the map as one step of the history, and leaves the hands on the keyboard", async () => {
  const { say } = server();
  const { address, updates } = await open();
  await ask("어디인가요?");
  await say({ type: "map", command: { region: "52110" }, says: "전주시" });
  await waitFor(() => expect(address().get("region")).toBe("52110"));
  await say({ type: "map", command: { school: "B000005959" }, says: "전주초등학교" });
  await waitFor(() => expect(address().get("school")).toBe("B000005959"));
  expect(updates.map(({ options }) => options.history)).toEqual(["push", "replace"]);
  expect(box()).toHaveFocus();
  expect(panel()).toHaveTextContent("전주초등학교");
});

it("goes back to where the answer has put the map", async () => {
  const { say } = server();
  const { address } = await open();
  await ask("어디인가요?");
  const { events, answer } = found([FALL], JEONJU);
  await say(...events, { type: "map", command: { region: "52110", indicator: "teachers_total" }, says: "전주시, 교원수" }, answer);
  await waitFor(() => expect(address().get("region")).toBe("52110"));
  await userEvent.click(within(panel()).getByRole("button", { name: "익산시" }));
  await waitFor(() => expect(address().get("region")).toBe("52140"));
  await userEvent.click(within(panel()).getByRole("button", { name: "지도에서 보기: 전주시, 교원수" }));
  await waitFor(() => expect(Object.fromEntries(address())).toMatchObject({ region: "52110", indicator: "teachers_total" }));
});

it("goes from a row to its place on the map", async () => {
  const { say } = server();
  const { address } = await open();
  await ask("어디인가요?");
  const { events, answer } = found([FALL, ["list_schools", { metric: "학생", order: "largest_first", limit: 3 }]], JEONJU);
  await say(...events, answer);
  await userEvent.click(within(panel()).getByRole("button", { name: "익산시" }));
  await waitFor(() => expect(address().get("region")).toBe("52140"));
  expect(within(panel()).getByRole("button", { name: "익산시" })).toHaveFocus();
});

it("tells why there is no answer, and keeps what it has found", async () => {
  const { say, asked } = server();
  await open();
  await ask("어디인가요?");
  await say(...found([FALL], JEONJU).events, { type: "failed", why: "unproven" });
  expect(panel()).toHaveTextContent("숫자를 자료에서 모두 확인하지 못해");
  expect(within(panel()).getByRole("table")).toBeInTheDocument();
  await userEvent.click(within(panel()).getByRole("button", { name: "다시 묻기" }));
  expect(asked.map(({ question }) => question)).toEqual(["어디인가요?", "어디인가요?"]);
  expect(within(panel()).queryByRole("table")).toBeNull();
  expect(within(panel()).getAllByText("어디인가요?")).toHaveLength(1);
});

it.each<[AskFailure, RegExp, boolean]>([
  ["refused", /답하지 않습니다/, false],
  ["busy", /잠시 뒤에 다시/, true],
  ["limit", /10분 뒤에 다시/, true],
  ["spent", /이번 달.*찾기는 그대로/, false],
  ["late", /오래 걸려/, true],
  ["broken", /지금은 답할 수 없습니다.*찾기는 그대로/, true],
  ["cut", /연결이 끊겼습니다.*인터넷 연결을 확인/, true],
])("has words of its own for %s", async (why, words, again) => {
  const { say } = server();
  await open();
  await ask("어디인가요?");
  await say({ type: "failed", why });
  expect(panel()).toHaveTextContent(words);
  expect(!!within(panel()).queryByRole("button", { name: "다시 묻기" })).toBe(again);
});

it("can be stopped, and stops when it is closed", async () => {
  const { signals } = server();
  await open();
  await ask("하나?");
  await userEvent.click(within(panel()).getByRole("button", { name: "멈추기" }));
  expect(signals[0].aborted).toBe(true);
  expect(panel()).toHaveTextContent("멈췄습니다");
  await ask("둘?");
  await userEvent.click(within(panel()).getByRole("button", { name: "지도에게 묻기 닫기" }));
  expect(signals[1].aborted).toBe(true);
  expect(screen.queryByRole("complementary", { name: "지도에게 묻기" })).toBeNull();
});

it("sends the earlier answers along, and keeps them within reach", async () => {
  const { say, asked } = server();
  await open();
  await ask("하나?");
  await say(found([FALL], JEONJU).answer);
  await ask("그럼 군산은?");
  expect(asked[1].earlier).toEqual([{ question: "하나?", answer: JEONJU }]);
  const past = within(panel()).getByText("하나?").closest("details")!;
  expect(past.open).toBe(false);
  await userEvent.click(within(panel()).getByRole("button", { name: "모두 지우기" }));
  expect(within(panel()).queryByText("하나?")).toBeNull();
  await ask("셋?");
  expect(asked[2].earlier).toEqual([]);
});

it("takes the place of the panel with the schools, and gives it back", async () => {
  await open();
  const schools = () => screen.getByRole("complementary", { name: "학교 탐색 및 시군 통계", hidden: true });
  await userEvent.click(screen.getByRole("button", { name: "학교·통계" }));
  expect(schools()).toHaveAttribute("data-open", "true");
  expect(screen.queryByRole("complementary", { name: "지도에게 묻기" })).toBeNull();
  await userEvent.click(opener());
  expect(schools()).toHaveAttribute("data-open", "false");
  expect(panel()).toBeInTheDocument();
});

it("suggests questions about what is chosen, and asks them with one press", async () => {
  const { asked } = server();
  await open("?region=52750");
  await userEvent.click(within(panel()).getByRole("button", { name: "임실군의 소규모학교 비율은 전북에서 몇 번째인가요?" }));
  expect(asked[0]).toMatchObject({ question: "임실군의 소규모학교 비율은 전북에서 몇 번째인가요?", map: { region: "임실군" } });
  expect(within(panel()).queryByRole("button", { name: /몇 번째인가요/ })).toBeNull();
});

it("says what is sent, and asks the visitor to leave personal details out", async () => {
  await open();
  expect(box()).toHaveAccessibleDescription(/질문은 앞의 문답 3개, 지도에서 고른 지표·시군·학교와 함께 Anthropic에 전송되고 30일 동안 보관되니 개인정보를 쓰지 마세요/);
  expect(box()).toHaveAttribute("maxlength", "300");
});

it("waits for the end of a syllable, and for more than spaces", async () => {
  const { asked } = server();
  await open();
  await userEvent.type(box(), "어디");
  fireEvent.keyDown(box(), { key: "Enter", isComposing: true });
  await userEvent.keyboard("{Shift>}{Enter}{/Shift}");
  expect(box()).toHaveValue("어디\n");
  expect(asked).toEqual([]);
  await userEvent.clear(box());
  await ask("   ");
  expect(asked).toEqual([]);
});

it("takes a question over from the finder, without sending it yet", async () => {
  const { asked } = server();
  await openDashboard("", { canAsk: true });
  await userEvent.keyboard("{Meta>}k{/Meta}");
  await userEvent.type(await screen.findByRole("combobox", { name: "찾기" }), "전주에서 가장 큰 학교는?");
  const line = await screen.findByRole("option", { name: /전주에서 가장 큰 학교는\?/ });
  expect(line).toHaveAttribute("aria-selected", "true");
  await userEvent.keyboard("{Enter}");
  await waitFor(() => expect(box()).toHaveFocus());
  expect(box()).toHaveValue("전주에서 가장 큰 학교는?");
  expect(asked).toEqual([]);
  await userEvent.keyboard("{Enter}");
  expect(asked.map(({ question }) => question)).toEqual(["전주에서 가장 큰 학교는?"]);
});

it("closes with Escape, which leaves the choice on the map alone", async () => {
  const { address } = await open("?region=52110");
  await userEvent.keyboard("{Escape}");
  expect(screen.queryByRole("complementary", { name: "지도에게 묻기" })).toBeNull();
  await waitFor(() => expect(opener()).toHaveFocus());
  expect(address().get("region")).toBe("52110");
});

it("does not bring up the keyboard of a phone by itself", async () => {
  vi.unstubAllGlobals();
  stubBrowser({ phone: true });
  await openDashboard("", { canAsk: true });
  await userEvent.click(opener());
  await waitFor(() => expect(within(panel()).getByRole("heading", { name: "지도에게 묻기" })).toHaveFocus());
  expect(box()).not.toHaveFocus();
});

it("leaves a visitor who is quicker than the panel in the box", async () => {
  vi.unstubAllGlobals();
  stubBrowser({ phone: true });
  await openDashboard("", { canAsk: true });
  // On a slow phone the next frame is a while away.
  const frames: FrameRequestCallback[] = [];
  const later = vi.spyOn(window, "requestAnimationFrame").mockImplementation((frame) => frames.push(frame));
  fireEvent.click(opener());
  await waitFor(() => expect(box()).toBeInTheDocument());
  box().focus();
  later.mockRestore();
  act(() => frames.forEach((frame) => frame(performance.now())));
  expect(box()).toHaveFocus();
});
