// One light per person, standing on the school. The table of places decides which are lit; the shader moves the rest.
import * as THREE from "three/webgpu";
import { clamp, dot, exp, float, fract, hash, int, max, min, mix, positionGeometry, pow, select, smoothstep, varying, vec2, vec3, vec4, vertexIndex } from "three/tsl";
import { CORNERS, ROW, toCorners, type Places } from "./places";
import { additive, attr, nudge, put, quad, toClip, type Float, type Stage, type Vec4 } from "./stage";

/** Pixels of the picture that holds the light cast on the land. */
const POOL = { width: 384, height: 256 };

export function buildLights(stage: Stage, glow: THREE.Scene, places: Places, compact: boolean) {
  const { box, u } = stage;
  const person = mix(u.personFrom, u.personTo, u.ease);
  /** What a place looks like in the middle of a change: its position, height share and colour. */
  const placeOf = (place: Float) => {
    const spot = stage.row(place, ROW.place).toVar(), pillar = stage.row(place, ROW.pillar).toVar();
    const tone = mix(stage.row(place, ROW.lightFrom).rgb, stage.row(place, ROW.lightTo).rgb, u.ease);
    return { spot, tone: tone.div(max(max(tone.r, tone.g), max(tone.b, 0.001))), brightness: mix(pillar.z, pillar.w, u.ease) };
  };

  // ---- the light itself: a triangle around a soft dot, one third fewer corners than a square.
  // All of them are one long list of corners: an instance per light would cost a CPU, which draws in the tests, eighteen times as much.
  const sparks = new THREE.BufferGeometry();
  const cornersOf = (lights: Float32Array) => new THREE.BufferAttribute(new Float32Array(lights.length * CORNERS), 2);
  let listed = places.lights, copied = 0, who = cornersOf(listed);
  sparks.setAttribute("who", who);
  sparks.setDrawRange(0, 0);
  {
    const nth = int(vertexIndex).mod(CORNERS).toVar(), top = nth.equal(0);
    const corner = vec2(select(top, 0, select(nth.equal(1), -1.7321, 1.7321)), select(top, 2, -1)).toVar();
    const light = attr("who", "vec2"), order = light.y, { spot, tone, brightness } = placeOf(light.x);
    // Chance belongs to the light, not to the moment: it must not flicker when the year changes.
    const seed = light.x.mul(4096).add(order).toVar();
    const chance = hash(seed).toVar(), turn = hash(seed.add(4_500_000)).mul(Math.PI * 2), away = pow(hash(seed.add(9_000_000)), 0.5), slack = hash(seed.add(13_000_000));
    const before = order.lessThan(spot.z), after = order.lessThan(spot.w);
    const share = order.add(slack).mul(person).toVar();
    const p = clamp(u.t.sub(chance.mul(0.45).add(min(share, 1).mul(0.25))).div(0.3), 0, 1).toVar();
    const stays = before.and(after), comes = after.and(before.not()), goes = before.and(after.not());
    const lift = select(comes, pow(p.oneMinus(), 3).mul(u.drop), select(goes, p.mul(p).mul(0.16), 0));
    const seen = select(stays, 1, select(comes, smoothstep(0, 0.25, p), select(goes, p.oneMinus(), 0)));
    const clip = toClip(vec3(spot.xy.add(vec2(turn.cos(), turn.sin()).mul(away).mul(u.spread)), share.add(lift).mul(u.pillar))).toVar();
    const rare = pow(fract(chance.mul(97.13)), 14);
    const size = float(compact ? 0.95 : 1.05).add(rare.mul(1.6)).mul(u.grain);
    const material = additive(new THREE.NodeMaterial());
    material.vertexNode = select(seen.greaterThan(0), nudge(clip, corner.mul(size), u.size), vec4(2, 2, 2, 1));
    const v = varying(vec4(corner, fract(chance.mul(13.7)), rare)), color = varying(tone), power = varying(seen.mul(brightness).mul(u.gain));
    const own = mix(pow(color, vec3(1.35)), pow(color, vec3(0.85)), v.z).mul(v.z.mul(0.5).add(0.3)), spark = pow(color, vec3(0.4)).mul(v.w).mul(2.6);
    material.fragmentNode = vec4(own.add(spark).mul(exp(dot(v.xy, v.xy).mul(-3.2))).mul(0.42).mul(power), 1);
    put(glow, sparks, material, 4);
  }

  // ---- a soft beam that holds each swarm together
  const perPlace = () => {
    const geometry = quad();
    geometry.setAttribute("place", new THREE.InstancedBufferAttribute(Float32Array.from({ length: places.columns }, (_, i) => i), 1));
    geometry.instanceCount = 0;
    return geometry;
  };
  const beams = perPlace(), pools = perPlace();
  const shareOf = (spot: Vec4) => mix(spot.z, spot.w, u.ease).mul(person);
  {
    const { spot, tone, brightness } = placeOf(attr("place", "float")), share = shareOf(spot).toVar();
    const along = positionGeometry.y.mul(0.5).add(0.5);
    const clip = toClip(vec3(spot.xy, along.mul(share).mul(u.pillar))).toVar();
    const material = additive(new THREE.NodeMaterial());
    material.vertexNode = select(share.greaterThan(0), nudge(clip, vec2(positionGeometry.x.mul(share.mul(3.5).add(2.6)), positionGeometry.y.mul(3)), u.size), vec4(2, 2, 2, 1));
    const v = varying(vec2(positionGeometry.x, along)), color = varying(pow(tone, vec3(1.2)).mul(brightness));
    material.fragmentNode = vec4(color.mul(exp(v.x.mul(v.x).mul(-4.5))).mul(mix(0.3, 0.16, v.y)).mul(smoothstep(0, 0.03, v.y)).mul(smoothstep(1, 0.93, v.y)), 1);
    put(glow, beams, material, 3);
  }

  // ---- light on the land, drawn from above into a small picture that the ground reads
  const pool = new THREE.RenderTarget(POOL.width, POOL.height, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, depthBuffer: false });
  const above = new THREE.Scene(), eye = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  {
    const REACH = 0.19;
    const { spot, tone, brightness } = placeOf(attr("place", "float")), amount = shareOf(spot).mul(1.704).mul(brightness);
    const uv = spot.xy.add(positionGeometry.xy.mul(REACH)).sub(vec2(box.x, box.y)).div(vec2(box.w, box.h));
    const material = additive(new THREE.NodeMaterial());
    material.side = THREE.DoubleSide;
    // Upside down on purpose: the first row of a rendered picture is its top, and the ground looks up row 0 for the south.
    material.vertexNode = select(amount.greaterThan(0), vec4(uv.x.mul(2).sub(1), float(1).sub(uv.y.mul(2)), 0, 1), vec4(2, 2, 2, 1));
    const v = varying(vec3(positionGeometry.xy.mul(REACH), amount)), color = varying(pow(tone, vec3(1.15)));
    const r = dot(v.xy, v.xy), n = v.z.mul(exp(r.div(-2 * 0.017 ** 2)).add(exp(r.div(-2 * 0.06 ** 2)).mul(0.2)));
    material.fragmentNode = vec4(color.mul(n), n);
    put(above, pools, material);
  }
  return {
    pool: pool.texture,
    /** Redraws the light on the land. Only needed while something changes. */
    cast(renderer: THREE.WebGPURenderer) {
      renderer.setRenderTarget(pool);
      renderer.render(above, eye);
      renderer.setRenderTarget(null);
    },
    /** Takes over a changed table and list of lights. */
    refresh() {
      if (listed !== places.lights) {
        listed = places.lights;
        copied = 0;
        who = cornersOf(listed);
        sparks.setAttribute("who", who);
      }
      if (copied < places.used) {
        toCorners(listed, copied, places.used, who.array as Float32Array);
        who.needsUpdate = true;
        copied = places.used;
      }
      sparks.setDrawRange(0, copied * CORNERS);
      for (const geometry of [beams, pools]) {
        if (geometry.getAttribute("place").count < places.count)
          geometry.setAttribute("place", new THREE.InstancedBufferAttribute(Float32Array.from({ length: places.columns }, (_, i) => i), 1));
        geometry.instanceCount = places.count;
      }
    },
    dispose() { pool.dispose(); },
  };
}
