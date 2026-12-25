import { describe, expect, it, vi } from "vitest";

import { answer } from "@/lib/offline/answer";

const HOST = "https://map.test";
const page = (path: string) => ({ url: HOST + path, mode: "navigate" as const });
const file = (path: string) => ({ url: HOST + path, mode: "cors" as const });
const COPIES: Record<string, string> = { "/": "the map", "/data/schools.json": "old schools" };

function setUp(network: () => Promise<Response>) {
  const kept = vi.fn(async (path: string) => (COPIES[path] ? new Response(COPIES[path]) : undefined));
  const ask = vi.fn(network);
  return { ask, kept, get: (request: Pick<Request, "url" | "mode">) => answer(request, { ask, kept }) };
}
const lost = () => Promise.reject(new TypeError("Failed to fetch"));

describe("with a connection", () => {
  it.each([200, 404, 500])("passes on what the server says (%s), whatever is kept", async (status) => {
    const { get, kept } = setUp(async () => new Response("new schools", { status }));
    const response = await get(file("/data/schools.json"));
    expect([response.status, await response.text()]).toEqual([status, "new schools"]);
    expect(kept).not.toHaveBeenCalled();
  });
});

it("does not take a request that the page itself gave up for a lost connection", async () => {
  const { get, kept } = setUp(() => Promise.reject(new DOMException("The user aborted a request.", "AbortError")));
  await expect(get(file("/data/schools.json"))).rejects.toThrow("aborted");
  // The page would say that it shows old data.
  expect(kept).not.toHaveBeenCalled();
});

describe("without one", () => {
  it("answers with the copy of a file", async () => {
    expect(await (await setUp(lost).get(file("/data/schools.json"))).text()).toBe("old schools");
  });

  it.each(["/", "/?region=52110&school=B000005959&year=2023", "/?story=2"])("opens the map at %s from its one copy", async (path) => {
    expect(await (await setUp(lost).get(page(path))).text()).toBe("the map");
  });

  it.each([
    ["/school/B000005959", "/?school=B000005959"],
    ["/school/kedi-450061771", "/?school=kedi%3A450061771"],
    // It is on the map only in the years in which it was open.
    ["/school/closed-eocheongdo", "/?year=2022&school=closed%3Aeocheongdo"],
    ["/region/52720", "/?region=52720"],
    ["/somewhere/else", "/"],
  ])("shows on the map what the page %s is about", async (path, instead) => {
    const response = await setUp(lost).get(page(path));
    expect([response.status, response.headers.get("location")]).toEqual([302, HOST + instead]);
  });

  it("fails like the network does where nothing is kept", async () => {
    await expect(setUp(lost).get(file("/data/new.json"))).rejects.toThrow("Failed to fetch");
  });
});
