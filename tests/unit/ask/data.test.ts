import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

import { BUNDLE, QUESTIONS } from "@/lib/ask/data";
import { loadBundle } from "@/lib/data/load";

it("reads the same published files on the server as the map does in the browser", async () => {
  const { regions, neighbors, charset, ...loaded } = await loadBundle(async (url) => new Response(readFileSync(`public${url}`, "utf8")));
  // The server draws nothing.
  expect([regions, neighbors, charset].every(Boolean)).toBe(true);
  expect(BUNDLE).toMatchObject(loaded);
  expect(Object.keys(BUNDLE.indicators)).toHaveLength(18);
  expect(QUESTIONS).toEqual(JSON.parse(readFileSync("public/data/education-issues.json", "utf8")));
});
