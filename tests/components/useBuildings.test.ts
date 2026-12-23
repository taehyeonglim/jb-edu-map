import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { useBuildings } from "@/components/map/useBuildings";

const STREETS = { enabled: true, scene: "city", zoom: 16, mobile: false, issueActive: false } as const;

describe("useBuildings", () => {
  it("loads the buildings again when the connection has come back, without a press", () => {
    const { result } = renderHook(() => useBuildings(STREETS));
    const before = result.current.layer!.id;
    act(() => { window.dispatchEvent(new Event("offline")); });
    expect(result.current.layer!.id).toBe(before);
    act(() => { window.dispatchEvent(new Event("online")); });
    expect(result.current.layer!.id).not.toBe(before);
  });
});
