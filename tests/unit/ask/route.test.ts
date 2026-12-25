import { existsSync, readFileSync } from "node:fs";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { POST } from "@/app/api/ask/route";
import type { AskEvent } from "@/lib/ask/types";
import { claude, fails, says, uses } from "./claude";

const QUESTION = { question: "학생이 가장 많은 시군은?", earlier: [], map: { showing: "학생 분포", region: null, school: null, year: 2026 } };
let visitors = 0;
const post = (body: unknown, headers: Record<string, string> = {}) => POST(new Request("https://map.example/api/ask", {
  method: "POST", body: typeof body === "string" ? body : JSON.stringify(body),
  headers: { origin: "https://map.example", "x-forwarded-host": "map.example", "x-real-ip": `10.0.0.${(visitors += 1)}`, ...headers },
}));
const eventsOf = async (response: Response): Promise<AskEvent[]> => (await response.text()).trimEnd().split("\n").map((line) => JSON.parse(line));
const answering = (...turns: Parameters<typeof claude>) => { const one = claude(...turns); vi.stubGlobal("fetch", one.fetch); return one; };

beforeEach(() => { vi.stubEnv("ANTHROPIC_API_KEY", "test"); vi.spyOn(console, "info").mockImplementation(() => {}); });
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe("POST /api/ask", () => {
  it("does not exist without a key", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    const { asked } = answering(says("70,444명"));
    expect([(await post(QUESTION)).status, asked.length]).toEqual([404, 0]);
  });

  it("answers its own page only", async () => {
    const { asked } = answering(says("70,444명"));
    expect((await post(QUESTION, { origin: "https://other.example" })).status).toBe(403);
    expect((await post(QUESTION, { origin: "null" })).status).toBe(403);
    expect(asked).toHaveLength(0);
  });

  it.each([
    ["not JSON", "학생이 몇 명이야?"],
    ["no question", { ...QUESTION, question: "  " }],
    ["a question that is too long", { ...QUESTION, question: "가".repeat(301) }],
    ["too much of what was asked before", { ...QUESTION, earlier: Array(4).fill({ question: "가", answer: "나" }) }],
    ["no map", { question: "가", earlier: [] }],
  ])("turns away %s", async (_, body) => {
    const { asked } = answering(says("70,444명"));
    expect([(await post(body)).status, asked.length]).toEqual([400, 0]);
  });

  it("sends each step when it happens", async () => {
    let speak = () => {};
    const quiet = new Promise<void>((resolve) => { speak = resolve; });
    const later = says("전주시 학생은 70,444명입니다."), second = claude(later);
    answering(uses(["compare_regions", { indicator: "학생수" }]), async () => { await quiet; return second.fetch(null, { body: "{}" }); });
    const response = await post(QUESTION), reader = response.body!.pipeThrough(new TextDecoderStream()).getReader();
    expect([response.status, response.headers.get("content-type"), response.headers.get("cache-control")]).toEqual([200, "application/x-ndjson; charset=utf-8", "no-store"]);
    let seen = "";
    while (!seen.includes('"writing"')) seen += (await reader.read()).value;
    // The table is there before Claude has written a word.
    expect(seen.trimEnd().split("\n").map((line) => JSON.parse(line).type)).toEqual(["stage", "table", "stage"]);
    speak();
    expect(JSON.parse((await reader.read()).value!)).toMatchObject({ type: "answer" });
    expect((await reader.read()).done).toBe(true);
  });

  it("stops asking Claude when the visitor leaves", async () => {
    const stopped = vi.fn(), { asked } = answering((signal) => new Promise((_, reject) => signal!.addEventListener("abort", () => { stopped(); reject(signal!.reason); })));
    const reader = (await post(QUESTION)).body!.getReader();
    await vi.waitFor(() => expect(asked).toHaveLength(1));
    await reader.cancel();
    await vi.waitFor(() => expect(stopped).toHaveBeenCalledOnce());
  });

  it("slows down who asks too often, and nobody else", async () => {
    answering(...Array(21).fill(says("이 지도에는 성적 자료가 없습니다.")));
    const same = { "x-real-ip": "10.1.1.1" };
    for (let count = 0; count < 20; count += 1) expect((await eventsOf(await post(QUESTION, same))).at(-1)!.type).toBe("answer");
    const response = await post(QUESTION, same);
    expect([response.status, await eventsOf(response)]).toEqual([429, [{ type: "failed", why: "limit" }]]);
    expect((await eventsOf(await post(QUESTION))).at(-1)!.type).toBe("answer");
  });

  it("uses the model and the effort that the owner chose", async () => {
    vi.stubEnv("ASK_MODEL", "claude-haiku-5-5");
    vi.stubEnv("ASK_EFFORT", "low");
    const { asked } = answering(says("이 지도에는 성적 자료가 없습니다."));
    await eventsOf(await post(QUESTION));
    expect([asked[0].body.model, asked[0].body.output_config, asked[0].key]).toEqual(["claude-haiku-5-5", { effort: "low" }, "Bearer test"]);
  });

  it.each([
    ["busy", "a while", fails(429, "rate_limit_error", "This request would exceed your rate limit.", undefined, { "retry-after": "30" })],
    ["spent", "until next month", fails(429, "rate_limit_error", "You have reached your API usage limits.", "enforced_spend_limit_reached", { "retry-after": "600000" })],
  ])("says at once that it is %s when Claude's server wants us to wait %s", async (why, _, turn) => {
    const { asked } = answering(turn, turn);
    expect([(await eventsOf(await post(QUESTION))).at(-1), asked.length]).toEqual([{ type: "failed", why }, 1]);
  });

  it("tries once more when that can help", async () => {
    const { asked } = answering(fails(529, "overloaded_error", "Overloaded"), says("이 지도에는 성적 자료가 없습니다."));
    expect([(await eventsOf(await post(QUESTION))).at(-1)!.type, asked.length]).toEqual(["answer", 2]);
  });

  it("logs how it went, and never what was asked", async () => {
    answering(fails(401, "authentication_error", "invalid x-api-key"));
    await eventsOf(await post(QUESTION));
    const [[, line]] = vi.mocked(console.info).mock.calls;
    expect(JSON.parse(line)).toEqual({ ended: "broken", turns: 0, input: 0, cached: 0, output: 0, error: "401 authentication_error req_1", ms: expect.any(Number) });
  });
});

describe("on Vercel", () => {
  // Without this a function there runs on when the visitor has left, and so does the bill.
  it("is a route that may be stopped", () => {
    const { functions } = JSON.parse(readFileSync("vercel.json", "utf8")) as { functions?: Record<string, unknown> };
    expect(functions).toEqual({ "src/app/api/ask/route.ts": { supportsCancellation: true } });
    expect(Object.keys(functions!).filter((route) => !existsSync(route))).toEqual([]);
  });
});
