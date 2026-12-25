import { describe, expect, it } from "vitest";
import type { WorldMark, WorldMarks } from "@/components/world/marks";
import { FAINT, linear, Places, ROW, toCorners } from "@/components/world/places";

const AMBER: [number, number, number, number] = [255, 178, 84, 255], MINT: [number, number, number, number] = [114, 229, 189, 255];
const mark = (id: string, value: number, change: Partial<WorldMark> = {}): WorldMark => ({ key: `${id}@127,35.8`, lng: 127, lat: 35.8, value, color: AMBER, faint: false, chosen: false, ...change });
const lights = (schools: WorldMark[]): WorldMarks => ({ kind: "lights", peak: 100, reach: 1, schools, plates: null });
const pillars = (schools: WorldMark[]): WorldMarks => ({ kind: "pillars", peak: 10, reach: 0.5, schools, plates: null });

/** How many lights each place shows once the change is over, counted from the light list itself. */
function lit(places: Places) {
  const seen = new Map<number, Set<number>>();
  for (let i = 0; i < places.used; i++) {
    const [place, order] = [places.lights[i * 2], places.lights[i * 2 + 1]];
    if (order >= places.read(place, ROW.place)[3]) continue;
    const orders = seen.get(place) ?? seen.set(place, new Set()).get(place)!;
    expect(orders.has(order)).toBe(false);
    orders.add(order);
  }
  return [...seen.values()].map((orders) => orders.size);
}

describe("Places", () => {
  it("lights exactly one light per person, all of them new at first", () => {
    const places = new Places([436, 310]);
    expect(places.aim(lights([mark("a", 3), mark("b", 5)]), 1)).toBe(8);
    expect(lit(places)).toEqual([3, 5]);
    expect(places.read(0, ROW.place).slice(2)).toEqual([0, 3]);
  });

  it("keeps the lights that stay and only adds what is missing", () => {
    const places = new Places([436, 310]);
    places.aim(lights([mark("a", 3), mark("b", 5)]), 1);
    const before = [...places.lights.slice(0, places.used * 2)];
    places.aim(lights([mark("a", 6), mark("b", 2)]), 1);
    expect(places.read(0, ROW.place).slice(2)).toEqual([3, 6]);
    expect(places.read(1, ROW.place).slice(2)).toEqual([5, 2]);
    expect([...places.lights.slice(0, before.length)]).toEqual(before);
    expect(places.used).toBe(11);
    expect(lit(places)).toEqual([6, 2]);
    // Going back needs no new lights at all.
    places.aim(lights([mark("a", 3), mark("b", 5)]), 1);
    expect(places.used).toBe(11);
  });

  it("puts out a school that is gone, and its new site is another place", () => {
    const places = new Places([436, 310]);
    places.aim(lights([mark("a", 4)]), 1);
    places.aim(lights([mark("a", 6, { key: "a@127.2,35.9", lng: 127.2, lat: 35.9 })]), 1);
    expect(places.count).toBe(2);
    expect(places.read(0, ROW.place).slice(2)).toEqual([4, 0]);
    expect(places.read(1, ROW.place).slice(2)).toEqual([0, 6]);
    expect(places.read(0, ROW.place)[0]).not.toBe(places.read(1, ROW.place)[0]);
  });

  it("can put everything out, so that the same lights and pillars arrive once more", () => {
    const places = new Places([436, 310]);
    places.aim(lights([mark("a", 3), mark("b", 5)]), 1);
    const before = [...places.lights.slice(0, places.used * 2)];
    places.darken();
    expect(places.aim(lights([mark("a", 3), mark("b", 5)]), 1)).toBe(8);
    expect(places.read(0, ROW.place).slice(2)).toEqual([0, 3]);
    expect(places.read(1, ROW.place).slice(2)).toEqual([0, 5]);
    expect([...places.lights.slice(0, places.used * 2)]).toEqual(before);
    places.aim(pillars([mark("a", 10)]), 1);
    places.darken();
    places.aim(pillars([mark("a", 10)]), 1);
    expect(places.read(0, ROW.pillar).slice(0, 2)).toEqual([0, 0.5]);
  });

  it("continues from where an interrupted change was", () => {
    const places = new Places([436, 310]);
    places.aim(lights([mark("a", 10)]), 1);
    places.aim(lights([mark("a", 20)]), 1);
    places.aim(lights([mark("a", 0.5 * 10)]), 0.5);
    expect(places.read(0, ROW.place).slice(2)).toEqual([15, 5]);
  });

  it("swaps lights for pillars at the same place, each in its own colour", () => {
    const places = new Places([436, 310]);
    places.aim(lights([mark("a", 40)]), 1);
    expect(places.aim(pillars([mark("a", 8, { color: MINT })]), 1)).toBe(0);
    expect(places.read(0, ROW.place).slice(2)).toEqual([40, 0]);
    expect(places.read(0, ROW.pillar).slice(0, 2)).toEqual([0, Math.fround(0.4)]);
    // What goes out keeps its colour, what appears has its own from the start.
    for (const row of [ROW.lightFrom, ROW.lightTo]) expect(places.read(0, row).slice(0, 3)).toEqual(linear(AMBER).map(Math.fround));
    for (const row of [ROW.pillarFrom, ROW.pillarTo]) expect(places.read(0, row).slice(0, 3)).toEqual(linear(MINT).map(Math.fround));
  });

  it("dims what stands outside the chosen 시군 without putting it out", () => {
    const places = new Places([436, 310]);
    places.aim(lights([mark("a", 4), mark("b", 4)]), 1);
    expect(places.aim(lights([mark("a", 4), mark("b", 4, { faint: true })]), 1)).toBe(8);
    expect(places.read(1, ROW.pillar).slice(2)).toEqual([1, Math.fround(FAINT)]);
    expect(places.read(1, ROW.place).slice(2)).toEqual([4, 4]);
  });

  it("knows which pillars stand in front", () => {
    const places = new Places([436, 310]);
    places.aim(pillars([mark("south", 1, { key: "s", lat: 35.4 }), mark("north", 1, { key: "n", lat: 36 }), mark("middle", 1, { key: "m", lat: 35.7 })]), 1);
    expect([...places.northFirst.slice(0, places.count)]).toEqual([1, 2, 0]);
  });

  it("grows when more places arrive than it was made for", () => {
    const places = new Places([436, 310], 2, 4);
    places.aim(lights([mark("a", 3), mark("b", 4)]), 1);
    const table = places.data;
    places.aim(lights(["a", "b", "c", "d", "e"].map((id) => mark(id, 7))), 1);
    expect(places.data).not.toBe(table);
    expect(places.columns).toBeGreaterThanOrEqual(5);
    expect(lit(places)).toEqual([7, 7, 7, 7, 7]);
    expect(places.read(0, ROW.place).slice(2)).toEqual([3, 7]);
  });
});

describe("toCorners", () => {
  it("tells all three corners of a light which light they belong to, and leaves the other lights alone", () => {
    const corners = new Float32Array(4 * 3 * 2).fill(-1), untouched = Array<number>(6).fill(-1);
    toCorners(Float32Array.of(5, 0, 5, 1, 7, 0, 9, 9), 1, 3, corners);
    expect([...corners]).toEqual([...untouched, 5, 1, 5, 1, 5, 1, 7, 0, 7, 0, 7, 0, ...untouched]);
  });
});
