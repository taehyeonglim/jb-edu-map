import { readFileSync } from "node:fs";
import { WebMercatorViewport, type PickingInfo } from "@deck.gl/core";
import type { DeckGLRef } from "@deck.gl/react";
import { renderHook } from "@testing-library/react";
import type { MouseEvent, PointerEvent } from "react";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { useSchoolPicking } from "@/components/map/useSchoolPicking";
import { pillarOnScreen } from "@/components/world/scale";
import { loadBundle } from "@/lib/data/load";
import type { RegionCode } from "@/lib/geo/regions";
import { hasCoordinates, type PositionedSchool } from "@/lib/schools/filter";

let schools: PositionedSchool[];
beforeAll(async () => {
  const bundle = await loadBundle(async (url) => new Response(readFileSync(`public${url}`, "utf8")));
  schools = bundle.schools.schools.filter(hasCoordinates);
});

const JEONJU = "52110", GUNSAN = "52130", WANJU = "52710";
const chose = { region: vi.fn(), school: vi.fn(), again: vi.fn() };
beforeEach(() => vi.clearAllMocks());

/** About how a laptop opens the map, and how it shows one 시군. */
const seen = (zoom: number) => new WebMercatorViewport({ width: 1440, height: 900, longitude: 127.1, latitude: 35.75, zoom, pitch: 45 });
const share = ({ students }: PositionedSchool) => (students ?? 0) / 1704;
const largestIn = (code: string) => schools.filter((s) => s.regionCode === code).reduce((a, b) => (share(a) > share(b) ? a : b));
/** A press on the lights of a school, near the top. deck.gl reports the land or the sea behind them. */
function on(school: PositionedSchool, zoom = 8.8): PickingInfo {
  const viewport = seen(zoom), { foot, top } = pillarOnScreen(viewport, school, share(school));
  return { x: foot[0] + (top[0] - foot[0]) * 0.85, y: foot[1] + (top[1] - foot[1]) * 0.85, viewport, picked: false } as unknown as PickingInfo;
}
function picking(input: { selectedCode?: RegionCode; lights?: boolean } = {}) {
  const { selectedCode = null, lights = true } = input;
  const deckRef = { current: { deck: { getViewports: () => [seen(8.8)] } } as unknown as DeckGLRef };
  return renderHook(() => useSchoolPicking({
    deckRef, sceneSchools: schools, pillarShare: lights ? share : null, mobile: false,
    schools: selectedCode ? schools.filter((s) => s.regionCode === selectedCode) : schools,
    schoolsFirst: selectedCode !== null, pointsVisible: true, blocked: false, selectedCode,
    onSelectRegion: chose.region, onSelectSchool: chose.school, reselect: chose.again,
  })).result.current;
}

describe("a press on the lights from far away", () => {
  it("means the 시군 they belong to, not the one they lean over", () => {
    picking().selectRegion(WANJU, on(largestIn(JEONJU)));
    expect(chose.region.mock.calls).toEqual([[JEONJU]]);
  });

  it("also counts over the sea", () => {
    picking().onDeckClick(on(largestIn(GUNSAN)));
    expect(chose.region.mock.calls).toEqual([[GUNSAN]]);
  });

  it("counts when it was too slow for deck.gl, which then says nothing", () => {
    const canvas = Object.assign(document.createElement("canvas"), { id: "deckgl-overlay" });
    const { pressHandlers } = picking(), { x, y } = on(largestIn(GUNSAN));
    const at = { target: canvas, currentTarget: canvas, clientX: x, clientY: y, button: 0, isPrimary: true, pointerId: 1 };
    pressHandlers.onPointerDownCapture(at as unknown as PointerEvent<HTMLElement>);
    pressHandlers.onClickCapture(at as unknown as MouseEvent<HTMLElement>);
    expect(chose.region.mock.calls).toEqual([[GUNSAN]]);
  });

  it("still means the land where nothing stands", () => {
    const beside = on(largestIn(GUNSAN));
    picking().selectRegion(WANJU, { ...beside, x: beside.x - 60 });
    expect(chose.region.mock.calls).toEqual([[WANJU]]);
  });

  it("means the land on the plain map, where schools are dots", () => {
    picking({ lights: false }).selectRegion(WANJU, on(largestIn(JEONJU)));
    expect(chose.region.mock.calls).toEqual([[WANJU]]);
  });

  it("is named the same under the pointer", () => {
    const { regionUnder } = picking(), jeonju = on(largestIn(JEONJU));
    expect(regionUnder(jeonju)).toBe(JEONJU);
    expect(regionUnder({ ...on(largestIn(GUNSAN)), x: 20 })).toBeNull();
  });
});

describe("a press on lights while a 시군 is chosen", () => {
  it("chooses the other 시군 that they belong to", () => {
    picking({ selectedCode: WANJU }).selectRegion(WANJU, on(largestIn(JEONJU), 10));
    expect(chose.region.mock.calls).toEqual([[JEONJU]]);
    expect(chose.again).not.toHaveBeenCalled();
  });

  it("chooses the school in the chosen one", () => {
    const school = largestIn(JEONJU);
    picking({ selectedCode: JEONJU }).selectRegion(WANJU, on(school, 10));
    expect(chose.school.mock.calls).toEqual([[school.id]]);
    expect(chose.region).not.toHaveBeenCalled();
  });

  it("lets go of it beside the province, where nothing stands", () => {
    picking({ selectedCode: JEONJU }).onDeckClick({ ...on(largestIn(GUNSAN)), x: 20 });
    expect(chose.region.mock.calls).toEqual([[null]]);
  });
});
