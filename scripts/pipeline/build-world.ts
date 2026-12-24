// Builds public/world, the ground the lights stand on:
//   relief.webp       how steep and how high the land is (red/green: slope, blue: land and height)
//   relief-fine.avif  the same with four times the pixels, fetched only by who looks closer
//   edges.jpg         soft light around the borders (red: near, green: wide, blue: the whole province)
//   world.json        finer 시군 borders than the flat map uses, as triangles and lines, and places for the names
// Heights come from the Terrain Tiles open data set and are used for shading only.
// Everything that shows a number stands on flat ground, so no mountain lifts a pillar.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import type { FeatureCollection, MultiLineString, LineString, MultiPolygon, Polygon } from "geojson";
import sharp from "sharp";
import type { WorldAssets } from "../../src/components/world/assets";
import { pillarPixels } from "../../src/components/world/scale";
import { splitRegionIslands, unionBbox, type RegionsFeatureCollection } from "../../src/lib/geo/geo";
import { toCommon } from "../../src/lib/geo/mercator";
import type { SchoolHistoryFile } from "../../src/lib/history/types";
import type { SchoolsFile } from "../../src/lib/schools/types";
import { ensureSourceDownloaded, RAW_PATH, runMapshaper, transformRegions } from "./build-regions";
import { downloadIfMissing } from "./lib/download";
import { boxOf, decodeTerrarium, finer, placeLabels, slopes, tilesAround, triangulate, type Point, type Standing, type TileRange } from "./lib/world";

const ROOT = path.resolve(import.meta.dirname, "../..");
const TILES = path.join(ROOT, "data/raw/terrain");
const DATA = path.join(ROOT, "public/data");
const OUT = path.join(ROOT, "public/world");
const terrainUrl = (z: number, x: number, y: number) => `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`;

const TILE_ZOOM = 10;
const TILE_SIZE = 256;
/** Hills are drawn steeper than they are, or they would not show at this scale. */
const EXAGGERATION = 2.6;
const HIGHEST = 1600;
const BORDER_DETAIL = { simplifyPercent: 22, minIslandAreaKm2: 0.6 };
const SCALE = 1e-5;

type Areas = FeatureCollection<Polygon | MultiPolygon, unknown>;
const readJson = async <T>(file: string) => JSON.parse(await readFile(file, "utf8")) as T;
const polygonsOf = (geometry: Polygon | MultiPolygon) => (geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates) as Point[][][];

/** Mapshaper answers with bare geometries or with features, depending on the command. */
function shapes<T>(text: string): T[] {
  const parsed = JSON.parse(text) as { geometries?: T[]; features?: { geometry: T }[] };
  return parsed.geometries ?? parsed.features!.map((feature) => feature.geometry);
}

const sizeOf = (tiles: TileRange) => ({ width: (tiles.x1 - tiles.x0) * TILE_SIZE, height: (tiles.y1 - tiles.y0) * TILE_SIZE });

/** Metres above the sea for every pixel of the tiles, and which way the ground leans there. */
async function readLand(tiles: TileRange, latitude: number) {
  const { width, height } = sizeOf(tiles), heights = new Float32Array(width * height);
  for (let y = tiles.y0; y < tiles.y1; y++) for (let x = tiles.x0; x < tiles.x1; x++) {
    const file = path.join(TILES, `${tiles.z}-${x}-${y}.png`);
    await downloadIfMissing(terrainUrl(tiles.z, x, y), file);
    const { data, info } = await sharp(file).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    if (info.width !== TILE_SIZE || info.height !== TILE_SIZE || info.channels !== 3) throw new Error(`unexpected tile ${file}: ${info.width}×${info.height}×${info.channels}`);
    const tile = decodeTerrarium(data);
    for (let row = 0; row < TILE_SIZE; row++)
      heights.set(tile.subarray(row * TILE_SIZE, (row + 1) * TILE_SIZE), ((y - tiles.y0) * TILE_SIZE + row) * width + (x - tiles.x0) * TILE_SIZE);
  }
  const metresPerPixel = (40_075_016.7 * Math.cos((latitude * Math.PI) / 180)) / (2 ** tiles.z * TILE_SIZE);
  return { heights, slope: slopes(heights, width, height, metresPerPixel, EXAGGERATION) };
}

async function main() {
  await ensureSourceDownloaded();
  const flatRegions = await readJson<RegionsFeatureCollection>(path.join(DATA, "regions.geojson"));
  const tiles = tilesAround(unionBbox(flatRegions.features), TILE_ZOOM), box = boxOf(tiles);
  const { width, height } = sizeOf(tiles);
  const origin: Point = [(box.x0 + box.x1) / 2, (box.y0 + box.y1) / 2];

  // ---- heights
  const middle = flatRegions.features.reduce((sum, f) => sum + f.properties.labelPoint[1], 0) / flatRegions.features.length;
  const fineTiles = finer(tiles), fineSize = sizeOf(fineTiles);
  const { heights, slope } = await readLand(tiles, middle), fineLand = await readLand(fineTiles, middle);

  // ---- borders
  const regions = await transformRegions(await readFile(RAW_PATH, "utf8"), BORDER_DETAIL);
  const regionsText = JSON.stringify(regions);
  const [outlineText, innerText] = await Promise.all([
    runMapshaper(["-i input.geojson", "-dissolve", "-o output.geojson format=geojson"], regionsText),
    runMapshaper(["-i input.geojson", "-innerlines", "-o output.geojson format=geojson"], regionsText),
  ]);
  const outline = shapes<Polygon | MultiPolygon>(outlineText).flatMap(polygonsOf).flat();
  const inner = shapes<LineString | MultiLineString>(innerText).flatMap((g) => (g.type === "LineString" ? [g.coordinates] : g.coordinates) as Point[][]);
  const neighbours = (await readJson<Areas>(path.join(DATA, "neighbors.geojson"))).features.flatMap((f) => polygonsOf(f.geometry)).flat();
  const local = ([lng, lat]: Point): Point => {
    const [x, y] = toCommon(lng, lat);
    return [Math.round((x - origin[0]) / SCALE), Math.round((y - origin[1]) / SCALE)];
  };
  const flat = (ring: Point[]) => ring.flatMap(local);

  // ---- a quiet place for each name
  const { schools } = await readJson<SchoolsFile>(path.join(DATA, "schools.json"));
  const history = await readJson<SchoolHistoryFile>(path.join(DATA, "school-history.json"));
  const most = (values: readonly (number | null)[]) => Math.max(...values.map((value) => value ?? 0));
  const peaks = [
    ...schools.flatMap(({ id, lng, lat }) => (lng !== null && lat !== null && history.schools[id] ? [{ lng, lat, students: most(history.schools[id].students) }] : [])),
    ...history.closed.map(({ lng, lat, students }) => ({ lng, lat, students: most(students) })),
  ];
  const peak = most(peaks.map(({ students }) => students));
  // The opening views of a desktop and of a phone, both tilted by 45 degrees.
  const views = [8.8, 7.6].map((zoom) => ({ scale: 2 ** zoom, tilt: Math.SQRT1_2 }));
  const standing = peaks.map(({ lng, lat, students }): Standing => {
    const [x, y] = toCommon(lng, lat);
    return { x, y, px: (pillarPixels(8.8) * Math.SQRT1_2 * students) / peak };
  });
  const places = placeLabels(splitRegionIslands(flatRegions).main.features.map(({ properties, geometry }) => ({
    code: properties.code,
    rings: polygonsOf(geometry)[0].map((ring) => ring.map(([lng, lat]) => toCommon(lng, lat))),
    preferred: toCommon(...properties.labelPoint),
  })), standing, views);
  const lngLat = ([x, y]: Point): Point => [
    Math.round(((x / 512) * 360 - 180) * 1e5) / 1e5,
    Math.round(((Math.atan(Math.exp((y / 512) * 2 * Math.PI - Math.PI)) * 360) / Math.PI - 90) * 1e5) / 1e5,
  ];

  const world: WorldAssets = {
    origin, scale: SCALE, relief: box,
    outline: outline.map(flat),
    lines: inner.map(flat),
    tops: regions.features.map(({ properties, geometry }) => ({ code: properties.code, ...triangulate(polygonsOf(geometry).map((rings) => rings.map((ring) => ring.map(local)))) })),
    labels: Object.fromEntries(Object.entries(places).sort().map(([code, point]) => [code, lngLat(point)])),
  };

  // ---- pictures of the same area
  const pixel = ([lng, lat]: Point) => {
    const [x, y] = toCommon(lng, lat);
    return `${(((x - box.x0) / (box.x1 - box.x0)) * width).toFixed(1)},${(((box.y1 - y) / (box.y1 - box.y0)) * height).toFixed(1)}`;
  };
  const d = (rings: Point[][]) => rings.map((ring) => `M${ring.map(pixel).join("L")}`).join("");
  const fill = (rings: Point[][]) => `<path d="${d(rings)}" fill="#fff" fill-rule="evenodd"/>`;
  const stroke = (rings: Point[][], size: number, colour: string) => `<path d="${d(rings)}" fill="none" stroke="${colour}" stroke-width="${size}" stroke-linejoin="round"/>`;
  const grey = async (body: string, blur = 0, size = { width, height }) => {
    const svg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${size.width}" height="${size.height}" viewBox="0 0 ${width} ${height}"><rect width="100%" height="100%" fill="#000"/>${body}</svg>`);
    const image = sharp(svg).greyscale();
    const { data, info } = await (blur ? image.blur(blur) : image).raw().toBuffer({ resolveWithObject: true });
    return (i: number) => data[i * info.channels];
  };
  const [near, wide, province, land, fineMask] = await Promise.all([
    grey(stroke(outline, 7, "#fff") + stroke(inner, 4, "#999"), 4),
    grey(stroke(outline, 26, "#fff"), 26),
    grey(fill(outline), 34),
    grey(fill(neighbours) + fill(outline)),
    grey(fill(neighbours) + fill(outline), 0, fineSize),
  ]);
  const reliefOf = (lean: Uint8Array, metres: Float32Array, isLand: (i: number) => number) => {
    const out = Buffer.alloc(metres.length * 3);
    for (let i = 0; i < metres.length; i++) {
      out[i * 3] = lean[i * 2];
      out[i * 3 + 1] = lean[i * 2 + 1];
      out[i * 3 + 2] = Math.round((isLand(i) / 255) * (32 + 223 * Math.min(1, metres[i] / HIGHEST)));
    }
    return out;
  };
  const relief = reliefOf(slope, heights, land), fineRelief = reliefOf(fineLand.slope, fineLand.heights, fineMask);
  const edges = Buffer.alloc(width * height * 3);
  for (let i = 0; i < width * height; i++) {
    edges[i * 3] = Math.min(255, near(i) * 1.5);
    edges[i * 3 + 1] = Math.min(255, wide(i) * 1.6);
    edges[i * 3 + 2] = province(i);
  }
  const picture = (data: Buffer, size = { width, height }) => sharp(data, { raw: { ...size, channels: 3 } });
  await mkdir(OUT, { recursive: true });
  await Promise.all([
    picture(relief).webp({ quality: 88, smartSubsample: true }).toFile(path.join(OUT, "relief.webp")),
    // Half the size of a WebP that is as close to the original. A browser that cannot read it stays with the picture above.
    picture(fineRelief, fineSize).avif({ quality: 60, chromaSubsampling: "4:4:4", effort: 6 }).toFile(path.join(OUT, "relief-fine.avif")),
    picture(edges).jpeg({ quality: 86, chromaSubsampling: "4:4:4" }).toFile(path.join(OUT, "edges.jpg")),
    writeFile(path.join(OUT, "world.json"), JSON.stringify(world)),
  ]);
  const count = (rings: number[][]) => rings.reduce((sum, ring) => sum + ring.length / 2, 0);
  console.log(`[build-world] ${width}×${height} and ${fineSize.width}×${fineSize.height} px, highest ${Math.round(heights.reduce((a, b) => Math.max(a, b), 0))} m, ` +
    `border ${count(world.outline)} + ${count(world.lines)} points, tallest pillar ${peak}`);
  for (const [code, place] of Object.entries(world.labels)) {
    const from = flatRegions.features.find((f) => f.properties.code === code)!.properties.labelPoint;
    const px = Math.hypot(...([0, 1] as const).map((axis) => (toCommon(...place)[axis] - toCommon(...from)[axis]) * views[0].scale));
    console.log(`[build-world] ${code}: name moved ${Math.round(px)} px`);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error: unknown) => {
    console.error(error);
    process.exit(1);
  });
}
