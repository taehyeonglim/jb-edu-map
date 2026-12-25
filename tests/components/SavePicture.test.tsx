import { act, configure, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { DeckMapProps } from "@/components/map/DeckMap";
import type { MapFrame } from "@/components/map/useShoot";
import { openDashboard, stubBrowser } from "./openDashboard";

/** Stands in for the map, which needs a GPU: it is asked for frames and hands over whatever a test wants. */
const map = vi.hoisted(() => ({ props: null as DeckMapProps | null }));
vi.mock("@/components/map/MapShell", () => ({
  default: function FakeMap(props: DeckMapProps) {
    const { onLive } = props;
    useEffect(() => { map.props = props; });
    useEffect(() => { onLive?.(true); return () => onLive?.(false); }, [onLive]);
    return <div data-testid="map" data-shooting={!!props.shoot} />;
  },
}));

let clock = 0;
/** Lets the map draw for so many milliseconds. */
async function draw(ms: number, frame: Partial<MapFrame> = {}) {
  for (const end = clock + ms; clock < end;) {
    clock += 100;
    await act(async () => map.props!.shoot?.onFrame({
      time: clock, width: 1440, height: 900, world: document.createElement("canvas"), map: document.createElement("canvas"), marks: "lights", still: true, ...frame,
    }));
  }
}

const written: string[] = [];
/** The canvases that words were written on. */
const sheets = new Set<HTMLCanvasElement>();
const recorders: { state: string; mimeType: string }[] = [];
const saved: { name: string; href: string }[] = [];
/** What MediaRecorder can write in this browser. */
let formats: string[];
beforeEach(() => {
  stubBrowser();
  clock = 0; formats = ["video/mp4", "video/webm"]; written.length = recorders.length = saved.length = 0; sheets.clear();
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(function (this: HTMLCanvasElement) {
    return new Proxy({ canvas: this } as Record<string, unknown>, {
      get: (target, key: string) => target[key] ?? (key === "measureText" ? (text: string) => ({ width: text.length * 8 }) : key === "createRadialGradient" ? () => ({ addColorStop() {} })
        : key === "createImageData" ? (width: number, height: number) => ({ data: new Uint8ClampedArray(width * height * 4) })
        : (...args: unknown[]) => { if (key === "fillText") { written.push(String(args[0])); sheets.add(this); } }),
      set: (target, key: string, value) => { target[key] = value; return true; },
    }) as never;
  });
  vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((done) => done(new Blob(["png"], { type: "image/png" })));
  Object.assign(HTMLCanvasElement.prototype, { captureStream: () => ({ getTracks: () => [] }) });
  vi.stubGlobal("MediaRecorder", class {
    static isTypeSupported = (type: string) => formats.some((format) => type.startsWith(format));
    state = "inactive"; ondataavailable?: (event: { data: Blob }) => void; onstop?: () => void; mimeType: string;
    constructor(_stream: unknown, options: { mimeType: string }) { this.mimeType = options.mimeType; recorders.push(this); }
    start() { this.state = "recording"; }
    stop() { this.state = "inactive"; this.ondataavailable?.({ data: new Blob(["film"]) }); this.onstop?.(); }
  });
  let urls = 0;
  Object.assign(URL, { createObjectURL: (blob: Blob) => `blob:${blob.type}#${++urls}`, revokeObjectURL() {} });
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) { saved.push({ name: this.download, href: this.href }); });
  vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

const dialog = () => screen.getByRole("dialog", { name: "지도 저장" });
const button = (name: string | RegExp) => within(dialog()).getByRole("button", { name });
const shooting = () => screen.getByTestId("map").dataset.shooting === "true";
async function open(searchParams = "") {
  const page = await openDashboard(searchParams);
  await userEvent.click(await screen.findByRole("button", { name: "지도 저장" }));
  await waitFor(() => expect(shooting()).toBe(true));
  return page;
}

describe("a picture of the map", () => {
  it("is described in words, carries them, and is saved under a name that tells what it shows", async () => {
    await open("?region=52110");
    expect(within(dialog()).getByRole("status")).toHaveTextContent("그림 만드는 중");
    expect(button("이미지 저장")).toBeDisabled();
    await draw(800);
    expect(await within(dialog()).findByRole("img")).toHaveAccessibleName("학생수, 전주시 70,444명, 2026-04-01 기준");
    expect(written).toEqual(expect.arrayContaining(["학생수", "전주시 70,444명", "2026-04-01 기준", "빛 하나 = 학생 1명", "전북교육지도"]));
    expect(shooting()).toBe(false);
    await userEvent.click(button("이미지 저장"));
    expect(saved).toEqual([{ name: "전북교육지도_학생수_전주시_2026.png", href: expect.stringMatching(/^blob:image\/png/) }]);
    expect(within(dialog()).getByRole("status")).toHaveTextContent("이미지를 저장했습니다.");
  });

  it("has room for its words everywhere, not only in a corner", async () => {
    await open();
    await draw(800);
    await within(dialog()).findByRole("img");
    // Twice the 1440 by 900 of the page.
    expect([...sheets].map(({ width, height }) => [width, height])).toEqual([[2880, 1800]]);
  });

  it("waits until nothing moves on the map any more", async () => {
    await open();
    await draw(3000, { still: false });
    expect(shooting()).toBe(true);
    await draw(800);
    expect(await within(dialog()).findByRole("img")).toBeVisible();
  });

  it("says why there is none, without an empty frame above the words", async () => {
    vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((done) => done(null));
    await open();
    expect(dialog().querySelector(".cyber-save-stage")).not.toBeNull();
    await draw(800);
    expect(await within(dialog()).findByRole("alert")).not.toBeEmptyDOMElement();
    expect(dialog().querySelector(".cyber-save-stage")).toBeNull();
    expect(button("이미지 저장")).toBeDisabled();
  });

  it("lets go of the map when it is closed before the picture is there", async () => {
    await open();
    await userEvent.click(button("닫기"));
    expect(screen.queryByRole("dialog", { name: "지도 저장" })).toBeNull();
    expect(shooting()).toBe(false);
    expect(screen.getByRole("button", { name: "지도 저장" })).toBeVisible();
  });

  it("is taken for the dialog that is open now, not dropped by one that has just gone", async () => {
    // Development mounts everything twice, which is a dialog closed and opened again at once.
    configure({ reactStrictMode: true });
    try {
      await open();
      await act(async () => {});
      expect(shooting()).toBe(true);
      await draw(800);
      expect(await within(dialog()).findByRole("img")).toBeVisible();
    } finally { configure({ reactStrictMode: false }); }
  });

  it("goes to other apps where the device can send files", async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    Object.assign(navigator, { canShare: ({ files }: ShareData) => !!files?.length, share });
    await open();
    await draw(800);
    await userEvent.click(await waitFor(() => { const send = button("보내기"); expect(send).toBeEnabled(); return send; }));
    expect(share.mock.calls[0][0].files[0].name).toBe("전북교육지도_학생수_전북_2026.png");
    Reflect.deleteProperty(navigator, "canShare");
  });

  it("keeps the place of 보내기 while the picture is made", async () => {
    Object.assign(navigator, { canShare: ({ files }: ShareData) => !!files?.length });
    await open();
    expect(button("보내기")).toBeDisabled();
    await draw(800);
    await waitFor(() => expect(button("보내기")).toBeEnabled());
    Reflect.deleteProperty(navigator, "canShare");
  });

  it("is also found by name", async () => {
    await openDashboard("");
    await userEvent.keyboard("{Meta>}k{/Meta}");
    await userEvent.type(await screen.findByRole("combobox", { name: "찾기" }), "저장");
    await userEvent.click(await screen.findByRole("option", { name: /^지도 저장/ }));
    expect(await screen.findByRole("dialog", { name: "지도 저장" })).toBeVisible();
    await waitFor(() => expect(shooting()).toBe(true));
  });
});

describe("a film of the years", () => {
  const film = async (searchParams = "") => {
    const page = await open(searchParams);
    await draw(800);
    await waitFor(() => expect(button("영상 만들기")).toBeEnabled());
    page.updates.length = 0;
    await userEvent.click(button("영상 만들기"));
    return page;
  };
  const years = (updates: { searchParams: URLSearchParams }[]) => updates.map((update) => update.searchParams.get("year"));
  /** A device that is behind: for a while the page gets to nothing but its frames. */
  const starve = (ms: number) => act(async () => {
    const { onFrame } = map.props!.shoot!;
    for (const end = clock + ms; clock < end;) {
      clock += 100;
      onFrame({ time: clock, width: 1440, height: 900, world: document.createElement("canvas"), map: document.createElement("canvas"), marks: "lights", still: true });
    }
  });

  it("plays through every survey and gives the year back that was on screen", async () => {
    const { updates, address } = await film("?year=2024&region=52110");
    await waitFor(() => expect(within(dialog()).getByRole("status")).toHaveTextContent("영상 만드는 중 · 2022년"));
    await draw(20_000);
    await waitFor(() => expect(within(dialog()).getByLabelText("학생수, 전주시, 2022년부터 2026년까지")).toBeVisible());
    // The newest survey has no year in the address.
    expect(years(updates)).toEqual(["2022", "2023", "2024", "2025", null, "2024"]);
    expect(updates.every((update) => update.options.history === "replace")).toBe(true);
    expect(address().get("year")).toBe("2024");
    expect(written).toEqual(expect.arrayContaining(["2022년", "전주시 80,259명", "2026년", "전주시 70,444명"]));
    expect(shooting()).toBe(false);
    saved.length = 0;
    await userEvent.click(button("영상 저장"));
    expect(saved[0].name).toBe("전북교육지도_학생수_전주시_2022-2026.mp4");
  });

  it("stops without a trace when it is cancelled", async () => {
    const { address } = await film();
    await waitFor(() => expect(within(dialog()).getByRole("status")).toHaveTextContent("2022년"));
    expect(address().get("year")).toBe("2022");
    await draw(4000);
    await userEvent.click(button("취소"));
    await waitFor(() => expect(address().get("year")).toBeNull());
    expect(shooting()).toBe(false);
    expect(recorders.map(({ state }) => state)).toEqual(["inactive"]);
    // The picture from before is still there.
    expect(button("이미지 저장")).toBeEnabled();
    expect(within(dialog()).queryByRole("button", { name: "영상 저장" })).toBeNull();
  });

  it("stops when the tab goes out of sight, and says so", async () => {
    const { address } = await film();
    await waitFor(() => expect(address().get("year")).toBe("2022"));
    await draw(2000);
    const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    act(() => { document.dispatchEvent(new Event("visibilitychange")); });
    hidden.mockRestore();
    expect(await within(dialog()).findByRole("alert")).toHaveTextContent("이 화면을 켜 둔 채");
    await waitFor(() => expect(address().get("year")).toBeNull());
  });

  it("gives every survey its time from when it is on screen, or a slow device would leave one out", async () => {
    const { updates, address } = await film();
    await waitFor(() => expect(within(dialog()).getByRole("status")).toHaveTextContent("2022년"));
    await draw(1000);
    await starve(3000);
    await waitFor(() => expect(address().get("year")).toBe("2023"));
    await draw(1700);
    expect(address().get("year")).toBe("2023");
    await draw(600);
    expect(address().get("year")).toBe("2024");
    await draw(12_000);
    await waitFor(() => expect(within(dialog()).getByLabelText(/2022년부터 2026년까지/)).toBeVisible());
    expect(years(updates).slice(0, 5)).toEqual(["2022", "2023", "2024", "2025", null]);
  });

  it("does not wait for ever for the next survey, and says so", async () => {
    const { address } = await film("?year=2024");
    await waitFor(() => expect(within(dialog()).getByRole("status")).toHaveTextContent("2022년"));
    await draw(1000);
    await starve(20_000);
    expect(await within(dialog()).findByRole("alert")).toHaveTextContent("모든 연도를 담지 못했습니다");
    await waitFor(() => expect(address().get("year")).toBe("2024"));
    expect(within(dialog()).queryByRole("button", { name: "영상 저장" })).toBeNull();
    expect(button("영상 만들기")).toBeEnabled();
  });

  it("is not offered where there is nothing to play or no way to record it, and tells why", async () => {
    await open("?indicator=closed_schools");
    await draw(800);
    expect(button("영상 만들기")).toBeDisabled();
    expect(dialog()).toHaveTextContent("해마다 조사한 값이 없는 지표입니다");
  });

  it("falls back to another format, and says so when there is none", async () => {
    formats = ["video/webm"];
    await film();
    await waitFor(() => expect(within(dialog()).getByRole("status")).toHaveTextContent("2022년"));
    await draw(20_000);
    saved.length = 0;
    await userEvent.click(await waitFor(() => button("영상 저장")));
    expect(saved[0].name).toMatch(/_2022-2026\.webm$/);
  });

  it("says when the browser cannot record at all", async () => {
    formats = [];
    await open();
    await draw(800);
    expect(button("영상 만들기")).toBeDisabled();
    expect(dialog()).toHaveTextContent("이 브라우저는 영상 만들기를 지원하지 않습니다");
  });
});

it("stops the years that are playing, so that the words fit the picture", async () => {
  await openDashboard("");
  await userEvent.click(await screen.findByRole("button", { name: "2022년부터 재생" }));
  expect(screen.getByRole("button", { name: "멈춤" })).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "지도 저장" }));
  await waitFor(() => expect(screen.queryByRole("button", { name: "멈춤", hidden: true })).toBeNull());
});
