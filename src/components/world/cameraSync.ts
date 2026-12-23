/** The parts of deck.gl's WebMercatorViewport the scene needs. */
export interface MapViewport {
  width: number;
  height: number;
  scale: number;
  zoom: number;
  viewMatrix: ArrayLike<number>;
  projectionMatrix: ArrayLike<number>;
}

/** The land reaches below deck.gl's ground plane, so the far plane has to as well. */
const FARTHER = 1.8;

/**
 * deck.gl's own camera for positions measured from `origin`. Common-space
 * coordinates are around 436.123456, too long for the 32-bit numbers of a
 * graphics chip; differences to a nearby point are not. Column-major, like
 * both libraries.
 */
export function cameraMatrices(viewport: MapViewport, origin: readonly [number, number], zeroToOne: boolean): { projection: number[]; view: number[] } {
  const projection = Array.from(viewport.projectionMatrix);
  const near = projection[14] / (projection[10] - 1), far = (projection[14] / (projection[10] + 1)) * FARTHER;
  projection[10] = zeroToOne ? far / (near - far) : (far + near) / (near - far);
  projection[14] = zeroToOne ? (near * far) / (near - far) : (2 * near * far) / (near - far);
  const view = Array.from(viewport.viewMatrix);
  for (let row = 0; row < 4; row++) view[12 + row] += view[row] * origin[0] + view[4 + row] * origin[1];
  return { projection, view };
}
