import type { Layer } from "@deck.gl/core";
import { readFileSync } from "node:fs";
import { beforeAll, expect, it } from "vitest";

import { makeBasemapLayer } from "@/components/map/layers/basemapLayer";
import { makeBuildingLayer } from "@/components/map/layers/buildingLayer";
import { makeMapLayers, type MapLayersInput } from "@/components/map/layers/mapLayers";
import { loadBundle } from "@/lib/data/load";
import type { DataBundle } from "@/lib/data/types";
import { buildMapMetric } from "@/lib/mapMetrics";
import { hasCoordinates, type PositionedSchool } from "@/lib/schools/filter";

let bundle: DataBundle;
beforeAll(async () => { bundle = await loadBundle(async (url) => new Response(readFileSync(`public${url}`, "utf8"))); });

const layers = (input: Partial<MapLayersInput>) => {
  const all: MapLayersInput = {
    indicatorId: "students_total", metric: buildMapMetric(bundle, "students_total", null, null), regions: bundle.regions, selectedCode: null, compareCode: null,
    schools: [], highlightedSchoolId: null, issueModel: null, schoolFacts: null, emphasizeZero: false,
    basemap: "night", basemapLayer: makeBasemapLayer("key", "night"), buildingLayer: makeBuildingLayer({ mobile: false, issueActive: false, retry: 0, source: () => Promise.reject(new Error("not asked")), onStatus() {} }),
    emd: null, densityVisible: false, columnsVisible: false, pointsVisible: false, sizedPoints: true, heightOfSchool: () => 0, world: null, mobile: false, labels: null, ownOnly: false,
    onRegionClick() {}, onSchoolClick() {}, ...input,
  };
  return makeMapLayers(all).filter(Boolean) as Layer[];
};

// Their provider does not allow copies to be stored (13조 9항, 19조 4·6항 of the VWorld terms).
it.each([["plain", null], ["city", { zoom: 15, ready: true, landed: true, raised: true, roads: true }]] as const)("hides the road map and the buildings of another provider while a picture is taken of the %s map", (_, world) => {
  const onScreen = layers({ world }), inPicture = layers({ world, ownOnly: true });
  // Hidden, not dropped: their tiles are needed again a moment later.
  expect(inPicture.map(({ id }) => id)).toEqual(onScreen.map(({ id }) => id));
  const seen = (list: Layer[]) => list.filter((layer) => layer.props.visible).map(({ id }) => id);
  expect(seen(onScreen)).toHaveLength(onScreen.length);
  expect(onScreen.length - seen(inPicture).length).toBe(world ? 2 : 3);
  for (const id of seen(inPicture)) expect(id).not.toMatch(/basemap|building/);
});

it("can put the same buildings on the map again after a picture", () => {
  const buildingLayer = makeBuildingLayer({ mobile: false, issueActive: false, retry: 0, source: () => Promise.reject(new Error("not asked")), onStatus() {} });
  const drawn = [false, true, false].map((ownOnly) => layers({ buildingLayer, ownOnly }).find(({ id }) => id === buildingLayer.id));
  // deck.gl cannot take back a layer object that it has dropped, so it always gets a copy.
  expect(new Set([buildingLayer, ...drawn]).size).toBe(4);
});

it("leaves borders and colours to the land of the city scene until a road map covers it", () => {
  const close = { zoom: 15, ready: true, landed: true, raised: true }, jeonju = { properties: { code: "52110" } };
  const metric = buildMapMetric(bundle, "closed_schools", null, null);
  /** How strongly deck.gl itself draws the borders and the colour of a 시군. */
  const strength = (world: MapLayersInput["world"]) => {
    const all = layers({ world, metric });
    const of = (id: string, what: "getLineColor" | "getFillColor") =>
      (all.find((layer) => layer.id === id)!.props as unknown as Record<string, (feature: typeof jeonju) => number[]>)[what](jeonju)[3] > 0;
    return [of("regions", "getLineColor"), of("region-boundaries", "getLineColor"), of("regions", "getFillColor")];
  };
  expect(strength(null)).toEqual([true, true, true]);
  expect(strength({ ...close, ready: false, roads: false })).toEqual([true, true, true]);
  expect(strength({ ...close, roads: true })).toEqual([true, true, true]);
  // Without the road map the land stays, and with it its own, finer borders.
  expect(strength({ ...close, roads: false })).toEqual([false, false, false]);
});

it("shows where the schools are until their lights are there", () => {
  const schools = bundle.schools.schools.filter(hasCoordinates), school = schools.find(({ students }) => students)!;
  const opacity = (ready: boolean, landed: boolean) => {
    const dots = layers({ world: { zoom: 8.6, ready, landed, raised: true, roads: true }, schools, pointsVisible: true }).find(({ id }) => id === "schools")!;
    return (dots.props as unknown as { getFillColor: (school: PositionedSchool) => number[] }).getFillColor(school)[3];
  };
  // The scene may take a while to load. Without dots there would be nothing but borders until then, and nothing for the lights to come down on.
  expect(opacity(false, false)).toBeGreaterThan(200);
  expect(opacity(true, false)).toBeGreaterThan(200);
  // From far away a lit school is its own mark.
  expect(opacity(true, true)).toBe(0);
});
