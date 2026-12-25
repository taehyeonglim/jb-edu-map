import { describe, expect, it, vi } from "vitest";
import { buildingProperties } from "@/lib/buildings/types";
import { buildingSource, fetchBuildingTile, type Ask } from "@/lib/buildings/vworld";
import { TILE_RANGE, tileBounds } from "@/lib/buildings/tiles";
import { buildingsActive, scenePitch } from "@/components/map/scene";
import { WebMercatorViewport } from "@deck.gl/core";
import { BuildingTileset, makeBuildingLayer } from "@/components/map/layers/buildingLayer";

const row = (id: number) => ({ type: "Feature", id, geometry: { type: "Polygon", coordinates: [[[127,35],[127.001,35],[127,35.001],[127,35]]] }, properties: { height: "0", grnd_flr: "2" } });
const page = (current = 1, total = 1, pages = 1, rows = [row(current)]) => JSON.stringify({ response: { status: "OK", record: { total, current: rows.length }, page: { current, total: pages }, result: { featureCollection: { features: rows } } } });
const x = TILE_RANGE.minX, y = TILE_RANGE.minY;
/** VWorld, giving these answers one after the other. */
const vworld = (...answers: string[]) => { const ask = vi.fn<Ask>(); for (const answer of answers) ask.mockResolvedValueOnce(answer); return ask; };
const from = (ask: Ask) => ({ key: "public-key", domain: "https://map.example", ask });

describe("building contract", () => {
  it.each([
    [{ height: "12.5", grnd_flr: "9" }, 12.5, "provided"],
    [{ height: "0", grnd_flr: "3" }, 9, "floors"],
    [{ height: "", grnd_flr: "bad" }, 0, "missing"],
    [{ height: -1, grnd_flr: null }, 0, "missing"],
    [{ height: true, grnd_flr: Infinity }, 0, "missing"],
  ])("normalizes %j without inventing heights", (raw, height, source) => {
    expect(buildingProperties("id", raw)).toMatchObject({ displayHeight: height, heightSource: source, rawHeight: raw.height });
  });
  it("asks for one tile with the public key, the address it is registered for and only what the map draws", async () => {
    const ask = vworld(page());
    await fetchBuildingTile(x, y, from(ask));
    const address = new URL(ask.mock.calls[0][0]);
    expect(address.origin + address.pathname).toBe("https://api.vworld.kr/req/data");
    expect(Object.fromEntries(address.searchParams)).toEqual({
      service: "data", request: "GetFeature", version: "2.0", data: "LT_C_BLDGINFO", format: "json", crs: "EPSG:4326",
      size: "1000", page: "1", columns: "grnd_flr,height", geomFilter: `BOX(${tileBounds(x, y).join(",")})`,
      key: "public-key", domain: "https://map.example",
    });
  });
  it("reads all pages and preserves original geometry", async () => {
    const ask = vworld(page(1,2,2), page(2,2,2));
    const tile = await fetchBuildingTile(x, y, from(ask));
    expect(ask.mock.calls.map(([address]) => new URL(address).searchParams.get("page"))).toEqual(["1", "2"]);
    expect(tile.features).toHaveLength(2);
    expect(tile.features[0].geometry).toEqual(row(1).geometry);
    expect(tile.metadata.complete).toBe(true);
    // Conservative decoded-data budget for all pages, distinct from GPU memory.
    expect(tile.byteLength).toBe((page(1,2,2).length + page(2,2,2).length) * 4);
  });
  it.each([
    ["fewer buildings than announced", page(1,2,1)],
    ["more pages than one tile may take", page(1,9000,9)],
    ["a refusal", JSON.stringify({ response: { status: "ERROR", error: { code: "INCORRECT_KEY" } } })],
    ["a building without a shape", page(1,1,1,[{ ...row(1), geometry: null as never }])],
    ["something else", JSON.stringify("busy")],
    ["nothing", "null"],
    ["half an answer", '{"response": {'],
  ])("shows no tile after %s", async (_what, answer) => {
    await expect(fetchBuildingTile(x, y, from(vworld(answer)))).rejects.toThrow();
  });
  it("rejects repeated pages", async () => {
    await expect(fetchBuildingTile(x, y, from(vworld(page(1,2,2), page(1,2,2))))).rejects.toThrow();
  });
  it("returns a complete empty tile for NOT_FOUND", async () => {
    const tile = await fetchBuildingTile(x, y, from(vworld(JSON.stringify({ response: { status: "NOT_FOUND" } }))));
    expect(tile.features).toEqual([]);
    expect(tile.metadata.complete).toBe(true);
  });
  it("aborts the whole page sequence at the deadline", async () => {
    const ask = vi.fn<Ask>((_address, signal) => new Promise((_resolve, reject) => signal.addEventListener("abort", () => reject(signal.reason))));
    await expect(fetchBuildingTile(x, y, { ...from(ask), timeoutMs: 10 })).rejects.toThrow("VWorld took too long");
  });
  it("asks nothing for a tile that has already left the screen", async () => {
    const ask = vworld(page());
    await expect(fetchBuildingTile(x, y, { ...from(ask), signal: AbortSignal.abort(new Error("gone")) })).rejects.toThrow("gone");
    expect(ask).not.toHaveBeenCalled();
  });
  it("does not ask for the next page when the tile has left the screen", async () => {
    const left = new AbortController();
    const ask = vi.fn<Ask>(async () => { left.abort(new Error("gone")); return page(1,2,2); });
    await expect(fetchBuildingTile(x, y, { ...from(ask), signal: left.signal })).rejects.toThrow("gone");
    expect(ask).toHaveBeenCalledTimes(1);
  });
  it("passes the cancellation on to the question that is under way", async () => {
    const left = new AbortController();
    const ask = vi.fn<Ask>((_address, signal) => new Promise((_resolve, reject) => signal.addEventListener("abort", () => reject(signal.reason))));
    const tile = fetchBuildingTile(x, y, { ...from(ask), signal: left.signal });
    left.abort(new Error("gone"));
    await expect(tile).rejects.toThrow("gone");
  });
});
describe("buildings that have arrived", () => {
  const room = { tiles: 3, bytes: Infinity };
  it("are not asked for again", async () => {
    const ask = vworld(page());
    const load = buildingSource(from(ask));
    const first = await load(x, y, room);
    expect(await load(x, y, room)).toBe(first);
    expect(ask).toHaveBeenCalledTimes(1);
  });
  it("are asked for again after a failure", async () => {
    const ask = vworld("null", page());
    const load = buildingSource(from(ask));
    await expect(load(x, y, room)).rejects.toThrow();
    expect((await load(x, y, room)).features).toHaveLength(1);
  });
  it("make room by number, the longest unused first", async () => {
    const ask = vi.fn<Ask>(async () => page());
    const load = buildingSource(from(ask));
    for (const column of [0, 1, 2, 0, 3]) await load(x + column, y, room);
    ask.mockClear();
    for (const column of [0, 2, 3]) await load(x + column, y, room);
    expect(ask).not.toHaveBeenCalled();
    await load(x + 1, y, room);
    expect(ask).toHaveBeenCalledTimes(1);
  });
  it("make room by size", async () => {
    const ask = vi.fn<Ask>(async () => page());
    const load = buildingSource(from(ask));
    const two = { tiles: 99, bytes: page().length * 4 * 2 };
    for (const column of [0, 1, 2]) await load(x + column, y, two);
    ask.mockClear();
    for (const column of [1, 2]) await load(x + column, y, two);
    expect(ask).not.toHaveBeenCalled();
    await load(x, y, two);
    expect(ask).toHaveBeenCalledTimes(1);
  });
});
describe("city scene", () => {
  it("uses continuous pitch, mobile cap and a hard network gate", () => {
    expect(scenePitch("city",12,false)).toBe(20);
    expect(scenePitch("city",13.75,false)).toBe(32.5);
    expect(scenePitch("city",18,true)).toBe(40);
    expect(scenePitch("flat",18,false)).toBe(0);
    expect(buildingsActive("city",15.49,false)).toBe(false);
    expect(buildingsActive("city",15.5,false)).toBe(true);
    expect(buildingsActive("city",15.9,true)).toBe(false);
    expect(buildingsActive("flat",18,false)).toBe(false);
  });
  it("bounds tile cache and concurrency and excludes picking", () => {
    const layer = makeBuildingLayer({mobile:true,issueActive:false,retry:0,source:vi.fn(),onStatus:vi.fn()});
    expect(layer.props).toMatchObject({ minZoom:16,maxZoom:16,visibleMinZoom:16,maxRequests:2,maxCacheSize:32,maxCacheByteSize:24*1024*1024,pickable:false });
  });
});


describe("building tile lifecycle", () => {
  it("gets a tile from the source and says how that went, except for a tile that has left the screen", async () => {
    const tile = { type: "FeatureCollection", features: [], metadata: { fetchedAt: "2026-12-24T00:00:00Z" } };
    const source = vi.fn(), onStatus = vi.fn();
    const layer = makeBuildingLayer({ mobile: true, issueActive: false, retry: 0, source, onStatus });
    const on = new AbortController().signal, left = AbortSignal.abort();
    const get = async (signal: AbortSignal) => layer.props.getTileData!({ index: { x: 3, y: 5, z: 16 }, id: "3-5-16", signal } as never);
    source.mockResolvedValueOnce(tile);
    expect(await get(on)).toBe(tile);
    expect(source).toHaveBeenCalledWith(3, 5, { tiles: 32, bytes: 24 * 1024 * 1024 }, on);
    expect(onStatus.mock.calls).toEqual([["3-5-16", false, "2026-12-24T00:00:00Z"]]);
    source.mockRejectedValueOnce(new Error("no"));
    await expect(get(on)).rejects.toThrow("no");
    expect(onStatus).toHaveBeenLastCalledWith("3-5-16", true);
    onStatus.mockClear();
    source.mockRejectedValueOnce(new Error("gone"));
    await expect(get(left)).rejects.toThrow("gone");
    source.mockResolvedValueOnce(tile);
    await get(left);
    expect(onStatus).not.toHaveBeenCalled();
  });
  const viewport = (longitude: number) => new WebMercatorViewport({width:400,height:400,longitude,latitude:35.824,zoom:16,pitch:45});
  it("cancels requests as soon as their tiles leave the viewport", async () => {
    const signals: AbortSignal[] = [];
    const tiles = new BuildingTileset({minZoom:16,maxZoom:16,maxRequests:2,getTileData: ({signal}) => new Promise((_resolve,reject) => {
      if (!signal) throw new Error("Missing cancellation signal");
      signals.push(signal);
      signal.addEventListener("abort",()=>reject(signal.reason));
    })});
    tiles.update(viewport(127.148));
    await vi.waitFor(()=>expect(signals.length).toBeGreaterThan(0));
    const old = [...signals];
    tiles.update(viewport(126.736));
    expect(old.every(signal=>signal.aborted)).toBe(true);
    tiles.finalize();
  });
  it("reuses loaded tiles on return and evicts unused tiles within the budget", async () => {
    const getTileData = vi.fn(async () => ({byteLength:1024}));
    const tiles = new BuildingTileset({minZoom:16,maxZoom:16,maxRequests:4,maxCacheSize:12,maxCacheByteSize:12*1024,getTileData});
    const first=viewport(127.148);
    tiles.update(first);
    await vi.waitFor(()=>expect(tiles.isLoaded).toBe(true));
    tiles.update(first);
    const calls=getTileData.mock.calls.length;
    tiles.update(first);
    expect(getTileData.mock.calls.length).toBe(calls);
    const second=viewport(126.736);
    tiles.update(second);
    await vi.waitFor(()=>expect(tiles.isLoaded).toBe(true));
    tiles.update(second);
    const afterMove=getTileData.mock.calls.length;
    tiles.update(first);
    await vi.waitFor(()=>expect(tiles.isLoaded).toBe(true));
    expect(getTileData.mock.calls.length).toBe(afterMove);
    for (const lng of [126.736,127.425,126.411]) {
      const view=viewport(lng); tiles.update(view);
      await vi.waitFor(()=>expect(tiles.isLoaded).toBe(true));
      tiles.update(view);
    }
    expect(tiles.tiles.length).toBeLessThanOrEqual(12);
    tiles.finalize();
  });
});
