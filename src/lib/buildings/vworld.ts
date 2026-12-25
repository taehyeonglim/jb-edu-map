import type { Feature, MultiPolygon, Polygon } from "geojson";
import { tileBounds } from "./tiles";
import { buildingProperties, type BuildingTile } from "./types";

/** Asks one address of VWorld and gives back its JSON as text. */
export type Ask = (address: string, signal: AbortSignal) => Promise<string>;
interface Source {
  key: string;
  /** The address the key is registered for. VWorld refuses the key without it. */
  domain: string;
  ask: Ask;
}

/** One deadline across all pages; no partial results may escape this function. */
export async function fetchBuildingTile(x: number, y: number, { key, domain, ask, signal, timeoutMs = 20_000 }: Source & {
  signal?: AbortSignal; timeoutMs?: number;
}): Promise<BuildingTile> {
  // AbortSignal.any would do this in one line, but Safari has it only since 17.4.
  const limit = new AbortController();
  const leave = () => limit.abort(signal?.reason);
  const timer = setTimeout(() => limit.abort(new Error("VWorld took too long")), timeoutMs);
  if (signal?.aborted) leave();
  signal?.addEventListener("abort", leave);
  try {
    const features: BuildingTile["features"] = [];
    const seen = new Set<string>();
    let total = -1;
    let pages = 1;
    let received = 0;
    let length = 0;
    for (let page = 1; page <= pages; page++) {
      limit.signal.throwIfAborted();
      const params = new URLSearchParams({
        service: "data", request: "GetFeature", version: "2.0", data: "LT_C_BLDGINFO", format: "json", crs: "EPSG:4326",
        size: "1000", page: String(page), columns: "grnd_flr,height", geomFilter: `BOX(${tileBounds(x, y).join(",")})`, key, domain,
      });
      const text = await ask(`https://api.vworld.kr/req/data?${params}`, limit.signal);
      const source = JSON.parse(text)?.response;
      length += text.length;
      if (source?.status === "NOT_FOUND" && page === 1) break;
      if (source?.status !== "OK") throw new Error(`Building source unavailable: ${source?.error?.code}`);
      const count = Number(source.record?.total);
      const pageCount = Number(source.page?.total);
      const rows = source.result?.featureCollection?.features as Feature<Polygon | MultiPolygon>[];
      if (!Number.isInteger(count) || count < 0 || !Number.isInteger(pageCount) || pageCount < 1 || pageCount > 8 ||
          Number(source.page?.current) !== page || !Array.isArray(rows) || Number(source.record?.current) !== rows.length ||
          (page > 1 && (count !== total || pageCount !== pages))) throw new Error("Incomplete building source");
      total = count;
      pages = pageCount;
      received += rows.length;
      for (const row of rows) {
        if (!row.geometry || !["Polygon", "MultiPolygon"].includes(row.geometry.type) || row.id == null) throw new Error("Invalid building geometry");
        const id = String(row.id);
        if (seen.has(id)) throw new Error("Repeated building page");
        seen.add(id);
        features.push({ type: "Feature", id, geometry: row.geometry, properties: buildingProperties(id, row.properties ?? {}) });
      }
    }
    if (total >= 0 && received !== total) throw new Error("Incomplete building source");
    return {
      type: "FeatureCollection", features,
      metadata: { source: "국토교통부·브이월드 GIS건물통합정보", fetchedAt: new Date().toISOString(), complete: true },
      // Conservative decoded-data budget, distinct from GPU memory.
      byteLength: length * 4,
    };
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", leave);
  }
}

/** The most to keep in memory. */
export interface Room { tiles: number; bytes: number }
export type BuildingSource = ReturnType<typeof buildingSource>;

/**
 * Buildings by tile. What has arrived stays in memory while the page is open. VWorld counts every question and sends
 * no cache header, so zooming out and in or pressing 재시도 would ask for all of them again. Nothing is stored on the
 * device: VWorld does not allow that.
 */
export function buildingSource(source: Source) {
  const kept = new Map<string, BuildingTile>();
  return async (x: number, y: number, room: Room, signal?: AbortSignal): Promise<BuildingTile> => {
    const id = `${x}/${y}`;
    const tile = kept.get(id) ?? await fetchBuildingTile(x, y, { ...source, signal });
    // The last one used is the last one to go.
    kept.delete(id);
    kept.set(id, tile);
    let bytes = 0;
    for (const { byteLength } of kept.values()) bytes += byteLength;
    for (const [old, { byteLength }] of kept) {
      if (kept.size <= room.tiles && bytes <= room.bytes) break;
      kept.delete(old);
      bytes -= byteLength;
    }
    return tile;
  };
}
