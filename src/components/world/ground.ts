// The land: a slab with real terrain as shading only. Its top is perfectly flat, so nothing on it is lifted by a mountain.
import * as THREE from "three/webgpu";
import { abs, attribute, clamp, dot, exp, float, fract, fwidth, length, max, min, mix, normalize, positionWorld, pow, smoothstep, sqrt, texture, varying, vec2, vec3, vec4 } from "three/tsl";
import { attr, put, segments, strokes, type Float, type Stage, type Vec3 } from "./stage";

/** How far the slab reaches down, in common units. */
const DEPTH = 0.082;
const CYAN = [0.09, 0.62, 0.78] as const;

/** The value that comes out of the picture's tone curve as exactly this linear colour. */
export const beforeTone = (color: Vec3) => clamp(color, 0, 0.985).oneMinus().log().div(-1.5);

export function buildGround(stage: Stage, scene: THREE.Scene, glow: THREE.Scene, relief: THREE.Texture, edges: THREE.Texture, pool: THREE.Texture) {
  const { assets, box, u } = stage, cyan = vec3(...CYAN);
  const at = positionWorld.xy, uv = at.sub(vec2(box.x, box.y)).div(vec2(box.w, box.h));
  const inside = smoothstep(0, 0.16, min(min(uv.x, uv.x.oneMinus()), min(uv.y, uv.y.oneMinus())));

  // ---- light from the north-west, a cool rim from the other side
  const picture = texture(relief, uv), ground = picture.bias(u.coarse), slope = ground.xy.mul(2).sub(1);
  const up = sqrt(max(0, float(1).sub(dot(slope, slope))));
  const altitude = max(0, ground.z.sub(32 / 255)).mul(255 / 223);
  const key = normalize(vec3(-0.62, 0.6, 0.5));
  const lambert = mix(0.5, max(0, slope.x.mul(key.x).add(slope.y.mul(key.y)).add(up.mul(key.z))), u.detail);
  const rim = max(0, slope.x.mul(0.7).sub(slope.y.mul(0.72))).mul(0.8);
  const line = (v: Float) => clamp(abs(fract(v.sub(0.5)).sub(0.5)).div(max(fwidth(v), 0.0001)).oneMinus(), 0, 1);
  const contour = (every: number, strength: number) => {
    const v = altitude.mul(1600 / every);
    return line(v).mul(strength).mul(u.contour).mul(smoothstep(0.004, 0.03, altitude)).mul(smoothstep(0.05, 0.22, length(slope))).mul(smoothstep(0.55, 0.12, fwidth(v)));
  };
  const rings = texture(edges, uv), over = u.over.oneMinus();

  // ---- sea and the neighbours, one level below
  {
    const plane = new THREE.PlaneGeometry(24, 20);
    plane.translate(0, 0, -DEPTH);
    const cell = at.mul(16), grid = max(line(cell.x), line(cell.y));
    const fade = smoothstep(2.9, 0.5, length(at.sub(vec2(0, -0.05)).mul(vec2(0.82, 1.15))));
    const water = mix(vec3(0.0011, 0.0035, 0.0078), vec3(0.0032, 0.0135, 0.0245), fade);
    const shore = rings.y.mul(0.5).add(rings.z.mul(0.22)).mul(inside);
    const sea = water.add(cyan.mul(grid).mul(0.03).mul(fade)).add(cyan.mul(pow(shore, 1.35)).mul(0.62));
    const far = vec3(0.0042, 0.0125, 0.0195).mul(lambert.mul(1.5).add(0.32)).add(cyan.mul(contour(200, 0.03))).mul(mix(0.35, 1, fade)).add(cyan.mul(pow(shore, 1.5)).mul(0.36));
    const material = new THREE.NodeMaterial();
    material.fragmentNode = vec4(mix(sea, far, smoothstep(0.04, 0.11, ground.z).mul(inside)).mul(over), 1);
    put(scene, plane, material);
  }

  // ---- the province
  {
    const positions: number[] = [], index: number[] = [], region: number[] = [];
    assets.tops.forEach((top, k) => {
      const base = positions.length / 3;
      for (let i = 0; i < top.v.length; i += 2) { positions.push(top.v[i] * assets.scale, top.v[i + 1] * assets.scale, 0); region.push(k); }
      for (const i of top.idx) index.push(base + i);
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute("region", new THREE.Float32BufferAttribute(region, 1));
    geometry.setIndex(index);
    const which = attr("region", "float");
    const worn = varying(stage.region(which));
    // Neighbouring 시군 differ a little even without a value to show.
    const tint = varying(fract(which.mul(0.5385)));
    const bare = mix(vec3(0.006, 0.026, 0.042), vec3(0.018, 0.088, 0.118), smoothstep(0, 0.5, altitude)).mul(tint.mul(0.24).add(0.9))
      .mul(pow(lambert, 1.5).mul(2.6).add(0.12)).add(cyan.mul(pow(rim, 1.5)).mul(0.22)).add(cyan.mul(contour(100, 0.11))).add(cyan.mul(pow(rings.x, 1.4)).mul(0.13));
    // A value's colour must stay the one in the legend, so the terrain only shades it by a tenth.
    const shade = clamp(lambert.sub(0.5).mul(0.5).add(1), 0.88, 1.12);
    const plate = beforeTone(worn.rgb.mul(shade));

    // ---- what the lights cast on the land around them
    const texel = pool.image as { width: number; height: number };
    const lamp = (dx: number, dy: number) => texture(pool, uv.add(vec2(dx / texel.width, dy / texel.height)));
    const here = lamp(0, 0), toward = vec2(lamp(1.5, 0).a.sub(lamp(-1.5, 0).a), lamp(0, 1.5).a.sub(lamp(0, -1.5).a));
    const facing = dot(slope, toward.div(length(toward).add(0.004)));
    const warmth = float(1).sub(exp(here.a.mul(-0.95)));
    const cast = here.rgb.div(max(here.a, 0.0001)).mul(warmth).mul(clamp(facing.mul(2.3).add(up.mul(0.24)).add(lambert.mul(0.1)), 0.03, 1.8)).mul(0.3).mul(u.detail);

    const material = new THREE.NodeMaterial();
    material.side = THREE.DoubleSide;
    material.fragmentNode = vec4(mix(bare, plate, u.plate).mul(worn.w).add(cast).mul(over), 1);
    put(scene, geometry, material);
  }

  // ---- its walls, glowing at the upper edge
  {
    const wall: number[] = [], drop: number[] = [], index: number[] = [];
    for (const ring of assets.outline) for (let i = 0; i + 3 < ring.length; i += 2) {
      const [ax, ay, bx, by] = [ring[i], ring[i + 1], ring[i + 2], ring[i + 3]].map((v) => v * assets.scale);
      const face = Math.abs(bx - ax) / (Math.hypot(bx - ax, by - ay) || 1), n = wall.length / 3;
      wall.push(ax, ay, 0, bx, by, 0, bx, by, -DEPTH, ax, ay, -DEPTH);
      drop.push(0, face, 0, face, 1, face, 1, face);
      index.push(n, n + 1, n + 2, n, n + 2, n + 3);
    }
    const sides = new THREE.BufferGeometry();
    sides.setAttribute("position", new THREE.Float32BufferAttribute(wall, 3));
    sides.setAttribute("drop", new THREE.Float32BufferAttribute(drop, 2));
    sides.setIndex(index);
    const d = attribute("drop", "vec2");
    const strata = line(d.x.mul(4)).mul(0.24);
    const material = new THREE.NodeMaterial();
    material.side = THREE.DoubleSide;
    material.fragmentNode = vec4(cyan.mul(pow(d.x.oneMinus(), 2.2).mul(0.62).add(0.045).add(strata.mul(d.x.oneMinus().mul(0.8).add(0.2)))).mul(d.y.mul(0.55).add(0.45)).mul(over), 1);
    put(scene, sides, material);
  }

  // ---- borders
  strokes(stage, glow, segments(assets.lines, assets.scale), 1, vec3(0.03, 0.2, 0.26), 0);
  strokes(stage, glow, segments(assets.outline, assets.scale), 1.8, vec3(0.16, 0.82, 0.98), 1);
  const rims = assets.tops.map(({ v, rings }) => rings.map((end, i) => {
    const ring = v.slice((rings[i - 1] ?? 0) * 2, end * 2);
    return [...ring, ring[0], ring[1]];
  }));
  const most = Math.max(...rims.map((paths) => segments(paths, 1).length));
  const chosen = [vec3(0.3, 1.25, 1.4), vec3(0.75, 0.8, 1.9)].map((tone) => strokes(stage, glow, new Float32Array(most), 2.6, tone, 2));
  return {
    /** Puts another picture of the same land in place of the first. */
    repaint(next: THREE.Texture) { picture.value = next; },
    /** Bright borders around the chosen 시군 and the one it is compared with. */
    outline(codes: readonly (string | null)[]) {
      chosen.forEach(({ mesh, geometry, ends }, i) => {
        const k = assets.tops.findIndex((top) => top.code === codes[i]);
        mesh.visible = k >= 0;
        if (k < 0) return;
        const lines = segments(rims[k], assets.scale);
        (ends.array as Float32Array).set(lines);
        ends.needsUpdate = true;
        geometry.instanceCount = lines.length / 4;
      });
    },
  };
}
