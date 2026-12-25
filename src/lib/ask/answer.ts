/** Answers one question: lets Claude look things up, holds what it writes against what it found, and tells the visitor what happens. */
import Anthropic from "@anthropic-ai/sdk";
import type { BetaMessage, BetaMessageParam, BetaOutputConfig } from "@anthropic-ai/sdk/resources/beta/messages/messages";

import { ground } from "./grounding";
import { questionTurn, rewriteTurn, SYSTEM } from "./prompt";
import { carryOut, DEFINITIONS, type Desk } from "./tools";
import type { AskEvent, AskFailure, AskRequest } from "./types";

/** For one question, and for one reply to it. */
const MOST_REQUESTS = 7, MOST_CALLS = 12;
const CACHED = { type: "ephemeral" } as const;

export interface Setup {
  client: Anthropic;
  model: string;
  effort: NonNullable<BetaOutputConfig["effort"]>;
  /** Aborted when the visitor leaves, and with a TimeoutError when they have waited long enough. */
  signal: AbortSignal;
  emit: (event: AskEvent) => void;
}

/** For the log, which never says what was asked. The tokens of `input` include the `cached` ones. */
export interface Outcome {
  ended: "answered" | "left" | AskFailure;
  turns: number;
  input: number;
  cached: number;
  output: number;
  /** What went wrong, where that is not our own word for it. */
  error?: string;
}

function whyNot(error: unknown): AskFailure {
  if (!(error instanceof Anthropic.APIError)) return "broken";
  const { status, errorCode, apiMessage } = error;
  // A limit that the owner has set comes as a 400, and only its message says so.
  if (/^(?:enforced|contract)_spend_limit_reached$/.test(errorCode ?? "") || /^You have reached your specified/.test(apiMessage ?? "")) return "spent";
  return status === 429 || Number(status) >= 500 ? "busy" : "broken";
}

export async function answer(request: AskRequest, { client, model, effort, signal, emit }: Setup): Promise<Outcome> {
  const desk: Desk = { tables: new Map(), emit }, used = { turns: 0, input: 0, cached: 0, output: 0 };
  // Only ever added to: what Claude thought is signed for the conversation as it was.
  const messages: BetaMessageParam[] = [{ role: "user", content: questionTurn(request) }];
  const end = (ended: Outcome["ended"]): Outcome => ({ ended, ...used });
  const fail = (why: AskFailure): Outcome => { emit({ type: "failed", why }); return end(why); };
  let rewritten = false;

  emit({ type: "stage", stage: "choosing" });
  while (used.turns < MOST_REQUESTS) {
    const last = used.turns === MOST_REQUESTS - 1;
    let reply: BetaMessage;
    try {
      reply = await client.beta.messages.create({
        model, max_tokens: 8000, output_config: { effort }, tools: DEFINITIONS, messages,
        system: [{ type: "text", text: SYSTEM, cache_control: CACHED }], cache_control: CACHED,
        // Another model takes over what the safety checks of this one decline. Haiku has none to hand over to.
        ...(!model.includes("haiku") && { fallbacks: "default" as const, betas: ["server-side-fallback-2026-07-01"] }),
        ...(last && { tool_choice: { type: "none" as const } }),
      }, { signal });
    } catch (error) {
      if (!signal.aborted) return { ...fail(whyNot(error)), error: error instanceof Anthropic.APIError && error.status ? [error.status, error.type, error.requestID].filter(Boolean).join(" ") : String(error) };
      if ((signal.reason as Error).name !== "TimeoutError") return end("left");
      // Not one reply in all that time: Claude's server lets us wait, and a shorter question would not change that.
      return fail(used.turns ? "late" : "busy");
    }

    const { content, stop_reason, usage } = reply, read = usage.cache_read_input_tokens ?? 0;
    used.turns += 1;
    used.input += usage.input_tokens + read + (usage.cache_creation_input_tokens ?? 0);
    used.cached += read;
    used.output += usage.output_tokens;

    if (stop_reason === "refusal") return fail("refused");
    if (stop_reason === "tool_use") {
      const results = content.filter((block) => block.type === "tool_use").map(({ id, name, input }, index) => {
        const { text, failed } = index < MOST_CALLS ? carryOut(desk, name, input) : { failed: true, text: `한 번에 ${MOST_CALLS}개까지만 부를 수 있습니다.` };
        return { type: "tool_result" as const, tool_use_id: id, content: text, ...(failed && { is_error: true }) };
      });
      messages.push({ role: "assistant", content }, { role: "user", content: results });
      emit({ type: "stage", stage: "writing" });
      continue;
    }
    if (stop_reason !== "end_turn") return { ...fail("broken"), error: String(stop_reason) };

    const checked = ground(content.flatMap((block) => (block.type === "text" ? [block.text] : [])).join(""), desk.tables, request.question);
    if ("parts" in checked) {
      emit({ type: "answer", parts: checked.parts });
      return end("answered");
    }
    if (rewritten || last) return fail("unproven");
    rewritten = true;
    messages.push({ role: "assistant", content }, { role: "user", content: rewriteTurn(checked.problems) });
    emit({ type: "stage", stage: "rewriting" });
  }
  return fail("late");
}
