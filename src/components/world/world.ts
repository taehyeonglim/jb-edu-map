// Prototype: Jeonbuk as a slab of land with one light per student standing at each school.
// Drawn under deck.gl with deck.gl's own camera, so anything deck.gl draws on top lines up.
import * as THREE from "three/webgpu";
import {
  abs, attribute, cameraProjectionMatrix, cameraViewMatrix, clamp, dot, exp, float, fract, fwidth, interleavedGradientNoise,
  length, max, min, mix, normalize, pass, positionGeometry, positionWorld, pow, renderOutput, rtt, screenCoordinate, screenUV, select,
  smoothstep, sqrt, texture, uniform, varying, vec2, vec3, vec4,
} from "three/tsl";
import { bloom } from "three/addons/tsl/display/BloomNode.js";
import { PEAK_STUDENTS, pillarPixels, ramp, STREET_FROM, STREET_TO } from "./scale";

/** The parts of deck.gl's WebMercatorViewport this needs. */
export interface MapViewport {
  width: number;
  height: number;
  scale: number;
  zoom: number;
  viewMatrix: ArrayLike<number>;
  projectionMatrix: ArrayLike<number>;
}
export interface WorldAssets {
  origin: [number, number];
  scale: number;
  relief: { x0: number; x1: number; y0: number; y1: number };
  outline: number[][];
  lines: number[][];
  tops: { code: string; v: number[]; idx: number[] }[];
}
export interface WorldSchool { lng: number; lat: number; students: number }

const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
/** deck.gl common space: 512 units around the globe, y grows north. */
export const project = (lng: number, lat: number): [number, number] => [
  ((lng + 180) / 360) * 512,
  (512 * (Math.PI + Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)))) / (2 * Math.PI),
];

/** Copies deck.gl's camera, moved to a nearby origin so 32-bit positions stay exact. */
export function syncCamera(camera: THREE.Camera, viewport: MapViewport, origin: readonly [number, number], zeroToOne: boolean) {
  const p = camera.projectionMatrix.fromArray(viewport.projectionMatrix as number[]).elements;
  const near = p[14] / (p[10] - 1);
  const far = (p[14] / (p[10] + 1)) * 1.8; // the slab reaches below deck.gl's ground plane
  p[10] = zeroToOne ? far / (near - far) : (far + near) / (near - far);
  p[14] = zeroToOne ? (near * far) / (near - far) : (2 * near * far) / (near - far);
  camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
  const v = Array.from(viewport.viewMatrix);
  for (let row = 0; row < 4; row++) v[12 + row] += v[row] * origin[0] + v[4 + row] * origin[1];
  camera.matrixWorldInverse.fromArray(v);
  camera.matrixWorld.copy(camera.matrixWorldInverse).invert();
}

function quad() {
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  return geometry;
}

function lightMap(points: { x: number; y: number; n: number }[], box: { x: number; y: number; w: number; h: number }) {
  const W = 384, H = 256, values = new Float32Array(W * H);
  for (const [sigma, weight] of [[0.017, 1], [0.06, 0.2]] as const) {
    const s = (sigma / box.w) * W, reach = Math.ceil(s * 3.2);
    for (const { x, y, n } of points) {
      const cx = ((x - box.x) / box.w) * W - 0.5, cy = ((y - box.y) / box.h) * H - 0.5;
      for (let j = Math.max(0, Math.floor(cy - reach)); j <= Math.min(H - 1, cy + reach); j++)
        for (let i = Math.max(0, Math.floor(cx - reach)); i <= Math.min(W - 1, cx + reach); i++)
          values[j * W + i] += (n / 1000) * weight * Math.exp(-((i - cx) ** 2 + (j - cy) ** 2) / (2 * s * s));
    }
  }
  const half = new Uint16Array(W * H);
  for (let i = 0; i < half.length; i++) half[i] = THREE.DataUtils.toHalfFloat(values[i]);
  const map = new THREE.DataTexture(half, W, H, THREE.RedFormat, THREE.HalfFloatType);
  map.minFilter = map.magFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return { map, texel: [1 / W, 1 / H] as const };
}

export interface World {
  backend: "webgpu" | "webgl2";
  lights: number;
  resize(width: number, height: number, pixelRatio: number): void;
  /** `arrival` runs 0..1 while the lights fall into place. */
  render(viewport: MapViewport, arrival?: number, roads?: boolean): void;
  /** Resolves once the GPU has finished what was drawn so far, first-use shader compilation included. */
  settled(): Promise<void>;
  dispose(): void;
}

export async function createWorld(options: {
  canvas: HTMLCanvasElement; assets: WorldAssets; relief: THREE.Texture; edges: THREE.Texture;
  schools: readonly WorldSchool[]; peak: number; forceWebGL?: boolean; compact?: boolean;
}): Promise<World> {
  const { canvas, assets, relief, edges, schools, peak, forceWebGL = false, compact = false } = options;
  const renderer = new THREE.WebGPURenderer({ canvas, antialias: !compact, forceWebGL, alpha: false, powerPreference: "high-performance" });
  await renderer.init();
  renderer.frameAutoUpdate = false; // deck.gl decides when there is a frame
  const webgpu = (renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend === true;

  const camera = new THREE.PerspectiveCamera();
  camera.matrixAutoUpdate = camera.matrixWorldAutoUpdate = false;
  camera.updateProjectionMatrix = () => {};
  camera.coordinateSystem = renderer.coordinateSystem;

  const [ox, oy] = assets.origin;
  const box = { x: assets.relief.x0 - ox, y: assets.relief.y0 - oy, w: assets.relief.x1 - assets.relief.x0, h: assets.relief.y1 - assets.relief.y0 };
  const DEPTH = 0.082;
  const u = {
    pixel: uniform(1), pillar: uniform(0), spread: uniform(0), arrival: uniform(1),
    size: uniform(new THREE.Vector2(1, 1)), light: uniform(1), over: uniform(0), grain: uniform(1), contour: uniform(1),
  };

  // ---- shared shading
  const amber = vec3(1, 0.36, 0.055), cyan = vec3(0.09, 0.62, 0.78);
  const points = schools.map((s) => { const [x, y] = project(s.lng, s.lat); return { x: x - ox, y: y - oy, n: s.students }; });
  const pool = lightMap(points, box);
  const at = positionWorld.xy;
  const mapUv = at.sub(vec2(box.x, box.y)).div(vec2(box.w, box.h));
  const edge = min(min(mapUv.x, mapUv.x.oneMinus()), min(mapUv.y, mapUv.y.oneMinus()));
  const inside = smoothstep(0, 0.16, edge);
  const ground = texture(relief, mapUv);
  const slope = ground.xy.mul(2).sub(1);
  const up = sqrt(max(0, float(1).sub(dot(slope, slope))));
  const altitude = max(0, ground.z.sub(32 / 255)).mul(255 / 223);
  const key = normalize(vec3(-0.62, 0.6, 0.5));
  const lambert = max(0, slope.x.mul(key.x).add(slope.y.mul(key.y)).add(up.mul(key.z)));
  const rim = max(0, slope.x.mul(0.7).sub(slope.y.mul(0.72))).mul(0.8);
  const contour = (every: number, strength: number) => {
    const v = altitude.mul(1600 / every);
    const near = abs(fract(v.sub(0.5)).sub(0.5)).div(max(fwidth(v), 0.0001));
    return clamp(near.oneMinus(), 0, 1).mul(strength).mul(u.contour).mul(smoothstep(0.004, 0.03, altitude)).mul(smoothstep(0.05, 0.22, length(slope))).mul(smoothstep(0.55, 0.12, fwidth(v)));
  };
  const lamp = (dx: number, dy: number) => texture(pool.map, mapUv.add(vec2(dx * pool.texel[0], dy * pool.texel[1]))).r;
  const glowHere = lamp(0, 0);
  const toward = vec2(lamp(1.5, 0).sub(lamp(-1.5, 0)), lamp(0, 1.5).sub(lamp(0, -1.5)));
  const facing = dot(slope, toward.div(length(toward).add(0.004)));
  const warmth = float(1).sub(exp(glowHere.mul(-0.95)));
  const rings = texture(edges, mapUv);

  const groundScene = new THREE.Scene(), glowScene = new THREE.Scene();
  const add = (scene: THREE.Scene, geometry: THREE.BufferGeometry, material: THREE.Material, order = 0) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false; mesh.matrixAutoUpdate = false; mesh.renderOrder = order; scene.add(mesh);
    return mesh;
  };

  // ---- sea and the neighbours, one level below
  {
    const plane = new THREE.PlaneGeometry(24, 20); plane.translate(0, 0, -DEPTH);
    const land = smoothstep(0.04, 0.11, ground.z).mul(inside);
    const cell = at.mul(16);
    const line = (v: typeof cell.x) => clamp(abs(fract(v.sub(0.5)).sub(0.5)).div(fwidth(v)).oneMinus(), 0, 1);
    const grid = max(line(cell.x), line(cell.y));
    const fade = smoothstep(2.9, 0.5, length(at.sub(vec2(0.0, -0.05)).mul(vec2(0.82, 1.15))));
    const water = mix(vec3(0.0011, 0.0035, 0.0078), vec3(0.0032, 0.0135, 0.0245), fade);
    const shore = rings.y.mul(0.5).add(rings.z.mul(0.22)).mul(inside);
    const sea = water.add(cyan.mul(grid).mul(0.03).mul(fade)).add(cyan.mul(pow(shore, 1.35)).mul(0.62));
    const far = vec3(0.0042, 0.0125, 0.0195).mul(lambert.mul(1.5).add(0.32)).add(cyan.mul(contour(200, 0.03))).mul(mix(0.35, 1, fade)).add(cyan.mul(pow(shore, 1.5)).mul(0.36));
    const material = new THREE.NodeMaterial();
    material.fragmentNode = vec4(mix(sea, far, land), 1);
    add(groundScene, plane, material);
  }

  // ---- the province: top faces and glowing walls
  {
    const positions: number[] = [], index: number[] = [], tint: number[] = [];
    assets.tops.forEach((region, k) => {
      const base = positions.length / 3;
      for (let i = 0; i < region.v.length; i += 2) { positions.push(region.v[i] * assets.scale, region.v[i + 1] * assets.scale, 0); tint.push(((k * 7) % 14) / 13); }
      for (const i of region.idx) index.push(base + i);
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute("tint", new THREE.Float32BufferAttribute(tint, 1));
    geometry.setIndex(index);
    const base = mix(vec3(0.006, 0.026, 0.042), vec3(0.018, 0.088, 0.118), smoothstep(0, 0.5, altitude)).mul(float(attribute("tint", "float")).mul(0.24).add(0.9));
    const lit = base.mul(pow(lambert, 1.5).mul(2.6).add(0.12)).add(cyan.mul(pow(rim, 1.5)).mul(0.22));
    const warm = amber.mul(warmth).mul(clamp(facing.mul(2.3).add(up.mul(0.24)).add(lambert.mul(0.1)), 0.03, 1.8)).mul(0.3).mul(u.light);
    const material = new THREE.NodeMaterial();
    material.side = THREE.DoubleSide;
    material.fragmentNode = vec4(lit.add(cyan.mul(contour(100, 0.11))).add(cyan.mul(pow(rings.x, 1.4)).mul(0.13)).add(warm), 1);
    add(groundScene, geometry, material);

    const wall: number[] = [], drop: number[] = [], wallIndex: number[] = [];
    for (const ring of assets.outline) for (let i = 0; i + 3 < ring.length; i += 2) {
      const [ax, ay, bx, by] = [ring[i], ring[i + 1], ring[i + 2], ring[i + 3]].map((v) => v * assets.scale);
      const face = Math.abs(bx - ax) / (Math.hypot(bx - ax, by - ay) || 1), n = wall.length / 3;
      wall.push(ax, ay, 0, bx, by, 0, bx, by, -DEPTH, ax, ay, -DEPTH);
      drop.push(0, face, 0, face, 1, face, 1, face);
      wallIndex.push(n, n + 1, n + 2, n, n + 2, n + 3);
    }
    const sides = new THREE.BufferGeometry();
    sides.setAttribute("position", new THREE.Float32BufferAttribute(wall, 3));
    sides.setAttribute("drop", new THREE.Float32BufferAttribute(drop, 2));
    sides.setIndex(wallIndex);
    const d = attribute("drop", "vec2") as unknown as ReturnType<typeof vec2>;
    const strata = clamp(abs(fract(d.x.mul(4).sub(0.5)).sub(0.5)).div(fwidth(d.x.mul(4))).oneMinus(), 0, 1).mul(0.24);
    const wallMaterial = new THREE.NodeMaterial();
    wallMaterial.side = THREE.DoubleSide;
    wallMaterial.fragmentNode = vec4(cyan.mul(pow(d.x.oneMinus(), 2.2).mul(0.62).add(0.045).add(strata.mul(d.x.oneMinus().mul(0.8).add(0.2)))).mul(d.y.mul(0.55).add(0.45)), 1);
    add(groundScene, sides, wallMaterial);
  }

  // ---- lines of constant pixel width
  const toClip = (p: ReturnType<typeof vec3>) => cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(p, 1)));
  const strokes = (paths: number[][], width: number, tone: THREE.Node<"vec3">, order: number) => {
    const segments: number[] = [];
    for (const path of paths) for (let i = 0; i + 3 < path.length; i += 2) segments.push(path[i] * assets.scale, path[i + 1] * assets.scale, path[i + 2] * assets.scale, path[i + 3] * assets.scale);
    const geometry = quad();
    geometry.setAttribute("ends", new THREE.InstancedBufferAttribute(new Float32Array(segments), 4));
    geometry.instanceCount = segments.length / 4;
    const ends = attribute("ends", "vec4") as unknown as ReturnType<typeof vec4>;
    const a = toClip(vec3(ends.xy, 0)).toVar(), b = toClip(vec3(ends.zw, 0)).toVar();
    const NEAR = 0.02;
    const cut = (p: typeof a, q: typeof a) => select(p.w.lessThan(NEAR), mix(p, q, clamp(float(NEAR).sub(p.w).div(q.w.sub(p.w)), 0, 1)), p);
    const ca = cut(a, b), cb = cut(b, a);
    const half = u.size.mul(0.5);
    const sa = ca.xy.div(ca.w).mul(half), sb = cb.xy.div(cb.w).mul(half);
    const span = sb.sub(sa), run = max(length(span), 0.0001), dir = span.div(run), normal = vec2(dir.y.negate(), dir.x);
    const reach = width / 2 + 1;
    const along = positionGeometry.x.mul(0.5).add(0.5);
    const spot = mix(sa, sb, along).add(dir.mul(positionGeometry.x).mul(reach)).add(normal.mul(positionGeometry.y).mul(reach));
    const behind = max(a.w, b.w).lessThan(NEAR);
    const material = new THREE.NodeMaterial();
    material.vertexNode = select(behind, vec4(2, 2, 2, 1), vec4(spot.div(half), 0, 1));
    const place = varying(vec3(along.mul(run).add(positionGeometry.x.mul(reach)), positionGeometry.y.mul(reach), run));
    const distance = length(vec2(place.x.sub(clamp(place.x, 0, place.z)), place.y));
    material.fragmentNode = vec4(tone.mul(smoothstep(width / 2 + 0.6, width / 2 - 0.6, distance)).mul(u.over.oneMinus()), 1);
    material.transparent = true; material.depthTest = material.depthWrite = false;
    material.blending = THREE.CustomBlending; material.blendEquation = THREE.MaxEquation;
    material.blendSrc = material.blendDst = material.blendSrcAlpha = material.blendDstAlpha = THREE.OneFactor;
    add(glowScene, geometry, material, order);
  };
  strokes(assets.lines, 1, vec3(0.03, 0.2, 0.26), 0);
  strokes(assets.outline, 1.8, vec3(0.16, 0.82, 0.98), 1);

  // ---- one soft beam per school, then one light per student
  const additive = (material: THREE.NodeMaterial) => {
    material.transparent = true; material.depthTest = material.depthWrite = false; material.blending = THREE.AdditiveBlending;
    return material;
  };
  {
    // A school without students gets no light at all.
    const lit = points.filter((p) => p.n > 0), geometry = quad(), foot = new Float32Array(lit.length * 3);
    lit.forEach((p, i) => foot.set([p.x, p.y, p.n / peak], i * 3));
    geometry.setAttribute("foot", new THREE.InstancedBufferAttribute(foot, 3));
    geometry.instanceCount = lit.length;
    const f = attribute("foot", "vec3") as unknown as ReturnType<typeof vec3>;
    const t = positionGeometry.y.mul(0.5).add(0.5);
    const clip = toClip(vec3(f.xy, t.mul(f.z).mul(u.pillar).mul(u.arrival))).toVar();
    const width = f.z.mul(3.5).add(2.6), end = positionGeometry.y.mul(3);
    const material = additive(new THREE.NodeMaterial());
    material.vertexNode = vec4(clip.xy.add(vec2(positionGeometry.x.mul(width), end).div(u.size).mul(2).mul(clip.w)), clip.zw);
    const v = varying(vec3(positionGeometry.x, t, f.z));
    const across = exp(v.x.mul(v.x).mul(-4.5));
    material.fragmentNode = vec4(amber.mul(across).mul(mix(0.3, 0.16, v.y)).mul(smoothstep(0, 0.03, v.y)).mul(smoothstep(1, 0.93, v.y)).mul(u.light).mul(u.arrival), 1);
    add(glowScene, geometry, material, 2);
  }
  const total = points.reduce((sum, p) => sum + p.n, 0);
  {
    const geometry = quad(), home = new Float32Array(total * 2), spark = new Float32Array(total * 4);
    let k = 0, seed = 1;
    const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (const p of points) for (let i = 0; i < p.n; i++, k++) {
      const angle = i * GOLDEN_ANGLE, radius = Math.sqrt((i * 0.61803398875) % 1);
      home.set([p.x, p.y], k * 2);
      spark.set([(i + 0.5) / peak, Math.cos(angle) * radius, Math.sin(angle) * radius, random()], k * 4);
    }
    geometry.setAttribute("home", new THREE.InstancedBufferAttribute(home, 2));
    geometry.setAttribute("spark", new THREE.InstancedBufferAttribute(spark, 4));
    geometry.instanceCount = total;
    const h = attribute("home", "vec2") as unknown as ReturnType<typeof vec2>;
    const s = attribute("spark", "vec4") as unknown as ReturnType<typeof vec4>;
    const wait = s.w.mul(0.45).add(s.x.mul(0.25));
    const p = clamp(u.arrival.sub(wait).div(0.3), 0, 1), landed = float(1).sub(pow(p.oneMinus(), 3));
    const z = s.x.add(landed.oneMinus().mul(1.5)).mul(u.pillar);
    const clip = toClip(vec3(h.add(s.yz.mul(u.spread)), z)).toVar();
    const rare = pow(fract(s.w.mul(97.13)), 14);
    const size = float(compact ? 0.95 : 1.05).add(rare.mul(1.6)).mul(u.grain);
    const material = additive(new THREE.NodeMaterial());
    material.vertexNode = vec4(clip.xy.add(positionGeometry.xy.mul(size).div(u.size).mul(2).mul(clip.w)), clip.zw);
    const v = varying(vec4(positionGeometry.xy, fract(s.w.mul(13.7)), rare)), seen = varying(smoothstep(0, 0.25, p));
    const body = exp(dot(v.xy, v.xy).mul(-3.2));
    const tone = mix(vec3(1, 0.27, 0.025), vec3(1, 0.5, 0.11), v.z);
    material.fragmentNode = vec4(tone.mul(v.z.mul(0.5).add(0.3)).add(vec3(1, 0.72, 0.36).mul(v.w).mul(2.6)).mul(body).mul(0.42).mul(seen).mul(u.light), 1);
    add(glowScene, geometry, material, 3);
  }

  // ---- compose: glow only from lines and lights, never from labels or land
  const land = pass(groundScene, camera), stacked = pass(glowScene, camera, { samples: 0 });
  // Thousands of lights share a pixel in the cities. Compress by the brightest channel so they
  // stay amber, and let only the densest cores turn white.
  const peakOf = max(max(stacked.r, stacked.g), stacked.b);
  const held = float(1).sub(exp(peakOf.mul(-0.62)));
  const glowColor = mix(stacked.rgb.div(max(peakOf, 0.0001)), vec3(1, 0.8, 0.5), smoothstep(1.6, 9, peakOf).mul(0.6)).mul(held);
  const glow = rtt(vec4(glowColor, 1));
  const halo = bloom(glow as never, 0.36, 0.55, 0);
  const pipeline = new THREE.RenderPipeline(renderer);
  pipeline.outputColorTransform = false;
  const away = screenUV.sub(0.5).mul(vec2(1.05, 1.0));
  const vignette = smoothstep(1.15, 0.3, length(away).mul(1.45)).mul(0.45).add(0.55);
  const sum = land.rgb.mul(u.over.oneMinus()).add(glow.rgb).add(halo.rgb).mul(mix(vignette, 1, u.over));
  const mapped = float(1).sub(exp(sum.mul(-1.5)));
  const encoded = renderOutput(vec4(mapped, 1), THREE.NoToneMapping, THREE.SRGBColorSpace) as unknown as ReturnType<typeof vec4>;
  pipeline.outputNode = vec4(encoded.rgb.add(interleavedGradientNoise(screenCoordinate.xy).sub(0.5).div(255)), 1);

  return {
    backend: webgpu ? "webgpu" : "webgl2",
    lights: total,
    resize(width, height, pixelRatio) { renderer.setPixelRatio(pixelRatio); renderer.setSize(width, height, false); },
    render(viewport, arrival = 1, roads = true) {
      const over = roads ? ramp(STREET_FROM, STREET_TO, viewport.zoom) : 0;
      syncCamera(camera, viewport, assets.origin, webgpu);
      u.pixel.value = 1 / viewport.scale;
      u.pillar.value = pillarPixels(viewport.zoom) / viewport.scale;
      u.spread.value = (1.7 + 5.3 * ramp(8.5, 12, viewport.zoom) + 9 * ramp(12.5, 16.5, viewport.zoom)) / viewport.scale;
      u.grain.value = 1 + 0.9 * ramp(12.5, 16.5, viewport.zoom);
      u.contour.value = 1 - ramp(9.2, 10.2, viewport.zoom); // 6 m height steps look ragged up close
      u.over.value = over;
      groundScene.visible = over < 1;
      u.size.value.set(viewport.width, viewport.height);
      u.arrival.value = arrival;
      renderer.updateFrame();
      pipeline.render();
    },
    async settled() {
      const { device, gl } = renderer.backend as unknown as { device?: { queue: { onSubmittedWorkDone(): Promise<unknown> } }; gl?: WebGL2RenderingContext };
      if (device) return void (await device.queue.onSubmittedWorkDone());
      const sync = gl?.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      if (!gl || !sync) return;
      gl.flush();
      while (gl.clientWaitSync(sync, 0, 0) === gl.TIMEOUT_EXPIRED) await new Promise(requestAnimationFrame);
      gl.deleteSync(sync);
    },
    dispose() { pipeline.dispose(); renderer.dispose(); },
  };
}

export async function loadWorld(options: { canvas: HTMLCanvasElement; schools: readonly WorldSchool[]; compact?: boolean; forceWebGL?: boolean }) {
  const load = async (url: string) => {
    const map = await new THREE.TextureLoader().loadAsync(url);
    map.colorSpace = THREE.NoColorSpace; map.generateMipmaps = true; map.minFilter = THREE.LinearMipmapLinearFilter; map.anisotropy = 8;
    return map;
  };
  const [assets, relief, edges] = await Promise.all([
    fetch("/world/world.json").then((r) => r.json() as Promise<WorldAssets>), load("/world/relief.webp"), load("/world/edges.jpg"),
  ]);
  return createWorld({ ...options, assets, relief, edges, peak: PEAK_STUDENTS });
}
