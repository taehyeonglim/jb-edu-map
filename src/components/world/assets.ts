/** What public/world/world.json holds. No three.js import: the data pipeline writes this file. */
export interface WorldAssets {
  /** The point (in deck.gl common units) that every coordinate below is measured from. */
  origin: [number, number];
  /** Stored coordinates are whole numbers; multiply by this to get common units. */
  scale: number;
  /** The common-space box that relief.webp and edges.jpg cover. */
  relief: { x0: number; x1: number; y0: number; y1: number };
  /** The province's own border, as closed rings of x,y,x,y… */
  outline: number[][];
  /** Borders between two 시군. */
  lines: number[][];
  /** Each 시군 as triangles. `rings` holds the vertex count at the end of each ring. */
  tops: { code: string; v: number[]; idx: number[]; rings: number[] }[];
  /** Where a name stands clear of the pillars, as longitude and latitude. */
  labels: Record<string, [number, number]>;
}
