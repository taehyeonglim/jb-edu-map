import { describe, expect, it } from "vitest";

import { lightBlocks, lightColumns, sizeDots } from "@/lib/sheet/charts";

const BOX = { width: 100, height: 260 };

describe("lightColumns", () => {
  it("lights one light per pupil and keeps the ones that have gone out since the first survey", () => {
    const { unit, columns } = lightColumns([217, 260, 270, 257, 200], BOX);
    expect(unit).toBe(1);
    expect(columns).toEqual([{ lit: 217, out: 0 }, { lit: 260, out: 0 }, { lit: 270, out: 0 }, { lit: 257, out: 0 }, { lit: 200, out: 17 }]);
  });

  it("goes dark where a school has closed, and is empty where there was none yet", () => {
    expect(lightColumns([12, 14, 14, null, null], BOX).columns).toEqual([{ lit: 12, out: 0 }, { lit: 14, out: 0 }, { lit: 14, out: 0 }, { lit: 0, out: 12 }, { lit: 0, out: 12 }]);
    expect(lightColumns([null, null, 5, 4, 6], BOX).columns).toEqual([null, null, { lit: 5, out: 0 }, { lit: 4, out: 1 }, { lit: 6, out: 0 }]);
  });

  it("lets a light stand for more people when there are too many", () => {
    const { unit, columns } = lightColumns([80259, 78622, 76763, 74099, 70444], BOX);
    expect(unit).toBe(100);
    expect(columns[0]).toEqual({ lit: 803, out: 0 });
    expect(columns[4]).toEqual({ lit: 704, out: 99 });
    expect(lightColumns([2400, 2300], BOX).unit).toBe(10);
    // Never so many that somebody seems to be nobody.
    expect(lightColumns([80259, 3], BOX).columns[1]!.lit).toBe(1);
  });

  it.each([[[1]], [[6, 3]], [[60, 55]], [[1704, 1494]], [[80259, 70444]], [[0, 0]]])("fits %j into the box", (values) => {
    const { across, pitch, rows, columns } = lightColumns(values, BOX);
    expect(across * pitch).toBeCloseTo(BOX.width);
    expect(rows * pitch).toBeLessThanOrEqual(BOX.height * 1.1);
    expect(Math.max(...columns.map((column) => column!.lit + column!.out))).toBeLessThanOrEqual(across * rows);
    // Large enough to be a light, small enough to be one of many.
    expect(pitch).toBeGreaterThan(3);
    expect(pitch).toBeLessThanOrEqual(12.5);
  });
});

describe("lightBlocks", () => {
  /** Every place that the blocks cover, as `row:column`. */
  const places = (from: number, to: number, across: number) => lightBlocks(from, to, across).flatMap(({ x, y, w, h }) =>
    Array.from({ length: w * h }, (_, i) => `${y + Math.floor(i / w)}:${x + (i % w)}`)).sort();

  it.each([[0, 0], [0, 3], [0, 10], [0, 27], [4, 9], [4, 10], [7, 33], [10, 20], [13, 14], [13, 47]])("covers the places from %i to %i once each", (from, to) => {
    const wanted = Array.from({ length: to - from }, (_, i) => `${Math.floor((from + i) / 10)}:${(from + i) % 10}`).sort();
    expect(places(from, to, 10)).toEqual(wanted);
    expect(lightBlocks(from, to, 10).length).toBeLessThanOrEqual(3);
  });
});

describe("sizeDots", () => {
  it("shows every school once, over its own size", () => {
    const sizes = [10, 12, 300, 305, 1538, 0];
    const { max, ticks, dots } = sizeDots(sizes, 40);
    expect(max).toBeGreaterThanOrEqual(1538);
    expect(ticks[0]).toBe(0);
    expect(ticks[ticks.length - 1]).toBeLessThanOrEqual(max);
    expect(dots).toHaveLength(sizes.length);
    dots.forEach(({ bin }, i) => {
      expect(bin).toBeGreaterThanOrEqual(0);
      expect(bin).toBeLessThan(40);
      expect(Math.abs((bin + 0.5) * (max / 40) - sizes[i])).toBeLessThanOrEqual(max / 40);
    });
    expect(new Set(dots.map(({ bin, level }) => `${bin}:${level}`)).size).toBe(sizes.length);
  });

  it("can show schools that are all empty", () => {
    expect(sizeDots([0, 0], 40).dots).toEqual([{ bin: 0, level: 0 }, { bin: 0, level: 1 }]);
  });
});
