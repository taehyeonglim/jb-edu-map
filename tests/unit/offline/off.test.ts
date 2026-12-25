import { afterEach, expect, it, vi } from "vitest";

afterEach(() => { vi.unstubAllEnvs(); vi.resetModules(); });

/** Runs a worker's script the way a browser does: installs it, then lets it take over. */
async function takeOver(script: string) {
  const did: string[] = [], listeners = new Map<string, (event: { waitUntil: (work: Promise<unknown>) => void }) => void>();
  const self = {
    addEventListener: listeners.set.bind(listeners),
    skipWaiting: async () => { did.push("does not wait"); },
    registration: { unregister: async () => { did.push("goes"); return true; } },
  };
  const caches = { keys: async () => ["the copy", "fonts"], delete: async (name: string) => { did.push(`deletes ${name}`); return true; } };
  new Function("self", "caches", script)(self, caches);
  for (const event of ["install", "activate"]) {
    const work: Promise<unknown>[] = [];
    listeners.get(event)?.({ waitUntil: (one) => work.push(one) });
    await Promise.all(work);
  }
  return did;
}

it("puts a worker in place of the old one that removes every copy and then itself, whatever page is opened", async () => {
  vi.stubEnv("NEXT_PUBLIC_OFFLINE", "off");
  const { GET, generateStaticParams } = await import("@/app/offline/[path]/route");
  expect(await generateStaticParams()).toEqual([{ path: "sw.js" }]);
  const response = await GET(new Request("https://map.test/offline/sw.js"), { params: Promise.resolve({ path: "sw.js" }) });
  expect(response.headers.get("content-type")).toMatch(/javascript/);
  // Without it a browser refuses a worker for the whole site from this folder.
  expect(response.headers.get("service-worker-allowed")).toBe("/");
  expect(await takeOver(await response.text())).toEqual(["does not wait", "deletes the copy", "deletes fonts", "goes"]);
});
