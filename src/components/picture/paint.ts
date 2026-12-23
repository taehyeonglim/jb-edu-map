/** Puts the map and its words on one canvas. */
import type { MapFrame } from "@/components/map/useShoot";
import { primaryFamily } from "@/components/map/useFontGate";
import type { PictureCaption } from "@/lib/picture/caption";
import { layOutPicture, type PictureBlock, type Weight } from "@/lib/picture/layout";
import { THEME } from "@/lib/theme";

const FONT_PATIENCE_MS = 4000;
/** Behind the words, so that they can be read over the brightest lights. */
const SHADE = [3, 9, 16];

/** Loads the letters that will be written and returns the font. A canvas does not wait for them by itself. */
export async function loadPictureFont(letters: string): Promise<string> {
  const family = primaryFamily(getComputedStyle(document.body).getPropertyValue("--font-sans"));
  const loaded = Promise.all([400, 600, 700].map((weight) => (document.fonts as FontFaceSet | undefined)?.load(`${weight} 20px ${family || "sans-serif"}`, letters)));
  await Promise.race([loaded, new Promise((resolve) => setTimeout(resolve, FONT_PATIENCE_MS))]).catch(() => {});
  return family ? `${family}, sans-serif` : "sans-serif";
}

/** What `.hud-map` in globals.css has behind the plain map. */
function paintPaper(context: CanvasRenderingContext2D, width: number, height: number, scale: number) {
  context.fillStyle = THEME.paper;
  context.fillRect(0, 0, width, height);
  context.fillStyle = "rgba(67,207,224,.035)";
  for (let x = 0; x < width; x += 32 * scale) context.fillRect(x, 0, scale, height);
  for (let y = 0; y < height; y += 32 * scale) context.fillRect(0, y, width, scale);
  const x = width / 2, y = height * 0.45;
  const glow = context.createRadialGradient(x, y, 0, x, y, Math.hypot(x, height - y) * 0.62);
  glow.addColorStop(0, "rgba(55,113,145,.2)");
  glow.addColorStop(1, "rgba(55,113,145,0)");
  context.fillStyle = glow;
  context.fillRect(0, 0, width, height);
}

/** The map as it is on the screen, filling the whole canvas. */
export function paintMap(context: CanvasRenderingContext2D, frame: MapFrame) {
  const { width, height } = context.canvas;
  if (frame.world) {
    context.fillStyle = "#000";
    context.fillRect(0, 0, width, height);
    context.drawImage(frame.world, 0, 0, width, height);
  } else paintPaper(context, width, height, width / frame.width);
  context.drawImage(frame.map, 0, 0, width, height);
}

/** Darkens the places of the words, softly, and leaves the map beside them alone. */
function shade(context: CanvasRenderingContext2D, page: { width: number; height: number }, blocks: PictureBlock[], unit: number) {
  // Where words lie on top of the map they need more of it than where they stand beside it.
  const [alpha, reach] = page.width < page.height ? [0.86, 130 * unit] : [0.74, 280 * unit];
  const step = 8;
  // Painted small and stretched, which also smooths it.
  const small = document.createElement("canvas");
  small.width = Math.ceil(page.width / step);
  small.height = Math.ceil(page.height / step);
  const own = small.getContext("2d")!, image = own.createImageData(small.width, small.height);
  for (let i = 0; i < small.width * small.height; i++) {
    const x = (i % small.width + 0.5) * step, y = (Math.floor(i / small.width) + 0.5) * step;
    // Every place adds its own shade, so that two of them meet without a seam.
    const light = blocks.reduce((rest, { left, top, right, bottom }) => {
      const away = Math.hypot(Math.max(left - x, 0, x - right), Math.max(top - y, 0, y - bottom) * 1.7);
      return rest * (1 - alpha * Math.max(0, 1 - away / reach) ** 2);
    }, 1);
    image.data.set([...SHADE, 255 * (1 - light)], i * 4);
  }
  own.putImageData(image, 0, 0);
  context.imageSmoothingQuality = "high";
  context.drawImage(small, 0, 0, small.width * step, small.height * step);
}

/** All words on a sheet of their own, as large as the picture they will be laid over. `years` are the stops of a film. */
export function writeSheet({ page, canvas, caption, font, years }: {
  page: { width: number; height: number }; canvas: { width: number; height: number }; caption: PictureCaption; font: string; years?: readonly number[];
}): HTMLCanvasElement {
  const sheet = document.createElement("canvas");
  sheet.width = canvas.width;
  sheet.height = canvas.height;
  const context = sheet.getContext("2d")!;
  const setFont = (size: number, weight: Weight) => { context.font = `${weight} ${size}px ${font}`; };
  context.scale(canvas.width / page.width, canvas.height / page.height);
  const { texts, marks, dots, blocks, unit } = layOutPicture(page, caption, (text, size, weight) => {
    setFont(size, weight);
    return context.measureText(text).width;
  }, years);

  shade(context, page, blocks, unit);
  for (const { x, y, width, height, color } of marks) {
    context.fillStyle = color;
    context.fillRect(x, y, width, height);
  }
  if (dots) {
    context.fillStyle = THEME.line;
    context.fillRect(dots[0].x, dots[0].y - unit, dots[dots.length - 1].x - dots[0].x, 2 * unit);
    const reached = dots.findLast((dot) => dot.passed) ?? dots[0];
    context.fillStyle = THEME.accent;
    context.fillRect(dots[0].x, dots[0].y - unit, reached.x - dots[0].x, 2 * unit);
    for (const { x, y, radius, passed, current } of dots) {
      context.fillStyle = passed ? THEME.accent : THEME.line;
      context.beginPath();
      context.arc(x, y, current ? radius * 1.35 : radius, 0, Math.PI * 2);
      context.fill();
    }
  }
  for (const { text, x, y, size, weight, muted } of texts) {
    setFont(size, weight);
    context.fillStyle = muted ? THEME.inkMuted : THEME.ink;
    context.fillText(text, x, y);
  }
  return sheet;
}
