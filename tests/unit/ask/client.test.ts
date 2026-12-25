import { afterEach, expect, it, vi } from "vitest";

import { askMap } from "@/lib/ask/client";
import type { AskEvent, AskRequest } from "@/lib/ask/types";

afterEach(() => vi.unstubAllGlobals());

const REQUEST: AskRequest = { question: "학생이 가장 많은 시군은?", earlier: [], map: { showing: "학생수", region: null, school: null, year: 2026 } };
const ANSWER: AskEvent = { type: "answer", parts: [{ text: "전주시입니다." }] };
const line = (event: AskEvent) => `${JSON.stringify(event)}\n`;

/** A server that sends these pieces, and then ends or breaks off. */
function server(pieces: (string | Uint8Array)[], { status = 200, breaks = false } = {}) {
  const fetch = vi.fn(async (...given: [string, RequestInit]) => {
    void given;
    const letters = new TextEncoder();
    return new Response(new ReadableStream<Uint8Array>({
      start(body) {
        for (const piece of pieces) body.enqueue(typeof piece === "string" ? letters.encode(piece) : piece);
        if (breaks) body.error(new Error("connection lost"));
        else body.close();
      },
    }), { status });
  });
  vi.stubGlobal("fetch", fetch);
  return fetch;
}
async function heard(signal = new AbortController().signal) {
  const events: AskEvent[] = [];
  await askMap(REQUEST, { signal, onEvent: (event) => events.push(event) });
  return events;
}

it("sends the question and passes on what comes back", async () => {
  const fetch = server([line({ type: "stage", stage: "choosing" }), line(ANSWER)]);
  expect(await heard()).toEqual([{ type: "stage", stage: "choosing" }, ANSWER]);
  const [url, { method, body }] = fetch.mock.calls[0];
  expect([url, method, JSON.parse(String(body))]).toEqual(["/api/ask", "POST", REQUEST]);
});

it("puts together what the network has cut, also in the middle of a letter", async () => {
  const bytes = new TextEncoder().encode(line({ type: "stage", stage: "writing" }) + line(ANSWER));
  server(Array.from(bytes, (_, index) => bytes.slice(index, index + 1)));
  expect(await heard()).toEqual([{ type: "stage", stage: "writing" }, ANSWER]);
});

it("reads why a question is turned down", async () => {
  server([line({ type: "failed", why: "limit" })], { status: 429 });
  expect(await heard()).toEqual([{ type: "failed", why: "limit" }]);
});

const failed = (why: string) => ({ type: "failed", why }), WRITING: AskEvent = { type: "stage", stage: "writing" };

it.each([400, 403, 404, 500, 504])("does not blame the visitor's connection when the server turns the question away: %i", async (status) => {
  server(["<!DOCTYPE html>\n<title>404</title>\n"], { status });
  expect(await heard()).toEqual([failed("broken")]);
  server([], { status });
  expect(await heard()).toEqual([failed("broken")]);
});

it("says that the connection is gone when it is", async () => {
  vi.stubGlobal("fetch", async () => { throw new TypeError("Failed to fetch"); });
  expect(await heard()).toEqual([failed("cut")]);
  server([line(WRITING)], { breaks: true });
  expect((await heard()).at(-1)).toEqual(failed("cut"));
  server([line(WRITING)]);
  expect(await heard()).toEqual([WRITING, failed("cut")]);
  // A network that wants a visitor to sign in first answers everything with its own page.
  server(["<!DOCTYPE html>\n<title>Wi-Fi</title>\n"]);
  expect(await heard()).toEqual([failed("cut")]);
});

it("is silent once the visitor has stopped it", async () => {
  const stopped = new AbortController();
  vi.stubGlobal("fetch", async () => { stopped.abort(); throw stopped.signal.reason; });
  expect(await heard(stopped.signal)).toEqual([]);
});
