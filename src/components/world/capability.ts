import { isMapFxOff } from "@/components/map/mapFx";

/** Whether the lights can be drawn, and if so, whether only WebGL2 may be used for them. */
export type WorldChoice = "off" | "auto" | "webgl";

/** Renderers that draw on the CPU. They would need seconds for a frame of lights. */
export const isSoftwareRenderer = (name: string) => /swiftshader|llvmpipe|softpipe|software|basic render/i.test(name);

export function chooseWorld({ renderer, fxOff, allowForce, search }: {
  /** Name of the WebGL2 renderer; null when there is none. */
  renderer: string | null;
  fxOff: boolean;
  /** Test builds may switch the lights from the address, because their browsers have no graphics chip. */
  allowForce: boolean;
  search: string;
}): WorldChoice {
  const forced = allowForce ? new URLSearchParams(search).get("world") : null;
  if (forced === "gl") return "webgl";
  if (forced === "1") return "auto";
  return forced === "0" || fxOff || renderer === null || isSoftwareRenderer(renderer) ? "off" : "auto";
}

let probed: { renderer: string | null } | null = null;
/** The WebGL2 renderer of this browser. Asked once: it cannot change while the page is open. */
export function webglRenderer(): string | null {
  if (!probed) {
    probed = { renderer: null };
    try {
      const gl = document.createElement("canvas").getContext("webgl2");
      if (gl) {
        const info = gl.getExtension("WEBGL_debug_renderer_info");
        probed.renderer = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? "");
        gl.getExtension("WEBGL_lose_context")?.loseContext();
      }
    } catch { /* Blocked by the browser: the same as not having it. */ }
  }
  return probed.renderer;
}

/** The choice for this page view, made before the map opens so that the camera need not move twice. */
export function worldChoice(): WorldChoice {
  return chooseWorld({
    renderer: webglRenderer(),
    fxOff: isMapFxOff(),
    allowForce: process.env.NEXT_PUBLIC_E2E === "1" || process.env.NODE_ENV === "development",
    search: window.location.search,
  });
}
