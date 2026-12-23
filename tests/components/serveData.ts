import { readFileSync } from "node:fs";
import { vi } from "vitest";

/**
 * Answers fetch("/data/…") with the files the app ships. An entry in `replace`
 * answers one of them instead; it may wait, fail or change the file.
 */
export function serveData(replace: Record<string, (init?: RequestInit) => Promise<Response>> = {}) {
  const requests: string[] = [];
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    requests.push(url);
    return replace[url]?.(init) ?? new Response(readFileSync(`public${url}`));
  });
  return requests;
}

export const HISTORY_URL = "/data/school-history.json";
