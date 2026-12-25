// What the ground, the lights and the pillars share: numbers that change per frame, the table of places, and small helpers.
import * as THREE from "three/webgpu";
import {
  abs, attribute, cameraProjectionMatrix, cameraViewMatrix, clamp, float, int, ivec2, length, max, mix, positionGeometry,
  select, smoothstep, texture, uniform, uniformArray, varying, vec2, vec3, vec4,
} from "three/tsl";
import type { WorldAssets } from "./assets";
import { ROWS, type Places } from "./places";

export type Float = THREE.Node<"float">;
export type Vec2 = THREE.Node<"vec2">;
export type Vec3 = THREE.Node<"vec3">;
export type Vec4 = THREE.Node<"vec4">;
export const attr = <T extends "float" | "vec2" | "vec4">(name: string, type: T) => attribute<T>(name, type) as unknown as THREE.Node<T>;

export type Stage = ReturnType<typeof createStage>;

export function createStage(assets: WorldAssets, places: Places) {
  const table = texture(tableOf(places));
  /** Linear colour (rgb) and brightness (w) of each 시군, before and after. */
  const regionFrom = assets.tops.map(() => new THREE.Vector4(0, 0, 0, 1)), regionTo = regionFrom.map((v) => v.clone());
  const regions = [regionFrom, regionTo].map((values) => uniformArray(values, "vec4"));
  const u = {
    /** Viewport in CSS pixels. */
    size: uniform(new THREE.Vector2(1, 1)),
    /** Full pillar height and the radius of a swarm of lights, in common units. */
    pillar: uniform(0), spread: uniform(0),
    /** Progress of the running change, and the same with a soft end. */
    t: uniform(1), ease: uniform(1),
    /** Height share of one person, before and after. */
    personFrom: uniform(0), personTo: uniform(0),
    /** How far new lights fall, in full pillars. */
    drop: uniform(0),
    /** Size and brightness of one light. */
    grain: uniform(1), gain: uniform(1),
    /** Radius of a solid pillar in pixels. */
    girth: uniform(3),
    /** 0 over the land, 1 over the road map. */
    over: uniform(0),
    /** How much the land wears the colours of the 시군. */
    plate: uniform(0),
    /** 1 while colours stand for values, so nothing may tint them. */
    exact: uniform(0),
    /** Fine height lines, only from far away. */
    contour: uniform(1),
    /** Contrast of the terrain and of the light on it. Close by, both would only be large soft stains. */
    detail: uniform(1),
    /** 1 where the finer picture of the land has to look like the other one, 0 where it may show all it has. */
    coarse: uniform(0),
  };
  const { relief, origin } = assets;
  return {
    assets, u,
    /** The part of the land that pictures of it cover, measured from the origin. */
    box: { x: relief.x0 - origin[0], y: relief.y0 - origin[1], w: relief.x1 - relief.x0, h: relief.y1 - relief.y0 },
    regionFrom, regionTo,
    /** What a 시군 looks like in the middle of a change. */
    region: (k: Float) => mix(regions[0].element(int(k)) as unknown as Vec4, regions[1].element(int(k)) as unknown as Vec4, u.ease),
    /** One row of the place table. */
    row: (place: Float, row: number) => table.load(ivec2(int(place), int(row))),
    /** Hands the changed table to the graphics card; a table that has grown is a new array. */
    refresh() {
      if ((table.value as THREE.DataTexture).image.data === places.data) table.value.needsUpdate = true;
      else { table.value.dispose(); table.value = tableOf(places); }
    },
  };
}

function tableOf(places: Places) {
  const map = new THREE.DataTexture(places.data, places.columns, ROWS, THREE.RGBAFormat, THREE.FloatType);
  map.minFilter = map.magFilter = THREE.NearestFilter;
  map.generateMipmaps = false;
  map.needsUpdate = true;
  return map;
}

export const toClip = (p: Vec3) => cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(p, 1)));
/** Moves a point in clip space by a distance in CSS pixels. */
export const nudge = (clip: Vec4, pixels: Vec2, size: Vec2) => vec4(clip.xy.add(pixels.div(size).mul(2).mul(clip.w)), clip.zw);

export function quad() {
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  return geometry;
}

export function put(scene: THREE.Scene, geometry: THREE.BufferGeometry, material: THREE.Material, order = 0) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.matrixAutoUpdate = false;
  mesh.renderOrder = order;
  scene.add(mesh);
  return mesh;
}

/** Light adds up. */
export function additive(material: THREE.NodeMaterial) {
  material.transparent = true;
  material.depthTest = material.depthWrite = false;
  material.blending = THREE.CustomBlending;
  material.blendEquation = THREE.AddEquation;
  material.blendSrc = material.blendDst = material.blendSrcAlpha = material.blendDstAlpha = THREE.OneFactor;
  return material;
}

/** Straight lines of a constant width in pixels, `ends` holding x,y,x,y of each. Crossing lines do not add up. */
export function strokes(stage: Stage, scene: THREE.Scene, ends: Float32Array, width: number, tone: Vec3, order: number) {
  const geometry = quad();
  const attributeOfEnds = new THREE.InstancedBufferAttribute(ends, 4);
  geometry.setAttribute("ends", attributeOfEnds);
  geometry.instanceCount = ends.length / 4;
  const line = attr("ends", "vec4"), { size, over } = stage.u;
  const a = toClip(vec3(line.xy, 0)).toVar(), b = toClip(vec3(line.zw, 0)).toVar();
  // A line may start behind the camera; cut it at the near side or it would flip.
  const NEAR = 0.02;
  const cut = (p: typeof a, q: typeof a) => select(p.w.lessThan(NEAR), mix(p, q, clamp(float(NEAR).sub(p.w).div(q.w.sub(p.w)), 0, 1)), p);
  const ca = cut(a, b), cb = cut(b, a), half = size.mul(0.5);
  const sa = ca.xy.div(ca.w).mul(half), sb = cb.xy.div(cb.w).mul(half);
  const span = sb.sub(sa), run = max(length(span), 0.0001), dir = span.div(run), normal = vec2(dir.y.negate(), dir.x);
  const reach = width / 2 + 1, along = positionGeometry.x.mul(0.5).add(0.5);
  const spot = mix(sa, sb, along).add(dir.mul(positionGeometry.x).mul(reach)).add(normal.mul(positionGeometry.y).mul(reach));
  const material = new THREE.NodeMaterial();
  material.vertexNode = select(max(a.w, b.w).lessThan(NEAR), vec4(2, 2, 2, 1), vec4(spot.div(half), 0, 1));
  const place = varying(vec3(along.mul(run).add(positionGeometry.x.mul(reach)), positionGeometry.y.mul(reach), run));
  const distance = length(vec2(place.x.sub(clamp(place.x, 0, place.z)), abs(place.y)));
  material.fragmentNode = vec4(tone.mul(smoothstep(width / 2 + 0.6, width / 2 - 0.6, distance)).mul(over.oneMinus()), 1);
  additive(material).blendEquation = THREE.MaxEquation;
  return { mesh: put(scene, geometry, material, order), geometry, ends: attributeOfEnds };
}

/** x,y,x,y of every line along a path. */
export function segments(paths: readonly (readonly number[])[], scale: number): Float32Array {
  return Float32Array.from(paths.flatMap((path) => Array.from({ length: Math.max(0, path.length / 2 - 1) }, (_, i) => path.slice(i * 2, i * 2 + 4)).flat()), (v) => v * scale);
}
