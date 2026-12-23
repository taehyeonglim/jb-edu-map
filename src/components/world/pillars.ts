// One solid pillar per school, for values that are not people. Its colour is the one in the legend.
import * as THREE from "three/webgpu";
import { clamp, dot, float, length, max, min, mix, positionGeometry, select, smoothstep, sqrt, varying, vec2, vec3, vec4 } from "three/tsl";
import { beforeTone } from "./ground";
import { ROW, type Places } from "./places";
import { additive, attr, put, quad, toClip, type Stage } from "./stage";

export function buildPillars(stage: Stage, solid: THREE.Scene, glow: THREE.Scene, places: Places) {
  const { u } = stage, radius = u.girth;
  let order = new THREE.InstancedBufferAttribute(places.northFirst, 1);
  const bodies = quad(), caps = quad();
  for (const geometry of [bodies, caps]) { geometry.setAttribute("place", order); geometry.instanceCount = 0; }

  const place = attr("place", "float");
  const spot = stage.row(place, ROW.place).xy, pillar = stage.row(place, ROW.pillar).toVar();
  const height = mix(pillar.x, pillar.y, u.ease), brightness = mix(pillar.z, pillar.w, u.ease);
  const color = varying(mix(stage.row(place, ROW.pillarFrom).rgb, stage.row(place, ROW.pillarTo).rgb, u.ease));
  const foot = toClip(vec3(spot, 0)).toVar(), top = toClip(vec3(spot, height.mul(u.pillar))).toVar();
  const half = u.size.mul(0.5), a = foot.xy.div(foot.w).mul(half), b = top.xy.div(top.w).mul(half);
  const run = max(length(b.sub(a)), 0.0001), up = b.sub(a).div(run), side = vec2(up.y, up.x.negate());
  const flat = radius.mul(0.42), shown = height.greaterThan(0.0005).and(foot.w.greaterThan(0.02));

  {
    // The square reaches one pixel further than the pillar on every side, for its soft edge.
    const across = positionGeometry.x.mul(radius.add(1)), along = mix(flat.negate().sub(1), run.add(flat).add(1), positionGeometry.y.mul(0.5).add(0.5));
    const material = new THREE.NodeMaterial();
    material.vertexNode = select(shown, vec4(a.add(side.mul(across)).add(up.mul(along)).div(half), 0, 1), vec4(2, 2, 2, 1));
    const p = varying(vec3(across, along, run)), power = varying(brightness);
    // A cylinder seen from above: a round top, straight sides, a round foot.
    const x = p.x.div(radius), round = sqrt(max(0, float(1).sub(x.mul(x)))).mul(flat);
    const cap = length(vec2(x, p.y.sub(p.z).div(flat))).sub(1).mul(flat);
    const inBody = clamp(radius.sub(p.x.abs()).add(0.5), 0, 1).mul(clamp(p.y.add(round).add(0.5), 0, 1)).mul(clamp(p.z.sub(p.y).add(0.5), 0, 1));
    const inCap = clamp(cap.negate().add(0.5), 0, 1), alpha = max(inBody, inCap);
    const turn = vec2(x, sqrt(max(0, float(1).sub(x.mul(x)))));
    const light = clamp(dot(turn, vec2(-0.55, 0.835)), 0, 1).mul(0.42).add(0.66).mul(mix(0.78, 1, smoothstep(0, 26, p.y)));
    const face = mix(color.mul(light), mix(color, vec3(1), 0.3), inCap);
    material.fragmentNode = vec4(beforeTone(face).mul(min(power, 1)), alpha.mul(mix(0.35, 1, smoothstep(0.2, 0.8, power))));
    material.transparent = true;
    material.depthTest = material.depthWrite = false;
    put(solid, bodies, material, 10);
  }
  {
    const reach = radius.mul(2.2), material = additive(new THREE.NodeMaterial());
    material.vertexNode = select(shown, vec4(b.add(positionGeometry.xy.mul(reach)).div(half), 0, 1), vec4(2, 2, 2, 1));
    const v = varying(vec3(positionGeometry.xy, brightness)), r = dot(v.xy, v.xy);
    material.fragmentNode = vec4(color.mul(smoothstep(1, 0, r)).mul(0.16).mul(v.z), 1);
    put(glow, caps, material, 3);
  }
  return {
    refresh() {
      if (order.array !== places.northFirst) {
        order = new THREE.InstancedBufferAttribute(places.northFirst, 1);
        for (const geometry of [bodies, caps]) geometry.setAttribute("place", order);
      } else order.needsUpdate = true;
      for (const geometry of [bodies, caps]) geometry.instanceCount = places.count;
    },
  };
}
