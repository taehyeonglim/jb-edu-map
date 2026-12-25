import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

// Loaded in advance, as it is in the app a few seconds after it has opened.
import "@/components/find/FinderList";
import { openDashboard, stubBrowser } from "./openDashboard";

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  stubBrowser();
});
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

const story = () => screen.queryByRole("region", { name: "이야기" });
/** What is on screen once the number has stopped rolling. */
const says = (text: string | RegExp) => waitFor(() => expect(within(story()!).getByTestId("story-headline")).toHaveTextContent(text), { timeout: 3000 });
const button = (name: string | RegExp) => within(story()!).getByRole("button", { name });
/** In small steps, because a timer that React starts is only started once `act` is over. */
const pass = async (ms: number) => { for (let left = ms; left > 0; left -= 50) await act(() => vi.advanceTimersByTimeAsync(Math.min(50, left))); };
const shell = () => document.querySelector(".cyber-shell")!;
const key = (name: string, target: Element = document.body) => act(() => { fireEvent.keyDown(target, { key: name }); });
const open = async (address: string) => {
  const opened = await openDashboard(address);
  await screen.findByRole("region", { name: "이야기" });
  return opened;
};

it("opens over the whole screen in one step of the history", async () => {
  const { address, updates } = await openDashboard("?region=52130&indicator=teachers_total&q=군산");
  fireEvent.click(screen.getByRole("button", { name: "이야기로 보기" }));
  await screen.findByRole("region", { name: "이야기" });
  await says("전북의 학생은 165,958명입니다.");
  await waitFor(() => expect(Object.fromEntries(address())).toEqual({ story: "1", scene: "city" }));
  expect(updates.filter((update) => update.options.history === "push")).toHaveLength(1);
  expect(shell()).toHaveAttribute("data-story");
  expect(button("멈춤")).toHaveFocus();
});

it("goes on by itself, takes the map along, and stops at the end", async () => {
  const { address } = await open("?story=1");
  await pass(9600);
  await says("학생 열 명 중 네 명이 전주시의 학교에 다닙니다.");
  await waitFor(() => expect(Object.fromEntries(address())).toEqual({ story: "2", region: "52110", scene: "city" }));
  await pass(9100);
  await pass(15000);
  await says("학교 열 곳 중 네 곳은 학생이 60명 이하입니다.");
  expect(address().get("indicator")).toBe("small_schools");
  await pass(9600);
  await says("초등학교 1학년은 고등학교 3학년의 58%입니다.");
  expect(within(story()!).getAllByTestId("grade-row")).toHaveLength(12);
  await pass(11100);
  await says("우리 학교에는 몇 명이 다닐까요?");
  expect(address().get("school")).toBe("B000026538");
  await pass(30000);
  fireEvent.click(button("처음부터 다시 보기"));
  await says("전북의 학생은 165,958명입니다.");
  expect(button("멈춤")).toBeInTheDocument();
});

it("plays the surveys one after the other", async () => {
  const { address } = await open("?story=3");
  await waitFor(() => expect(address().get("year")).toBe("2022"));
  await says("2022년 학생은 189,764명이었습니다.");
  await pass(3300);
  await says("2023년 학생은 184,736명이었습니다.");
  expect(address().get("year")).toBe("2023");
  await pass(1900);
  await says("2024년 학생은 179,984명이었습니다.");
  await pass(1900);
  await says("2025년 학생은 174,003명이었습니다.");
  await pass(1900);
  await says("2026년 학생은 165,958명입니다.");
  expect(address().get("year")).toBeNull();
  expect(address().get("story")).toBe("3");
});

it("waits while it is stopped and goes on from there", async () => {
  await open("?story=1");
  await pass(6000);
  fireEvent.click(button("멈춤"));
  await pass(30000);
  await says("전북의 학생은 165,958명입니다.");
  fireEvent.click(button("재생"));
  await pass(2500);
  await says("전북의 학생은 165,958명입니다.");
  await pass(1500);
  await says("학생 열 명 중 네 명이");
});

it("does not start by itself where motion is not wanted, and shows where each scene ends", async () => {
  const media = window.matchMedia;
  vi.stubGlobal("matchMedia", (query: string) => ({ ...media(query), matches: query.includes("reduced-motion") }));
  const { address } = await open("?story=3");
  await says("2026년 학생은 165,958명입니다.");
  await pass(60000);
  expect(address().get("story")).toBe("3");
  expect(address().get("year")).toBeNull();
  fireEvent.click(button("재생"));
  await waitFor(() => expect(address().get("year")).toBe("2022"));
});

it("answers to the keys, and to those of a clicker", async () => {
  const { address } = await open("?story=2");
  await key("ArrowRight");
  await waitFor(() => expect(address().get("story")).toBe("3"));
  await key("ArrowLeft");
  await waitFor(() => expect(address().get("story")).toBe("2"));
  await key("PageDown");
  await key("PageDown");
  await waitFor(() => expect(address().get("story")).toBe("4"));
  await key("PageUp");
  await waitFor(() => expect(address().get("story")).toBe("3"));
  await key(" ");
  expect(button("재생")).toBeInTheDocument();
  await key("Escape");
  await waitFor(() => expect(story()).toBeNull());
  expect(address().get("story")).toBeNull();
  expect(shell()).not.toHaveAttribute("data-story");
});

it("leaves the map where the story was, and gives the focus back", async () => {
  const { address } = await openDashboard("");
  const opener = screen.getByRole("button", { name: "이야기로 보기" });
  opener.focus();
  fireEvent.click(opener);
  await screen.findByRole("region", { name: "이야기" });
  await key("ArrowRight");
  await says("전주시");
  fireEvent.click(button("이야기 닫기"));
  await waitFor(() => expect(story()).toBeNull());
  expect(Object.fromEntries(address())).toEqual({ region: "52110", scene: "city" });
  expect(opener).toHaveFocus();
});

it("stops as soon as the map is touched, but not for its own buttons", async () => {
  await open("?story=1");
  fireEvent.pointerDown(button("다음 장면"));
  expect(button("멈춤")).toBeInTheDocument();
  fireEvent.pointerDown(screen.getByRole("main").firstElementChild!);
  expect(button("재생")).toBeInTheDocument();
});

it("steps aside for what is looked up, as another step of the history", async () => {
  const { address, updates } = await open("?story=6");
  await waitFor(() => expect(address().get("school")).toBe("B000026538"));
  updates.length = 0;
  fireEvent.click(button("우리 학교 찾기"));
  expect(button("재생")).toBeInTheDocument();
  const finder = await screen.findByRole("dialog", { name: "찾기" });
  fireEvent.change(await within(finder).findByRole("combobox"), { target: { value: "전주초등" } });
  fireEvent.click(await within(finder).findByRole("option", { name: /^전주초등학교/ }));
  await waitFor(() => expect(Object.fromEntries(address())).toEqual({ scene: "city", school: "B000005959" }));
  expect(story()).toBeNull();
  expect(updates.map((update) => update.options.history)).toEqual(["push"]);
});

it("ends where a 시군 is chosen on the map", async () => {
  const { address, updates } = await open("?story=1");
  await waitFor(() => expect(address().get("scene")).toBe("city"));
  updates.length = 0;
  // Without a graphics chip the table stands in the place of the map.
  fireEvent.click(within(screen.getByRole("main")).getByRole("button", { name: "군산시" }));
  await waitFor(() => expect(story()).toBeNull());
  expect(Object.fromEntries(address())).toEqual({ region: "52130", scene: "city" });
  expect(updates.map((update) => update.options.history)).toEqual(["push"]);
});

it("ignores a scene that does not exist", async () => {
  await openDashboard("?story=9");
  expect(story()).toBeNull();
  expect(shell()).not.toHaveAttribute("data-story");
});

it("is offered by the finder too", async () => {
  await openDashboard("");
  act(() => { fireEvent.keyDown(window, { key: "k", metaKey: true }); });
  fireEvent.click(await screen.findByRole("option", { name: /^이야기로 보기/ }));
  expect(await screen.findByRole("region", { name: "이야기" })).toBeInTheDocument();
});
