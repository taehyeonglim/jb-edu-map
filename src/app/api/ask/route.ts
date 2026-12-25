/**
 * 지도에게 묻기: takes a question about the map and sends back, line by line, what
 * is looked up for it and in the end the answer. Without a key it does not exist.
 */
import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";

import { answer, type Outcome, type Setup } from "@/lib/ask/answer";
import { createLimit } from "@/lib/ask/limit";
import { LONGEST_ANSWER, LONGEST_QUESTION, REMEMBERED, type AskEvent, type AskRequest } from "@/lib/ask/types";

export const runtime = "nodejs";
export const maxDuration = 60;
/** Leaves time to say that it took too long. */
const PATIENCE = 55_000;

// A class that asks from one school has one address.
const limit = createLimit({ perVisitor: 20, altogether: 60, period: 10 * 60_000 });
const HEADERS = { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" };
const line = (event: AskEvent) => `${JSON.stringify(event)}\n`;

const REQUEST: z.ZodType<AskRequest> = z.object({
  question: z.string().trim().min(1).max(LONGEST_QUESTION),
  earlier: z.array(z.object({ question: z.string().max(LONGEST_QUESTION), answer: z.string().max(LONGEST_ANSWER) })).max(REMEMBERED),
  map: z.object({ showing: z.string().max(80), region: z.string().max(20).nullable(), school: z.string().max(60).nullable(), year: z.int() }),
});
const EFFORT = z.enum(["low", "medium", "high", "xhigh", "max"]).catch("medium") satisfies z.ZodType<Setup["effort"]>;

function fromThisSite({ headers }: Request): boolean {
  const origin = headers.get("origin") ?? "";
  return URL.canParse(origin) && new URL(origin).host === (headers.get("x-forwarded-host") ?? headers.get("host"));
}
const visitor = ({ headers }: Request) => headers.get("x-real-ip") ?? headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "";

/** Claude's server may ask for more patience than a visitor has. The SDK would wait that long before it tries again, so it is told not to. */
const impatient: typeof fetch = async (...asked) => {
  const response = await fetch(...asked);
  if (!(Number(response.headers.get("retry-after")) > 5)) return response;
  const headers = new Headers(response.headers);
  headers.set("x-should-retry", "false");
  return new Response(response.body, { status: response.status, headers });
};

export async function POST(request: Request): Promise<Response> {
  const { ANTHROPIC_API_KEY: apiKey, ASK_MODEL, ASK_EFFORT } = process.env;
  if (!apiKey) return new Response(null, { status: 404 });
  if (!fromThisSite(request)) return new Response(null, { status: 403 });
  const given = REQUEST.safeParse(await request.json().catch(() => null));
  if (!given.success) return new Response(null, { status: 400 });
  const why = limit(visitor(request));
  if (why) return new Response(line({ type: "failed", why }), { status: 429, headers: HEADERS });

  const started = Date.now(), left = new AbortController(), letters = new TextEncoder();
  const signal = AbortSignal.any([request.signal, left.signal, AbortSignal.timeout(PATIENCE)]);
  const log = (outcome: Partial<Outcome>) => console.info("ask", JSON.stringify({ ...outcome, ms: Date.now() - started }));
  return new Response(new ReadableStream<Uint8Array>({
    async start(visitorsPage) {
      const emit = (event: AskEvent) => { if (!left.signal.aborted) visitorsPage.enqueue(letters.encode(line(event))); };
      try {
        log(await answer(given.data, { client: new Anthropic({ apiKey, maxRetries: 1, fetch: impatient }), model: ASK_MODEL || "claude-opus-5-6", effort: EFFORT.parse(ASK_EFFORT), signal, emit }));
      } catch (error) {
        log({ ended: "broken", error: String(error) });
        emit({ type: "failed", why: "broken" });
      }
      if (!left.signal.aborted) visitorsPage.close();
    },
    cancel: () => left.abort(),
  }), { headers: HEADERS });
}
