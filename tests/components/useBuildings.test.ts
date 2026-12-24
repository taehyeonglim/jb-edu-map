import { act, render, renderHook } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import BuildingStatus from "@/components/map/BuildingStatus";

const STREETS = { enabled: true, scene: "city", zoom: 16, mobile: false, issueActive: false } as const;
/** The key is read once, when the module is loaded. */
async function withKey(key: string) {
  vi.resetModules();
  vi.stubEnv("NEXT_PUBLIC_VWORLD_KEY", key);
  return (await import("@/components/map/useBuildings")).useBuildings;
}
afterEach(() => { vi.unstubAllEnvs(); });

describe("useBuildings", () => {
  it("loads the buildings again when the connection has come back, without a press", async () => {
    const useBuildings = await withKey("key");
    const { result } = renderHook(() => useBuildings(STREETS));
    const before = result.current.layer!.id;
    act(() => { window.dispatchEvent(new Event("offline")); });
    expect(result.current.layer!.id).toBe(before);
    act(() => { window.dispatchEvent(new Event("online")); });
    expect(result.current.layer!.id).not.toBe(before);
  });
  it("promises buildings only with a key, however near the map is", async () => {
    const words = async (key: string, zoom: number) => {
      const useBuildings = await withKey(key);
      const { offered, visible, fetchedAt, incomplete, retry, layer } = renderHook(() => useBuildings({ ...STREETS, zoom })).result.current;
      expect(!!layer).toBe(visible);
      return render(createElement(BuildingStatus, { offered, visible, fetchedAt, incomplete, onRetry: retry })).container.textContent;
    };
    expect(await words("key", 12)).toBe("건물은 더 확대하면 표시됩니다");
    expect(await words("key", 16)).toContain("건물 © 국토교통부·브이월드");
    expect(await words("", 12)).toBe("");
    expect(await words("", 16)).toBe("");
  });
});
