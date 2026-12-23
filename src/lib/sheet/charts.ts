/** Geometry of the drawings on the pages, in the units of their own box. Pure numbers. */
import { scaleLinear } from "d3-scale";

/** Lights further apart than this look scattered; closer than this they run into each other. */
const PITCH = { max: 12.5, min: 3.5 };
const UNITS = [1, 10, 100, 1000];

export interface LightColumns {
  /** How many pupils one light stands for. */
  unit: number;
  /** Lights side by side in a column, and the distance between two. */
  across: number;
  pitch: number;
  rows: number;
  /** Per survey the lights that are on, and those that have gone out since the first. Null before the school was there. */
  columns: ({ lit: number; out: number } | null)[];
}

/** One light per pupil, as on the map, stacked into a column per survey. All columns share one scale. */
export function lightColumns(values: readonly (number | null)[], { width, height }: { width: number; height: number }): LightColumns {
  const most = Math.max(1, ...values.map((value) => value ?? 0));
  const unit = UNITS.find((size) => Math.sqrt((width * height * size) / most) >= PITCH.min) ?? UNITS[UNITS.length - 1];
  const lights = (value: number) => (value > 0 ? Math.max(1, Math.round(value / unit)) : 0);
  const across = Math.ceil(width / Math.min(PITCH.max, Math.sqrt((width * height) / lights(most))));
  const first = values.findIndex((value) => value !== null);
  return {
    unit, across,
    pitch: width / across,
    rows: Math.ceil(lights(most) / across),
    columns: values.map((value, i) => {
      if (first < 0 || i < first) return null;
      const lit = lights(value ?? 0);
      return { lit, out: Math.max(0, lights(values[first]!) - lit) };
    }),
  };
}

/** The places `from`..`to` of a grid that is `across` wide and filled row by row, as at most three rectangles. */
export function lightBlocks(from: number, to: number, across: number): { x: number; y: number; w: number; h: number }[] {
  const blocks = [];
  let at = from;
  while (at < to) {
    const x = at % across, y = Math.floor(at / across);
    const h = x === 0 ? Math.max(1, Math.floor((to - at) / across)) : 1;
    const w = Math.min(across - x, to - at);
    blocks.push({ x, y, w, h });
    at += w * h;
  }
  return blocks;
}

/** A dot per school over its size, stacked where schools are alike. */
export function sizeDots(sizes: readonly number[], bins: number): { max: number; ticks: number[]; dots: { bin: number; level: number }[] } {
  const max = Math.max(10, ...sizes), filled = new Map<number, number>();
  return {
    max,
    ticks: scaleLinear().domain([0, max]).ticks(4),
    dots: sizes.map((size) => {
      const bin = Math.min(bins - 1, Math.floor((size / max) * bins)), level = filled.get(bin) ?? 0;
      filled.set(bin, level + 1);
      return { bin, level };
    }),
  };
}
