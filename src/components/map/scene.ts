export type Scene = "city" | "flat";
/** What the two views are called wherever one can choose between them. */
export const SCENE_NAMES: Record<Scene, string> = { city: "입체 지도", flat: "평면 지도" };
export const SCENE_PREF_KEY = "jb-edu-map:scene:v1";
export function readScenePref(): Scene {
  try { return localStorage.getItem(SCENE_PREF_KEY) === "flat" ? "flat" : "city"; } catch { return "city"; }
}
export function writeScenePref(scene: Scene) {
  try { localStorage.setItem(SCENE_PREF_KEY, scene); } catch { /* Private browsing. */ }
}
/** What is really drawn: the raised scene becomes the city of lights where the device can show it. */
export type Look = Scene | "world";
/** The lights keep one tilt at every zoom, the steepest of the raised map, so pillars do not sway while zooming. */
export function scenePitch(look: Look, zoom: number, mobile: boolean): number {
  if (look === "flat") return 0;
  return 20 + (look === "world" ? 1 : Math.min(1, Math.max(0, (zoom - 12) / 3.5))) * (mobile ? 20 : 25);
}
export function buildingsActive(scene: Scene, zoom: number, mobile: boolean): boolean {
  return scene === "city" && zoom >= (mobile ? 16 : 15.5);
}
