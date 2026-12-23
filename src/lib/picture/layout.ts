/**
 * Where the words stand on a saved picture: the title at the top left, where
 * the map has its header on the screen, the sources and the legend along the
 * bottom. Pure: the caller tells how wide a text is.
 */
import { SITE_TITLE, SITE_URL } from "../site";
import type { PictureCaption } from "./caption";

export type Weight = 400 | 600 | 700;
export type Measure = (text: string, size: number, weight: Weight) => number;

export interface PictureText { text: string; x: number; /** Of the baseline. */ y: number; size: number; weight: Weight; muted: boolean }
export interface PictureMark { x: number; y: number; width: number; height: number; color: string }
export interface PictureBlock { left: number; top: number; right: number; bottom: number }
export interface PictureLayout {
  texts: PictureText[];
  marks: PictureMark[];
  /** The surveys of a film on a line. */
  dots: { x: number; y: number; radius: number; passed: boolean; current: boolean }[] | null;
  /** The places of the title, the sources and the legend, each out to the edges of the picture. */
  blocks: PictureBlock[];
  /** Grows with the picture. */
  unit: number;
}

const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));
const LINE = 1.42;

/** Breaks between words, and inside one only if it is longer than a line. */
function wrap(text: string, width: number, measure: (text: string) => number): string[] {
  const lines: string[] = [];
  let line = "";
  for (let word of text.split(" ")) {
    const joined = line ? `${line} ${word}` : word;
    if (measure(joined) <= width) { line = joined; continue; }
    if (line) lines.push(line);
    while (measure(word) > width && word.length > 1) {
      let end = word.length - 1;
      while (end > 1 && measure(word.slice(0, end)) > width) end--;
      lines.push(word.slice(0, end));
      word = word.slice(end);
    }
    line = word;
  }
  return line ? [...lines, line] : lines;
}

const APART = " · ";
/** Breaks between the parts of a list, and inside one only if it is longer than a line. */
function wrapList(text: string, width: number, measure: (text: string) => number): string[] {
  return text.split(APART).reduce<string[]>((lines, part) => {
    const last = lines.at(-1);
    if (last !== undefined && measure(last + APART + part) <= width) return [...lines.slice(0, -1), last + APART + part];
    return [...lines, ...wrap(part, width, measure)];
  }, []);
}

export function layOutPicture({ width, height }: { width: number; height: number }, caption: PictureCaption, measure: Measure, film?: readonly number[]): PictureLayout {
  const wide = width >= height;
  const unit = wide ? clamp(Math.min(width / 1280, height / 720), 0.72, 1.7) : clamp(width / 390, 0.82, 1.7);
  const margin = (wide ? 32 : 20) * unit;
  const texts: PictureText[] = [];
  const marks: PictureMark[] = [];

  /** Writes lines from `y` down and returns where they end. */
  const write = (text: string, x: number, y: number, room: number, size: number, weight: Weight, muted: boolean) => {
    for (const line of wrap(text, room, (part) => measure(part, size, weight))) {
      texts.push({ text: line, x, y: y + size, size, weight, muted });
      y += size * LINE;
    }
    return y;
  };

  // ---- the title
  const small = Math.max(10, (wide ? 15 : 12.5) * unit);
  const room = wide ? width * 0.62 : width - margin * 2;
  let y = write(caption.title, margin, margin * 0.8, room, (wide ? 18 : 14.5) * unit, 600, true);
  if (film) y = write(`${caption.year}년`, margin, y, room, (wide ? 62 : 46) * unit, 700, false);
  y = write(caption.headline, margin, film ? y : y + 2 * unit, room, (film ? (wide ? 26 : 20) : wide ? 40 : 26) * unit, film ? 600 : 700, false);
  y += 3 * unit;
  for (const detail of caption.details) y = write(detail, margin, y, room, small, 400, true);

  let dots: PictureLayout["dots"] = null;
  if (film) {
    const size = Math.max(10, 12 * unit), radius = 4.5 * unit;
    const half = measure("2026", size, 600) / 2;
    const step = (Math.min(room, 330 * unit) - half * 2) / Math.max(1, film.length - 1);
    y += 16 * unit;
    dots = film.map((year, i) => ({ x: margin + half + i * step, y, radius, passed: year <= (caption.year ?? 0), current: year === caption.year }));
    dots.forEach((dot, i) => texts.push({ text: String(film[i]), x: dot.x - half, y: y + 10 * unit + size, size, weight: dot.current ? 600 : 400, muted: !dot.current }));
    y += 10 * unit + size * LINE;
  }
  /** On a phone words take the whole width; a wide picture keeps its map beside them. */
  const block = (words: PictureText[], left: number, top: number, bottom: number): PictureBlock => (
    { left, top, bottom, right: wide ? Math.max(...words.map(({ text, x, size, weight }) => x + measure(text, size, weight))) : width });
  const title = block(texts, 0, 0, y);

  // ---- the legend, measured first because it is written from the bottom up
  const { key, ramp, items } = caption.legend;
  const size = Math.max(10, 13 * unit), row = size * 1.6, box = size * 0.72, gap = size * 0.55;
  const rgb = ([r, g, b]: readonly number[]) => `rgb(${r},${g},${b})`;
  const legend = (x: number, room: number, place: (height: number) => number) => {
    // A ramp is one piece; everything else flows, or stands in a column beside the sources.
    const lines: { label: string; color: string; x: number }[][] = [[]];
    let at = 0;
    if (!ramp) for (const { label, color } of items) {
      const wideness = box + gap + measure(label, size, 400);
      if (lines[lines.length - 1].length && (wide || at + wideness > room)) { lines.push([]); at = 0; }
      lines[lines.length - 1].push({ label, color: rgb(color), x: x + at });
      at += wideness + size * 1.3;
    }
    const rows = lines.length + (key ? 1 : 0);
    let y = place(rows * row);
    const start = y;
    if (key) { texts.push({ text: key, x, y: y + size, size, weight: 600, muted: false }); y += row; }
    if (ramp) {
      const part = size * 2.6, thick = size * 0.55;
      items.forEach(({ color }, i) => marks.push({ x: x + rampLabel(0) + gap + i * part, y: y + size * 0.64 - thick / 2, width: part + 0.5, height: thick, color: rgb(color) }));
      texts.push({ text: items[0].label, x, y: y + size, size, weight: 400, muted: true });
      texts.push({ text: items[items.length - 1].label, x: x + rampLabel(0) + gap * 2 + items.length * part, y: y + size, size, weight: 400, muted: true });
    } else for (const line of lines) {
      for (const item of line) {
        marks.push({ x: item.x, y: y + size * 0.64 - box / 2, width: box, height: box, color: item.color });
        texts.push({ text: item.label, x: item.x + box + gap, y: y + size, size, weight: 400, muted: true });
      }
      y += row;
    }
    return start;
  };
  const rampLabel = (i: number) => measure(items[i].label, size, 400);
  const legendWidth = Math.max(
    key ? measure(key, size, 600) : 0,
    ramp ? rampLabel(0) + rampLabel(items.length - 1) + gap * 2 + items.length * size * 2.6 : Math.max(...items.map(({ label }) => box + gap + measure(label, size, 400))),
  );

  // ---- the sources, with the name of the app as their last line
  const fine = Math.max(10, (wide ? 11.5 : 10.5) * unit), sign = Math.max(11, 13 * unit);
  const floor = height - margin * 0.8;
  const sourceRoom = wide ? Math.min(width * 0.6, width - margin * 2 - legendWidth - 40 * unit) : width - margin * 2;
  const fineWidth = (part: string) => measure(part, fine, 400);
  const lines = [...wrap(caption.note, sourceRoom, fineWidth), ...wrapList(caption.source, sourceRoom, fineWidth)];
  const signY = floor - sign * 0.25;
  texts.push({ text: SITE_TITLE, x: margin, y: signY, size: sign, weight: 700, muted: false });
  texts.push({ text: new URL(SITE_URL).host, x: margin + measure(SITE_TITLE, sign, 700) + sign * 0.6, y: signY, size: sign, weight: 400, muted: true });
  const sourcesTop = signY - sign * 1.15 - lines.length * fine * LINE;
  lines.forEach((line, i) => texts.push({ text: line, x: margin, y: sourcesTop + i * fine * LINE + fine, size: fine, weight: 400, muted: true }));
  const sources = block(texts.filter((one) => one.y > sourcesTop), 0, sourcesTop, height);

  const legendTop = wide
    ? legend(width - margin - legendWidth, legendWidth, (tall) => floor - tall)
    : legend(margin, width - margin * 2, (tall) => sourcesTop - tall - 4 * unit);
  const right = { left: wide ? width - margin - legendWidth : 0, top: legendTop, right: width, bottom: height };
  return { texts, marks, dots, blocks: [title, sources, right], unit };
}
