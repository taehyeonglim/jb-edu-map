/**
 * A stand-in for Claude's server, for the browser tests of 지도에게 묻기: no key,
 * no cost, and always the same answers. What it says depends only on what it is
 * sent: the question picks a script, and the turns so far say how far it is.
 *
 *   node e2e/fake-claude.mjs 3500
 */
import { createServer } from "node:http";

const search = (...searches) => ({ content: searches.map(([name, input], index) => ({ type: "tool_use", id: `toolu_${name}_${index}`, name, input })), stop_reason: "tool_use" });
const say = (text) => ({ content: [{ type: "text", text }], stop_reason: "end_turn" });
const fail = (status, type, message) => ({ status, body: { type: "error", error: { type, message } } });

const SCRIPTS = {
  "학생이 가장 많이 줄어든 시군은 어디인가요?": [
    search(["compare_regions", { indicator: "학생수", since: 2022, sort_by: "change", order: "smallest_first" }], ["show_on_map", { show: "학생수", region: "전주시" }]),
    say("2022년보다 학생이 가장 많이 줄어든 시군은 전주시입니다. 80,259명에서 70,444명으로 9,815명 줄었습니다."),
  ],
  "초1 학생은 2022년보다 얼마나 줄었나요?": [
    search(["students_by_grade", {}]),
    say("전북의 초1 학생은 2022년 14,047명에서 2026년 9,056명으로 4,991명 줄었습니다. 비율로는 35.5% 줄었습니다."),
  ],
  "임실군의 소규모학교 비율은 전북에서 몇 번째인가요?": [
    search(["compare_regions", { indicator: "소규모학교 비율" }], ["show_on_map", { show: "소규모학교 비율", region: "임실군" }]),
    say("임실군의 소규모학교 비율은 80.0%로 1위입니다. 전북은 41.3%입니다."),
  ],
  "전주초등학교의 학생 수는 어떻게 바뀌었나요?": [
    search(["find_school", { name: "전주초등학교" }], ["show_on_map", { school: "전주초등학교" }]),
    say("전주초등학교의 학생은 2022년 217명에서 2024년 270명까지 늘었다가 2026년에는 228명입니다."),
  ],
  "2030년에는 학생이 몇 명인가요?": [
    search(["compare_regions", { indicator: "학생수" }]),
    say("2030년에는 학생이 140,000명입니다."),
    say("2030년에는 학생이 139,000명으로 보입니다."),
  ],
  "이번 달 한도를 넘었나요?": [fail(400, "invalid_request_error", "You have reached your specified workspace API usage limits. You will regain access on 2027-01-01 at 00:00 UTC.")],
};
const OTHER = [say("이 지도에는 그 자료가 없습니다. 전북의 학교와 학생에 대해 물어보세요.")];

/** In milliseconds. The last words of an answer take long enough to see what is on the screen before them. */
const SEARCHES = 300, WRITES = 1500;

createServer((request, response) => {
  let sent = "";
  request.on("data", (piece) => { sent += piece; });
  request.on("end", () => {
    const reply = (status, body) => { response.writeHead(status, { "content-type": "application/json", "request-id": "req_fake" }); response.end(JSON.stringify(body)); };
    if (request.method !== "POST" || !request.url.startsWith("/v1/messages")) return reply(200, { ready: true });
    const { messages, model } = JSON.parse(sent);
    const asked = JSON.stringify(messages[0].content);
    const script = Object.entries(SCRIPTS).find(([question]) => asked.includes(`<question>\\n${question}\\n</question>`))?.[1] ?? OTHER;
    const step = Math.min(messages.filter(({ role }) => role === "assistant").length, script.length - 1);
    const { status = 200, body, ...message } = script[step];
    setTimeout(() => reply(status, body ?? {
      id: "msg_fake", type: "message", role: "assistant", model, ...message, stop_sequence: null,
      usage: { input_tokens: 100, output_tokens: 50, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 },
    }), step === script.length - 1 ? WRITES : SEARCHES);
  });
}).listen(Number(process.argv[2] ?? 3500), "127.0.0.1");
