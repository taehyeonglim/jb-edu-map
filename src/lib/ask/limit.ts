/**
 * A brake on how often questions are asked. It counts in the memory of one
 * running copy of the server, and there can be several: the limit that holds is
 * the monthly one of the workspace at Anthropic.
 */
import type { AskFailure } from "./types";

export function createLimit({ perVisitor, altogether, period }: { perVisitor: number; altogether: number; period: number }) {
  let asked: { who: string; at: number }[] = [];
  /** Counts a question, or says why it cannot be asked now. */
  return (who: string, now = Date.now()): Extract<AskFailure, "limit" | "busy"> | null => {
    asked = asked.filter(({ at }) => now - at < period);
    if (asked.filter((one) => one.who === who).length >= perVisitor) return "limit";
    if (asked.length >= altogether) return "busy";
    asked.push({ who, at: now });
    return null;
  };
}
