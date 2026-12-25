import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let online = true;
const worker = new EventTarget();
const connect = (value: boolean) => act(() => { online = value; window.dispatchEvent(new Event(value ? "online" : "offline")); });
const fromCopy = () => act(() => { worker.dispatchEvent(new MessageEvent("message", { data: "from-copy" })); });

beforeEach(() => {
  online = true;
  vi.resetModules();
  vi.spyOn(navigator, "onLine", "get").mockImplementation(() => online);
  Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: worker });
});
afterEach(() => { Reflect.deleteProperty(navigator, "serviceWorker"); });

async function show() {
  const { default: OfflineNotice } = await import("@/components/offline/OfflineNotice");
  return render(<OfflineNotice />);
}

describe("OfflineNotice", () => {
  it("says nothing while everything comes from the network", async () => {
    const { container } = await show();
    expect(container).toBeEmptyDOMElement();
  });

  it("says what is missing without a connection, and goes away with it", async () => {
    const { container } = await show();
    connect(false);
    expect(screen.getByRole("status")).toHaveTextContent("오프라인입니다. 배경지도와 건물은 연결되면 보입니다.");
    connect(true);
    expect(container).toBeEmptyDOMElement();
  });

  it("says that the data are the ones kept on this device, and offers the newest once they can be had", async () => {
    await show();
    fromCopy();
    connect(false);
    expect(screen.getByRole("status")).toHaveTextContent("오프라인입니다. 이 기기에 저장해 둔 자료를 보여 줍니다. 배경지도와 건물은 연결되면 보입니다.");
    expect(screen.queryByRole("button")).toBeNull();
    connect(true);
    expect(screen.getByRole("status")).toHaveTextContent("이 기기에 저장해 둔 자료입니다.");
    expect(screen.getByRole("button", { name: "새로 고침" })).toBeVisible();
  });
});
