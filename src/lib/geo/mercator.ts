/** Web Mercator the way deck.gl's common space has it: the world is 512 units wide and y grows north. */
export function toCommon(lng: number, lat: number): [number, number] {
  return [
    ((lng + 180) / 360) * 512,
    (512 * (Math.PI + Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)))) / (2 * Math.PI),
  ];
}
