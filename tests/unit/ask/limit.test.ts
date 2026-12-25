import { expect, it } from "vitest";

import { createLimit } from "@/lib/ask/limit";

it("lets a visitor ask a few times, and again after a while", () => {
  const ask = createLimit({ perVisitor: 2, altogether: 100, period: 1000 });
  expect([ask("a", 0), ask("a", 10), ask("a", 20), ask("b", 20)]).toEqual([null, null, "limit", null]);
  // What was turned away does not count.
  expect([ask("a", 999), ask("a", 1000), ask("a", 1005), ask("a", 1010)]).toEqual(["limit", null, "limit", null]);
});

it("has a limit for everybody together", () => {
  const ask = createLimit({ perVisitor: 2, altogether: 3, period: 1000 });
  expect([ask("a", 0), ask("b", 0), ask("c", 0), ask("d", 0), ask("d", 1000)]).toEqual([null, null, null, "busy", null]);
});
