import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import sharp from "sharp";

import { clearOfWords, pictureOutline, pictureSpot, PICTURE } from "@/lib/sheet/picture";
import type { SchoolsFile } from "@/lib/schools/types";

const { schools, referenceDate } = JSON.parse(readFileSync("public/data/schools.json", "utf8")) as SchoolsFile;
const FILE = "src/components/sheet/province/province.jpg";

describe("the picture of the province", () => {
  it("shows the survey that the app has. If not: node scripts/build-province-picture.mjs", () => {
    expect(PICTURE.referenceDate).toBe(referenceDate.stats);
    expect(PICTURE.lights).toBe(schools.reduce((sum, { students }) => sum + (students ?? 0), 0));
  });

  it("has the size that the places are measured in", async () => {
    const { width, height } = await sharp(FILE).metadata();
    expect([width, height]).toEqual([PICTURE.width, PICTURE.height]);
  });

  it("has every school in the frame, clear of the edges", () => {
    for (const { name, lng, lat } of schools) {
      const { x, y } = pictureSpot([lng!, lat!]);
      expect(x, name).toBeGreaterThan(370);
      expect(x, name).toBeLessThan(PICTURE.width - 10);
      expect(y, name).toBeGreaterThan(200);
      expect(y, name).toBeLessThan(PICTURE.height - 30);
    }
  });

  it("leaves out the outline of 어청도, which would cross the words of a preview, and nothing else", () => {
    const gunsan = pictureOutline("52130"), left = clearOfWords(gunsan);
    expect(left).toHaveLength(gunsan.length - 1);
    expect(gunsan.find((ring) => !left.includes(ring))![0][0]).toBeLessThan(420);
    for (const code of ["52110", "52180", "52790", "52800"]) expect(clearOfWords(pictureOutline(code))).toEqual(pictureOutline(code));
  });

  it("knows where the lights are: they are brighter there than the land around", async () => {
    const { data, info } = await sharp(FILE).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const red = (x: number, y: number) => data[(Math.round(y) * info.width + Math.round(x)) * info.channels];
    // Two that stand clear of their neighbours: 군산금빛초 and 전주만성초.
    for (const id of ["B000026538", "B000025620"]) {
      const { name, lng, lat, students } = schools.find((school) => school.id === id)!;
      const { x, y, top } = pictureSpot([lng!, lat!], students!);
      const [px, py] = [x + (top.x - x) * 0.9, y + (top.y - y) * 0.9];
      for (const side of [-14, 14]) expect(red(px, py), name).toBeGreaterThan(red(px + side, py) + 60);
    }
  });

  it("draws the border of a 시군 around its schools", () => {
    const rings = pictureOutline("52110");
    expect(rings).toHaveLength(1);
    const xs = rings[0].map(([x]) => x), ys = rings[0].map(([, y]) => y);
    for (const { name, lng, lat } of schools.filter(({ regionCode }) => regionCode === "52110")) {
      const { x, y } = pictureSpot([lng!, lat!]);
      expect(x, name).toBeGreaterThan(Math.min(...xs));
      expect(x, name).toBeLessThan(Math.max(...xs));
      expect(y, name).toBeGreaterThan(Math.min(...ys));
      expect(y, name).toBeLessThan(Math.max(...ys));
    }
  });
});
