import Anthropic from "@anthropic-ai/sdk";

/** What Claude says in one turn. */
export interface Turn {
  stop_reason: string;
  content: Record<string, unknown>[];
}
let calls = 0;
export const uses = (...tools: [name: string, input: object][]): Turn => ({ stop_reason: "tool_use", content: tools.map(([name, input]) => ({ type: "tool_use", id: `toolu_${(calls += 1)}`, name, input })) });
export const says = (text: string, ...before: Record<string, unknown>[]): Turn => ({ stop_reason: "end_turn", content: [...before, { type: "text", text, citations: null }] });
export const fails = (status: number, type: string, message: string, error_code?: string, headers?: Record<string, string>) => () =>
  new Response(JSON.stringify({ type: "error", error: { type, message, ...(error_code && { details: { error_code } }) }, request_id: "req_1" }), { status, headers: { "content-type": "application/json", "request-id": "req_1", ...headers } });

/** A Claude that says one thing after the other, with the real SDK in front of it. Keeps what it was asked. */
export function claude(...turns: (Turn | ((signal?: AbortSignal | null) => Response | Promise<Response>))[]) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- read by the tests as the JSON that it is
  const asked: { body: any; beta: string | null; key: string | null }[] = [];
  const fetch = async (_: unknown, init?: RequestInit) => {
    const headers = new Headers(init?.headers), turn = turns[asked.length];
    asked.push({ body: JSON.parse(String(init!.body)), beta: headers.get("anthropic-beta"), key: headers.get("authorization") });
    if (!turn) throw new Error(`Claude was asked ${asked.length} times, and has ${turns.length} things to say.`);
    if (typeof turn === "function") return turn(init?.signal);
    return new Response(JSON.stringify({
      id: `msg_${asked.length}`, type: "message", role: "assistant", model: "claude-opus-5-6", stop_sequence: null, ...turn,
      usage: { input_tokens: 100, output_tokens: 20, cache_read_input_tokens: 3000, cache_creation_input_tokens: 0 },
    }), { headers: { "content-type": "application/json" } });
  };
  return { client: new Anthropic({ apiKey: "test", maxRetries: 0, fetch }), fetch, asked };
}
