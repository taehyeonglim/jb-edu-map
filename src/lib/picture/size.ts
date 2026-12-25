/** A 4K screen. Beyond it the glow of the lights needs more memory than a small graphics chip has. */
const MOST_PIXELS = 3840 * 2160;
const LONGEST_SIDE = 1920;

/** Pixels of a saved picture for every pixel of the page. */
export function stillRatio(width: number, height: number): number {
  const sharp = Math.min(width, height) < 600 ? 3 : 2;
  return Math.max(1, Math.min(sharp, Math.sqrt(MOST_PIXELS / (width * height))));
}

/** H.264 can only store even sides. */
export function filmSize(width: number, height: number): { width: number; height: number } {
  const scale = Math.min(2, LONGEST_SIDE / Math.max(width, height));
  const even = (side: number) => Math.round((side * scale) / 2) * 2;
  return { width: even(width), height: even(height) };
}
