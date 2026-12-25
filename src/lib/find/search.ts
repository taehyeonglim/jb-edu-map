import type { FindItem, FindKind } from "./items";
import { fits, readings } from "./match";

export interface FindGroup {
  kind: FindKind;
  /** The best few. */
  items: FindItem[];
  /** How many others fit as well. */
  more: number;
}

const KINDS: readonly FindKind[] = ["region", "school", "indicator", "issue", "year", "action"];
const SHOWN: Record<FindKind, number> = { region: 5, school: 8, indicator: 5, issue: 5, year: 5, action: 5 };

const least = (costs: (number | null)[]) => costs.reduce((best, cost) => (cost === null || (best !== null && best <= cost) ? best : cost), null);
const later = (cost: number | null, by: number) => (cost === null ? null : cost + by);

/** One word against an item: its name, then its other names, then the words next to it. */
const costOf = (word: string, { name, also = [], detail }: FindItem) =>
  least([fits(word, name), ...also.map((other) => later(fits(word, other), 0.25)), later(fits(word, detail), 5)]);

/** What the typed words find, the kind that fits best first. Every word has to fit. */
export function search(items: readonly FindItem[], query: string): FindGroup[] {
  const words = query.trim().split(/\s+/).filter(Boolean).map(readings);
  if (!words.length) return [];
  const hits = items.flatMap((item) => {
    const costs = words.map((word) => least(word.map((reading) => costOf(reading, item))));
    return costs.includes(null) ? [] : [{ item, cost: costs.reduce<number>((sum, cost) => sum + cost!, 0) }];
  }).sort((a, b) => a.cost - b.cost || a.item.name.length - b.item.name.length);
  return KINDS.map((kind) => ({ kind, found: hits.filter(({ item }) => item.kind === kind) }))
    .filter(({ found }) => found.length)
    .sort((a, b) => a.found[0].cost - b.found[0].cost)
    .map(({ kind, found }) => ({ kind, items: found.slice(0, SHOWN[kind]).map(({ item }) => item), more: Math.max(0, found.length - SHOWN[kind]) }));
}
