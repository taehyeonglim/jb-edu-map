import { toCommon } from "@/lib/geo/mercator";
import type { MetricColor } from "@/lib/mapMetrics";
import type { WorldMarks } from "./marks";

/**
 * Rows of the table the shaders read, four numbers per place:
 *   place       x, y, lights before, lights after
 *   pillar      height before, height after, brightness before, brightness after
 *   the rest    linear colours before and after, for lights and for pillars
 */
export const ROW = { place: 0, pillar: 1, lightFrom: 2, lightTo: 3, pillarFrom: 4, pillarTo: 5 } as const;
export const ROWS = 6;

/** Brightness of what stands outside the chosen 시군, and of a chosen school. */
export const FAINT = 0.22, CHOSEN = 1.9;

export const linear = (color: MetricColor) => color.slice(0, 3).map((byte) => {
  const c = byte / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
});

const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/**
 * Everything the graphics card needs to know about the schools, without
 * knowing about the graphics card. A light is a pair (place, order): it is lit
 * while its order is below the number of people at that place. So a new year
 * only rewrites the small table, and the lights that stay do not move.
 */
export class Places {
  data: Float32Array;
  /** (place, order) of every light that has ever been needed. */
  lights: Float32Array;
  used = 0;
  /** Places from north to south: the order in which pillars cover each other. */
  northFirst: Float32Array;
  count = 0;
  private readonly at = new Map<string, number>();
  private readonly room: number[] = [];

  constructor(private readonly origin: readonly [number, number], public columns = 1024, lights = 240_000) {
    this.data = new Float32Array(columns * ROWS * 4);
    this.northFirst = new Float32Array(columns);
    this.lights = new Float32Array(lights * 2);
  }

  read(place: number, row: number): number[] {
    const i = (row * this.columns + place) * 4;
    return Array.from(this.data.subarray(i, i + 4));
  }

  /**
   * Starts a change towards `marks`. `progress` says how far the running
   * change got: 1 when it was over. Returns how many lights there will be.
   */
  aim(marks: WorldMarks, progress: number): number {
    const wanted = new Map(marks.schools.map((school) => [school.key, school]));
    for (const { key, lng, lat } of marks.schools) if (!this.at.has(key)) this.add(key, lng, lat);
    const anyChosen = marks.schools.some((school) => school.chosen);
    let lit = 0;
    for (const [key, place] of this.at) {
      const school = wanted.get(key);
      const lights = school && marks.kind === "lights" ? Math.round(school.value) : 0;
      const height = school && marks.kind === "pillars" ? Math.min(1, school.value / marks.peak) * marks.reach : 0;
      const brightness = !school ? null : school.faint ? FAINT : school.chosen ? CHOSEN : anyChosen ? 0.8 : 1;
      const color = school ? linear(school.color) : null;
      const at = (row: number) => (row * this.columns + place) * 4;

      const p = at(ROW.place), q = at(ROW.pillar), d = this.data;
      const lightsNow = Math.round(mix(d[p + 2], d[p + 3], progress)), heightNow = mix(d[q], d[q + 1], progress);
      const dark = lightsNow === 0 && heightNow === 0;
      d.set([lightsNow, lights], p + 2);
      const brightnessNow = dark ? brightness ?? 1 : mix(d[q + 2], d[q + 3], progress);
      d.set([heightNow, height, brightnessNow, brightness ?? brightnessNow], q);
      for (const [from, to, before, after] of [[ROW.lightFrom, ROW.lightTo, lightsNow, lights], [ROW.pillarFrom, ROW.pillarTo, heightNow, height]] as const)
        for (let c = 0; c < 3; c++) {
          const now = before === 0 && color ? color[c] : mix(d[at(from) + c], d[at(to) + c], progress);
          d[at(from) + c] = now;
          d[at(to) + c] = after === 0 || !color ? now : color[c];
        }

      for (; this.room[place] < lights; this.room[place]++) {
        if (this.used * 2 === this.lights.length) this.lights = grown(this.lights, this.lights.length * 2);
        this.lights.set([place, this.room[place]], this.used++ * 2);
      }
      lit += lights;
    }
    return lit;
  }

  /** Puts everything out at once, so that the next state arrives out of the dark like the first one did. */
  darken() {
    for (let place = 0; place < this.count; place++) {
      const p = (ROW.place * this.columns + place) * 4, q = (ROW.pillar * this.columns + place) * 4;
      this.data.fill(0, p + 2, p + 4);
      this.data.fill(0, q, q + 2);
    }
  }

  private add(key: string, lng: number, lat: number) {
    if (this.count === this.columns) this.widen();
    const place = this.count++, [x, y] = toCommon(lng, lat);
    this.at.set(key, place);
    this.room.push(0);
    this.data.set([x - this.origin[0], y - this.origin[1]], place * 4);
    const north = (i: number) => this.data[i * 4 + 1];
    this.northFirst.set(Array.from({ length: this.count }, (_, i) => i).sort((a, b) => north(b) - north(a)));
  }

  private widen() {
    const old = this.data, before = this.columns;
    this.columns *= 2;
    this.data = new Float32Array(this.columns * ROWS * 4);
    for (let row = 0; row < ROWS; row++) this.data.set(old.subarray(row * before * 4, (row + 1) * before * 4), row * this.columns * 4);
    this.northFirst = grown(this.northFirst, this.columns);
  }
}

/** Corners of the triangle that draws one light. */
export const CORNERS = 3;

/** Copies lights `from` up to `to` into the list of corners, where every corner names its light: (place, order) three times over. */
export function toCorners(lights: Float32Array, from: number, to: number, corners: Float32Array) {
  for (let light = from; light < to; light++) {
    const place = lights[light * 2], order = lights[light * 2 + 1];
    for (let i = light * CORNERS * 2, end = i + CORNERS * 2; i < end; i += 2) { corners[i] = place; corners[i + 1] = order; }
  }
}

function grown(values: Float32Array, length: number): Float32Array {
  const larger = new Float32Array(length);
  larger.set(values);
  return larger;
}
