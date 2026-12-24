// @vitest-environment-options {"url": "https://map.test/"}
import { render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import KeepOffline from "@/components/offline/KeepOffline";

const register = vi.fn(async () => ({}));
const unregister = vi.fn(async () => true);
const active = { postMessage: vi.fn() };
const forget = vi.fn(async () => true);

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("NEXT_PUBLIC_E2E", "");
  Object.defineProperty(navigator, "serviceWorker", {
    configurable: true,
    value: { register, ready: Promise.resolve({ active }), getRegistration: async () => ({ unregister }) },
  });
  vi.stubGlobal("caches", { keys: async () => ["the copy", "fonts"], delete: forget });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  Reflect.deleteProperty(navigator, "serviceWorker");
  Reflect.deleteProperty(navigator, "connection");
});
const wait = () => vi.advanceTimersByTimeAsync(30_000);

describe("KeepOffline", () => {
  it("starts the worker only when the map has had time to load", async () => {
    const { rerender } = render(<KeepOffline ready={false} />);
    await wait();
    expect(register).not.toHaveBeenCalled();
    rerender(<KeepOffline ready />);
    await vi.advanceTimersByTimeAsync(1000);
    expect(register).not.toHaveBeenCalled();
    await wait();
    expect(register).toHaveBeenCalledExactlyOnceWith("/offline/sw.js", { scope: "/", updateViaCache: "none" });
  });

  it("has the worker keep the parts of the font that were loaded before it was there", async () => {
    const parts = ["https://map.test/_next/static/media/a1b2.woff2", "https://map.test/_next/static/immutable/media/c3d4.woff2"];
    vi.spyOn(performance, "getEntriesByType").mockReturnValue([...parts, "https://map.test/data/schools.json"].map((name) => ({ name }) as PerformanceEntry));
    render(<KeepOffline ready />);
    await wait();
    expect(active.postMessage).toHaveBeenCalledExactlyOnceWith({ type: "CACHE_URLS", payload: { urlsToCache: parts } });
  });

  it("downloads nothing more for a visitor who saves data", async () => {
    Object.defineProperty(navigator, "connection", { configurable: true, value: { saveData: true } });
    render(<KeepOffline ready />);
    await wait();
    expect(register).not.toHaveBeenCalled();
  });

  it("removes the worker and all it has kept when the feature is switched off", async () => {
    vi.stubEnv("NEXT_PUBLIC_OFFLINE", "off");
    render(<KeepOffline ready />);
    await wait();
    expect(register).not.toHaveBeenCalled();
    expect(unregister).toHaveBeenCalledOnce();
    expect(forget.mock.calls).toEqual([["the copy"], ["fonts"]]);
  });

  it("does nothing while the app is developed", async () => {
    vi.stubEnv("NODE_ENV", "development");
    render(<KeepOffline ready />);
    await wait();
    expect(register).not.toHaveBeenCalled();
  });
});
