// The city scene: Jeonbuk as a slab of land with the schools standing on it as lights or pillars.
// Drawn under deck.gl with deck.gl's own camera, so anything deck.gl draws on top lines up.
import * as THREE from "three/webgpu";
import { exp, float, interleavedGradientNoise, length, max, mix, pass, pow, renderOutput, rtt, screenCoordinate, screenUV, smoothstep, vec2, vec3, vec4 } from "three/tsl";
import { bloom } from "three/addons/tsl/display/BloomNode.js";
import type { WorldAssets } from "./assets";
import { cameraMatrices, type MapViewport } from "./cameraSync";
import { buildGround } from "./ground";
import { buildLights } from "./lights";
import type { WorldMarks } from "./marks";
import { buildPillars } from "./pillars";
import { FAINT, linear, Places } from "./places";
import { ARRIVE_MS, CHANGE_MS, FINE_FROM, pillarPixels, ramp, soft, STREET_FROM, STREET_TO } from "./scale";
import { createStage } from "./stage";

/** How a new state arrives: the first one rains down, later ones only move what differs. */
const ARRIVE = { ms: ARRIVE_MS, drop: 1.5 }, CHANGE = { ms: CHANGE_MS, drop: 0.32 };

export interface WorldView {
  marks: WorldMarks;
  selectedCode: string | null;
  compareCode: string | null;
  /** Another number puts everything out and lets it arrive once more. */
  arrival: number;
}

export interface World {
  backend: "webgpu" | "webgl2";
  resize(width: number, height: number, pixelRatio: number): void;
  /** Starts moving to another state, or jumps there. Returns how many lights it has, one per person. */
  show(view: WorldView, now: number, still: boolean): number;
  /** Lets the first state arrive. Until then everything waits in the dark. */
  begin(now: number): void;
  /** Draws one frame. True while something is still on its way. */
  render(viewport: MapViewport, now: number, roads: boolean): boolean;
  /** Fetches the finer picture of the land. The next frame shows it. */
  refine(): Promise<void>;
  /** Resolves once the GPU has finished what was drawn so far, first-use shader compilation included. */
  settled(): Promise<void>;
  dispose(): void;
}

export async function createWorld({ canvas, assets, relief, edges, forceWebGL, compact, onLost }: {
  canvas: HTMLCanvasElement; assets: WorldAssets; relief: THREE.Texture; edges: THREE.Texture;
  forceWebGL: boolean; compact: boolean; onLost: () => void;
}): Promise<World> {
  const renderer = new THREE.WebGPURenderer({ canvas, antialias: !compact, forceWebGL, alpha: false, powerPreference: "high-performance" });
  await renderer.init();
  renderer.frameAutoUpdate = false; // deck.gl decides when there is a frame
  renderer.setClearColor(0x000000, 0);
  renderer.onDeviceLost = onLost;
  const webgpu = (renderer.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend === true;

  const camera = new THREE.PerspectiveCamera();
  camera.matrixAutoUpdate = camera.matrixWorldAutoUpdate = false;
  camera.updateProjectionMatrix = () => {};
  camera.coordinateSystem = renderer.coordinateSystem;

  const places = new Places(assets.origin), stage = createStage(assets, places), { u } = stage;
  const land = new THREE.Scene(), glow = new THREE.Scene();
  const lights = buildLights(stage, glow, places, compact);
  const ground = buildGround(stage, land, glow, relief, edges, lights.pool);
  const pillars = buildPillars(stage, land, glow, places);

  // ---- compose: only lines, lights and the tops of pillars glow, never the land
  const solid = pass(land, camera), stacked = pass(glow, camera, { samples: 0 });
  // Thousands of lights share a pixel in the cities. Compress by the brightest channel so they
  // keep their colour, and let only the densest cores turn white.
  const peak = max(max(stacked.r, stacked.g), stacked.b), hue = stacked.rgb.div(max(peak, 0.0001));
  const held = mix(hue, pow(hue, vec3(0.3)), smoothstep(1.6, 9, peak).mul(0.6)).mul(float(1).sub(exp(peak.mul(-0.62))));
  const swarm = rtt(vec4(held, 1));
  const halo = bloom(swarm as never, 0.36, 0.55, 0);
  const pipeline = new THREE.RenderPipeline(renderer);
  pipeline.outputColorTransform = false;
  // Darker corners flatter the lights but would falsify a colour that stands for a value.
  const corners = smoothstep(1.15, 0.3, length(screenUV.sub(0.5).mul(vec2(1.05, 1))).mul(1.45)).mul(0.45).add(0.55);
  const sum = solid.rgb.add(swarm.rgb).add(halo.rgb).mul(mix(corners, 1, max(u.over, u.exact)));
  const picture = renderOutput(vec4(float(1).sub(exp(sum.mul(-1.5))), 1), THREE.NoToneMapping, THREE.SRGBColorSpace);
  pipeline.outputNode = vec4(picture.rgb.add(interleavedGradientNoise(screenCoordinate.xy).sub(0.5).div(255)), 1);

  // ---- the running change
  let begun = false, started = Infinity, span = 0, stale = true, lit = 0, arrived = 0;
  let fine: THREE.Texture | null = null, gone = false;
  const from = { plate: 0, exact: 0, sparse: 0 }, to = { plate: 0, exact: 0, sparse: 0 };
  const progress = (now: number) => (span ? Math.min(1, Math.max(0, now - started) / span) : 1);
  const between = (key: keyof typeof from, ease: number) => from[key] + (to[key] - from[key]) * ease;

  return {
    backend: webgpu ? "webgpu" : "webgl2",
    resize(width, height, pixelRatio) {
      renderer.setPixelRatio(pixelRatio);
      renderer.setSize(width, height, false);
    },
    show({ marks, selectedCode, compareCode, arrival }, now, still) {
      const again = arrival !== arrived;
      arrived = arrival;
      if (again) places.darken();
      const ease = again ? 1 : soft(progress(now)), dark = !begun || again || (lit === 0 && ease === 1);
      lit = places.aim(marks, ease);
      for (const key of ["plate", "exact", "sparse"] as const) from[key] = between(key, ease);
      to.plate = marks.plates ? 1 : 0;
      to.exact = marks.plates || marks.kind === "pillars" ? 1 : 0;
      const personNow = u.personFrom.value + (u.personTo.value - u.personFrom.value) * ease;
      u.personFrom.value = u.personTo.value = personNow; // lights go out at the height they have
      if (marks.kind === "lights") {
        u.personTo.value = marks.reach / marks.peak;
        // Few people make few lights. Larger and brighter ones keep the picture as bright as a crowd does.
        to.sparse = Math.min(1, Math.max(0, Math.log2((pillarPixels(9) * u.personTo.value) / 0.14) / 4));
        if (dark) { u.personFrom.value = u.personTo.value; from.sparse = to.sparse; }
      }
      assets.tops.forEach(({ code }, i) => {
        const before = stage.regionFrom[i], after = stage.regionTo[i];
        before.lerp(after, ease);
        const [r, g, b] = marks.plates ? linear(marks.plates[code]) : [after.x, after.y, after.z];
        after.set(r, g, b, selectedCode && code !== selectedCode && code !== compareCode && !marks.plates ? FAINT * 2 : 1);
        if (!from.plate) before.set(r, g, b, before.w);
      });
      ground.outline([selectedCode, compareCode]);
      stage.refresh();
      lights.refresh();
      pillars.refresh();
      const pace = begun && !again ? CHANGE : ARRIVE;
      u.drop.value = pace.drop;
      started = begun ? now : Infinity;
      span = still ? 0 : pace.ms;
      stale = true;
      return lit;
    },
    begin(now) {
      begun = stale = true;
      started = now;
    },
    render(viewport, now, roads) {
      const t = progress(now), ease = soft(t), { zoom, scale } = viewport;
      const matrices = cameraMatrices(viewport, assets.origin, webgpu);
      camera.projectionMatrix.fromArray(matrices.projection);
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
      camera.matrixWorldInverse.fromArray(matrices.view);
      camera.matrixWorld.copy(camera.matrixWorldInverse).invert();
      const near = ramp(12.5, 16.5, zoom), sparse = between("sparse", ease);
      u.t.value = t;
      u.ease.value = ease;
      u.size.value.set(viewport.width, viewport.height);
      u.pillar.value = pillarPixels(zoom, viewport.height) / scale;
      u.spread.value = (1.7 + 5.3 * ramp(8.5, 12, zoom) + 9 * near) / scale;
      u.grain.value = (1 + 0.9 * near) * (1 + 0.7 * sparse);
      u.gain.value = 1 + 2.2 * sparse;
      u.girth.value = 2.6 + 1.6 * ramp(8.5, 12, zoom) + 5.2 * near;
      u.contour.value = 1 - ramp(9.2, 10.2, zoom); // 6 m height steps look ragged up close
      u.detail.value = 1 - 0.55 * ramp(9.2, 10.9, zoom) - 0.37 * ramp(11.8, 14.5, zoom);
      // From far away the land looks the same whether the finer picture is here or not.
      u.coarse.value = fine ? 1 - ramp(FINE_FROM - 0.2, FINE_FROM + 0.4, zoom) : 0;
      u.over.value = roads ? ramp(STREET_FROM, STREET_TO, zoom) : 0;
      u.plate.value = between("plate", ease);
      u.exact.value = between("exact", ease);
      renderer.updateFrame();
      if (stale) lights.cast(renderer);
      pipeline.render();
      stale = t < 1;
      return begun && stale;
    },
    async refine() {
      const next = await loadFineLand();
      if (gone) return;
      ground.repaint(fine = next);
      relief.dispose();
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
    dispose() {
      gone = true;
      renderer.onDeviceLost = () => {};
      pipeline.dispose();
      lights.dispose();
      relief.dispose();
      fine?.dispose();
      edges.dispose();
      renderer.dispose();
    },
  };
}

/** For a picture that holds numbers instead of colours, and is seen from afar and at a slant. */
function asData(map: THREE.Texture) {
  map.colorSpace = THREE.NoColorSpace;
  map.generateMipmaps = true;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.anisotropy = 8;
  return map;
}

/** An image bitmap is decoded outside the page's own thread, which would stand still for a picture of this size. */
async function loadFineLand() {
  const map = asData(new THREE.Texture(await new THREE.ImageBitmapLoader().loadAsync("/world/relief-fine.avif")));
  map.needsUpdate = true;
  return map;
}

export async function loadWorld(options: Omit<Parameters<typeof createWorld>[0], "relief" | "edges">): Promise<World> {
  const load = async (url: string) => asData(await new THREE.TextureLoader().loadAsync(url));
  const [relief, edges] = await Promise.all([load("/world/relief.webp"), load("/world/edges.jpg")]);
  return createWorld({ ...options, relief, edges });
}
