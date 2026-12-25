/**
 * Finds Korean names the way people type them: unfinished (전줓 on the way to
 * 전주초), by first consonants (ㅈㅈㅊㄷ), or without having switched the
 * keyboard to Korean (wjswnch). Pure, no React import.
 */
import { convertQwertyToHangul, disassemble } from "es-hangul";

interface Text {
  /** The keys of each syllable: 전주 is ㅈㅓㄴ, ㅈㅜ. */
  units: string[];
  /** Where a word starts. */
  starts: Set<number>;
}
const read = new Map<string, Text>();

function syllables(text: string): Text {
  let known = read.get(text);
  if (!known) {
    known = { units: [], starts: new Set() };
    for (const word of text.normalize("NFC").toLowerCase().split(/\s+/)) {
      known.starts.add(known.units.length);
      known.units.push(...[...word].map((char) => disassemble(char)));
    }
    read.set(text, known);
  }
  return known;
}

/** Follows the typed keys along the syllables from `at`. A lone consonant stands for the syllable it starts. */
function follow(keys: string, units: readonly string[], at: number): "whole" | "part" | null {
  if (!keys) return "whole";
  const unit = units[at];
  if (!unit) return null;
  const rest = keys.startsWith(unit) ? follow(keys.slice(unit.length), units, at + 1) : null;
  if (rest) return rest;
  if (unit.startsWith(keys)) return "part";
  return unit.length > 1 && keys[0] === unit[0] && follow(keys.slice(1), units, at + 1) ? "part" : null;
}

/** How well `typed`, one word, fits a text: 0 if it is the text, more the less it fits, null if it does not. */
export function fits(typed: string, text: string): number | null {
  const keys = disassemble(typed.normalize("NFC").toLowerCase());
  if (!keys) return null;
  const { units, starts } = syllables(text);
  let best: number | null = null;
  for (let at = 0; at < units.length; at++) {
    const how = follow(keys, units, at);
    if (!how) continue;
    if (at === 0 && how === "whole" && keys === units.join("")) return 0;
    const cost = (at === 0 ? 1 : starts.has(at) ? 1.5 : 3) + (how === "part" ? 1 : 0);
    if (best === null || cost < best) best = cost;
  }
  return best;
}

/** What a typed word may mean: itself, or the Korean its keys would have written. */
export const readings = (word: string) => (/^[a-z]+$/i.test(word) ? [word, convertQwertyToHangul(word)] : [word]);
